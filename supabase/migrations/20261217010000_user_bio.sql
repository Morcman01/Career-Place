-- ============================================================
-- CAREERPLACE - USER BIO / SELF DESCRIPTION
-- Migration: 20261217010000_user_bio
--
-- Objectives:
-- 1. Add optional bio text column (max 500 chars) to public.profiles.
-- 2. Grant least-privilege column SELECT/UPDATE on bio to authenticated.
-- 3. Expose bio on public.public_profiles while preserving view security options.
-- 4. Verify privileges and view security configuration.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ============================================================
-- 1. Add bio column & length check constraint on public.profiles
-- ============================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS bio text;

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_bio_length_check;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_bio_length_check
    CHECK (bio IS NULL OR char_length(bio) <= 500);

REVOKE ALL (bio) ON TABLE public.profiles FROM PUBLIC, anon;
GRANT SELECT (bio), UPDATE (bio) ON TABLE public.profiles TO authenticated;

-- ============================================================
-- 2. Append bio to public.public_profiles (read-only, hardened)
-- ============================================================

CREATE OR REPLACE VIEW public.public_profiles
WITH (
    security_barrier = true,
    security_invoker = false
)
AS
SELECT
    p.id,
    p.username,
    p.full_name,
    p.avatar_url,
    p.city,
    p.bio
FROM public.profiles p
WHERE
    p.moderation_status = 'active'
    OR p.id = auth.uid()
    OR public.is_staff();

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.public_profiles
FROM PUBLIC, anon, authenticated, service_role;

REVOKE SELECT
ON TABLE public.public_profiles
FROM PUBLIC, anon;

GRANT SELECT
ON TABLE public.public_profiles
TO authenticated, service_role;

-- ============================================================
-- 3. Verification checks
-- ============================================================

DO $$
DECLARE
    v_columns text[];
BEGIN
    SELECT array_agg(column_name::text ORDER BY ordinal_position)
    INTO v_columns
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'public_profiles';

    IF v_columns IS DISTINCT FROM ARRAY[
        'id',
        'username',
        'full_name',
        'avatar_url',
        'city',
        'bio'
    ]::text[] THEN
        RAISE EXCEPTION 'UNEXPECTED_PUBLIC_PROFILE_COLUMNS: %', v_columns;
    END IF;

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

    IF has_any_column_privilege('anon', 'public.public_profiles', 'SELECT')
       OR has_column_privilege('anon', 'public.profiles', 'bio', 'SELECT')
       OR has_column_privilege('anon', 'public.profiles', 'bio', 'UPDATE') THEN
        RAISE EXCEPTION 'ANONYMOUS_BIO_ACCESS';
    END IF;

    IF NOT has_column_privilege('authenticated', 'public.profiles', 'bio', 'SELECT')
       OR NOT has_column_privilege('authenticated', 'public.profiles', 'bio', 'UPDATE') THEN
        RAISE EXCEPTION 'AUTHENTICATED_BIO_PRIVILEGE_MISSING';
    END IF;

    RAISE NOTICE 'User bio column, public_profiles projection, and privileges verified.';
END;
$$;

COMMIT;
