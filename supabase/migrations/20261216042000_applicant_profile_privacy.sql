BEGIN;

-- =================================================
-- 1. Remove employer access to private profiles.
-- =================================================

DROP POLICY IF EXISTS
    "profiles: pemberi kerja baca profil pelamarnya"
ON public.profiles;

-- Existing self-only SELECT and UPDATE policies
-- remain unchanged.

-- =================================================
-- 2. Harden the public profile projection.
-- =================================================

ALTER VIEW public.public_profiles
SET (
    security_barrier = true,
    security_invoker = false
);

-- Preserve the existing five-column projection
-- and moderation visibility rules.

-- =================================================
-- 3. Ensure the public view remains read-only.
-- =================================================

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.public_profiles
FROM PUBLIC, anon, authenticated, service_role;

REVOKE SELECT
ON TABLE public.public_profiles
FROM PUBLIC, anon;

GRANT SELECT
ON TABLE public.public_profiles
TO authenticated, service_role;

-- =================================================
-- 4. Verify security configuration.
-- =================================================

DO $$
DECLARE
    v_role text;
    v_columns text[];
BEGIN

    -- RLS must remain enabled.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_class
        WHERE oid = 'public.profiles'::regclass
          AND relrowsecurity = true
    ) THEN
        RAISE EXCEPTION 'PROFILE_RLS_DISABLED';
    END IF;

    -- Old employer access must no longer exist.

    IF EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'profiles'
          AND policyname =
              'profiles: pemberi kerja baca profil pelamarnya'
    ) THEN
        RAISE EXCEPTION 'EMPLOYER_PROFILE_POLICY_STILL_EXISTS';
    END IF;

    -- No additional SELECT or ALL policies are expected.

    IF EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'profiles'
          AND cmd IN ('SELECT', 'ALL')
          AND policyname <>
              'profiles: baca punya sendiri'
    ) THEN
        RAISE EXCEPTION 'UNEXPECTED_PROFILE_READ_POLICY';
    END IF;

    -- Preserve self-read access.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'profiles'
          AND policyname =
              'profiles: baca punya sendiri'
          AND cmd = 'SELECT'
    ) THEN
        RAISE EXCEPTION 'SELF_PROFILE_READ_POLICY_MISSING';
    END IF;

    -- Preserve self-update access.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'profiles'
          AND policyname =
              'profiles: update punya sendiri'
          AND cmd = 'UPDATE'
    ) THEN
        RAISE EXCEPTION 'SELF_PROFILE_UPDATE_POLICY_MISSING';
    END IF;

    -- Verify the exact public profile columns.

    SELECT array_agg(
        column_name::text
        ORDER BY ordinal_position
    )
    INTO v_columns
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'public_profiles';

    IF v_columns IS DISTINCT FROM ARRAY[
        'id',
        'username',
        'full_name',
        'avatar_url',
        'city'
    ]::text[] THEN
        RAISE EXCEPTION
            'UNEXPECTED_PUBLIC_PROFILE_COLUMNS: %',
            v_columns;
    END IF;

    -- Verify view security options.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_class
        WHERE oid = 'public.public_profiles'::regclass
          AND relkind = 'v'
          AND 'security_barrier=true' = ANY(reloptions)
          AND 'security_invoker=false' = ANY(reloptions)
    ) THEN
        RAISE EXCEPTION 'UNSAFE_PUBLIC_PROFILE_VIEW_OPTIONS';
    END IF;

    -- Verify the view has no application write access.

    FOREACH v_role IN ARRAY ARRAY[
        'anon',
        'authenticated',
        'service_role'
    ]
    LOOP

        IF has_any_column_privilege(
            v_role,
            'public.public_profiles',
            'INSERT'
        )
        OR has_any_column_privilege(
            v_role,
            'public.public_profiles',
            'UPDATE'
        )
        OR has_table_privilege(
            v_role,
            'public.public_profiles',
            'DELETE'
        )
        THEN
            RAISE EXCEPTION
                'PUBLIC_PROFILE_WRITE_ACCESS: %',
                v_role;
        END IF;

    END LOOP;

    -- Anonymous users must not read the view.

    IF has_any_column_privilege(
        'anon',
        'public.public_profiles',
        'SELECT'
    ) THEN
        RAISE EXCEPTION
            'ANONYMOUS_PUBLIC_PROFILE_ACCESS';
    END IF;

    -- Authenticated public-profile access must remain.

    IF NOT has_table_privilege(
        'authenticated',
        'public.public_profiles',
        'SELECT'
    ) THEN
        RAISE EXCEPTION
            'AUTHENTICATED_PUBLIC_PROFILE_ACCESS_MISSING';
    END IF;

    RAISE NOTICE
        'Applicant profile privacy configuration verified.';

END;
$$;

COMMIT;
