
-- ============================================================
-- CAREERPLACE - ADMINISTRATOR ROLE SECURITY
-- Migration: 20261216033000_admin_role_security
--
-- Objectives:
-- 1. Harden administrative role management.
-- 2. Serialize concurrent role changes.
-- 3. Protect administrator authorization.
-- 4. Prevent invalid or ambiguous target selection.
-- 5. Preserve frontend RPC contracts.
-- 6. Harden SECURITY DEFINER search paths.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. HARDEN AUTHORIZATION HELPER SEARCH PATHS
-- ============================================================

-- Preserve the existing authorization semantics.

ALTER FUNCTION public.is_admin()
SET search_path = '';

ALTER FUNCTION public.is_staff()
SET search_path = '';

ALTER FUNCTION public.is_current_user_banned()
SET search_path = '';


-- ============================================================
-- 2. HARDEN TEAM MEMBER LISTING
-- ============================================================

-- Existing function already uses qualified table names
-- and checks administrator authorization.

ALTER FUNCTION public.admin_list_team_members()
SET search_path = '';


-- ============================================================
-- 3. HARDEN ADMINISTRATIVE ROLE MANAGEMENT
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_update_user_role(

    p_email text DEFAULT NULL,

    p_user_id uuid DEFAULT NULL,

    p_new_role text DEFAULT NULL,

    p_reason text DEFAULT ''

)

RETURNS jsonb

LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_actor_id uuid := auth.uid();

    v_actor_role text;

    v_actor_status text;

    v_target_id uuid;

    v_target_email text;

    v_target_status text;

    v_old_role text;

    v_admin_count bigint;

    v_clean_email text := NULLIF(
        lower(btrim(COALESCE(p_email, ''))),
        ''
    );

    v_clean_reason text := regexp_replace(

        COALESCE(p_reason, ''),

        '^[[:space:]]+|[[:space:]]+$',

        '',

        'g'

    );

BEGIN

    -- ========================================================
    -- AUTHENTICATION AND INITIAL AUTHORIZATION
    -- ========================================================

    IF v_actor_id IS NULL

       OR public.is_admin() IS DISTINCT FROM true

    THEN

        RAISE EXCEPTION
            'ADMIN_ROLE_REQUIRED'
            USING ERRCODE = '42501';

    END IF;


    -- ========================================================
    -- VALIDATE REQUEST PARAMETERS
    -- ========================================================

    IF p_new_role IS NULL

       OR p_new_role NOT IN (
           'user',
           'moderator',
           'admin'
       )

    THEN

        RAISE EXCEPTION
            'INVALID_ROLE'
            USING ERRCODE = '22023';

    END IF;


    IF char_length(v_clean_reason) < 3

       OR char_length(v_clean_reason) > 500

    THEN

        RAISE EXCEPTION
            'INVALID_ROLE_CHANGE_REASON'
            USING ERRCODE = '22023';

    END IF;


    IF p_user_id IS NULL

       AND v_clean_email IS NULL

    THEN

        RAISE EXCEPTION
            'ROLE_TARGET_REQUIRED'
            USING ERRCODE = '22023';

    END IF;


    IF v_clean_email IS NOT NULL

       AND (
           char_length(v_clean_email) > 254

           OR v_clean_email !~
              '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
       )

    THEN

        RAISE EXCEPTION
            'INVALID_TARGET_EMAIL'
            USING ERRCODE = '22023';

    END IF;


    -- ========================================================
    -- SERIALIZE ADMINISTRATIVE MUTATIONS
    -- ========================================================

    PERFORM pg_catalog.pg_advisory_xact_lock(

        pg_catalog.hashtextextended(

            'careerplace:administrative_mutation',

            0

        )

    );


    -- Recheck administrator authorization after waiting
    -- for the administrative transaction lock.
    --
    -- Lock the actor's profile against concurrent changes.

    SELECT

        p.role,

        p.moderation_status

    INTO

        v_actor_role,

        v_actor_status

    FROM public.profiles p

    WHERE p.id = v_actor_id

    FOR NO KEY UPDATE;


    IF NOT FOUND

       OR v_actor_role IS DISTINCT FROM 'admin'

       OR v_actor_status IS NULL

       OR v_actor_status = 'removed'

    THEN

        RAISE EXCEPTION
            'ADMIN_ROLE_REQUIRED'
            USING ERRCODE = '42501';

    END IF;


    -- ========================================================
    -- RESOLVE TARGET ACCOUNT
    -- ========================================================

    IF p_user_id IS NOT NULL THEN

        SELECT

            u.id,

            u.email::text

        INTO

            v_target_id,

            v_target_email

        FROM auth.users u

        WHERE u.id = p_user_id;


        IF NOT FOUND THEN

            RAISE EXCEPTION
                'USER_NOT_FOUND'
                USING ERRCODE = 'P0002';

        END IF;


        -- If both identifiers are provided,
        -- they must refer to the same account.

        IF v_clean_email IS NOT NULL

           AND lower(v_target_email)
               IS DISTINCT FROM v_clean_email

        THEN

            RAISE EXCEPTION
                'ROLE_TARGET_IDENTITY_MISMATCH'
                USING ERRCODE = '22023';

        END IF;


    ELSE

        BEGIN

            SELECT

                u.id,

                u.email::text

            INTO STRICT

                v_target_id,

                v_target_email

            FROM auth.users u

            WHERE lower(u.email) = v_clean_email;

        EXCEPTION

            WHEN no_data_found THEN

                RAISE EXCEPTION
                    'USER_NOT_FOUND'
                    USING ERRCODE = 'P0002';

            WHEN too_many_rows THEN

                RAISE EXCEPTION
                    'AMBIGUOUS_TARGET_EMAIL'
                    USING ERRCODE = '22023';

        END;

    END IF;


    -- ========================================================
    -- LOCK AND VALIDATE TARGET PROFILE
    -- ========================================================

    SELECT

        p.role,

        p.moderation_status

    INTO

        v_old_role,

        v_target_status

    FROM public.profiles p

    WHERE p.id = v_target_id

    FOR NO KEY UPDATE;


    IF NOT FOUND OR v_old_role IS NULL THEN

        RAISE EXCEPTION
            'PROFILE_NOT_FOUND'
            USING ERRCODE = 'P0002';

    END IF;


    -- Administrators cannot demote themselves.

    IF v_target_id = v_actor_id

       AND p_new_role <> 'admin'

    THEN

        RAISE EXCEPTION
            'Cannot demote your own admin account'
            USING ERRCODE = '22023';

    END IF;


    -- Avoid creating audit logs for unchanged roles.

    IF v_old_role = p_new_role THEN

        RAISE EXCEPTION
            'ROLE_UNCHANGED'
            USING ERRCODE = '22023';

    END IF;


    -- Only active accounts may receive a staff role.
    --
    -- Demotion to ordinary user remains possible,
    -- including for a banned staff account.

    IF p_new_role IN ('admin', 'moderator')

       AND v_target_status IS DISTINCT FROM 'active'

    THEN

        RAISE EXCEPTION
            'STAFF_TARGET_NOT_ACTIVE'
            USING ERRCODE = '42501';

    END IF;


    -- ========================================================
    -- PROTECT THE REMAINING ADMINISTRATORS
    -- ========================================================

    IF v_old_role = 'admin'

       AND p_new_role <> 'admin'

       AND v_target_status <> 'removed'

    THEN

        SELECT COUNT(*)

        INTO v_admin_count

        FROM public.profiles

        WHERE role = 'admin'

          AND moderation_status <> 'removed';


        IF v_admin_count <= 1 THEN

            RAISE EXCEPTION
                'Cannot demote the last remaining admin'
                USING ERRCODE = '22023';

        END IF;

    END IF;


    -- ========================================================
    -- APPLY ROLE CHANGE
    -- ========================================================

    UPDATE public.profiles

    SET role = p_new_role

    WHERE id = v_target_id

      AND role = v_old_role;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'ROLE_UPDATE_CONFLICT'
            USING ERRCODE = '40001';

    END IF;


    -- ========================================================
    -- RECORD AUDIT LOG
    -- ========================================================

    INSERT INTO public.audit_logs (

        actor_id,

        reporter_id,

        reported_user_id,

        action,

        target_type,

        target_id,

        reason,

        metadata

    )

    VALUES (

        v_actor_id,

        NULL,

        v_target_id,

        'update_user_role',

        'profile',

        v_target_id,

        v_clean_reason,

        jsonb_build_object(

            'old_role',

            v_old_role,

            'new_role',

            p_new_role,

            'email',

            v_target_email,

            'source',

            'secure_admin_role_rpc'

        )

    );


    -- Preserve the original response structure.

    RETURN jsonb_build_object(

        'ok', true,

        'user_id', v_target_id,

        'email', v_target_email,

        'role', p_new_role

    );

END;

$function$;


-- ============================================================
-- 4. RESTRICT ADMINISTRATIVE RPC EXECUTION
-- ============================================================

REVOKE ALL ON FUNCTION

    public.admin_update_user_role(text, uuid, text, text)

FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION

    public.admin_update_user_role(text, uuid, text, text)

TO authenticated;


REVOKE ALL ON FUNCTION

    public.admin_list_team_members()

FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION

    public.admin_list_team_members()

TO authenticated;


-- ============================================================
-- 5. VERIFY FUNCTION SECURITY
-- ============================================================

DO $checks$

DECLARE

    v_signature text;

    v_oid oid;

    v_function_checks integer := 0;

    v_role text;

    v_column text;

BEGIN

    FOREACH v_signature IN ARRAY ARRAY[

        'public.admin_update_user_role(text,uuid,text,text)',

        'public.admin_list_team_members()',

        'public.is_admin()',

        'public.is_staff()',

        'public.is_current_user_banned()'

    ]

    LOOP

        v_oid := to_regprocedure(v_signature);


        IF v_oid IS NULL THEN

            RAISE EXCEPTION
                'Required function missing: %',
                v_signature;

        END IF;


        -- Require SECURITY DEFINER and empty search path.

        IF NOT EXISTS (

            SELECT 1

            FROM pg_proc p

            WHERE p.oid = v_oid

              AND p.prosecdef

              AND p.proconfig @>
                  ARRAY['search_path=""']::text[]

        )

        THEN

            RAISE EXCEPTION
                'Invalid function security: %',
                v_signature;

        END IF;


        IF NOT has_function_privilege(

            'authenticated',

            v_oid,

            'EXECUTE'

        )

        THEN

            RAISE EXCEPTION
                'Required authenticated privilege missing: %',
                v_signature;

        END IF;


        IF has_function_privilege(

            'anon',

            v_oid,

            'EXECUTE'

        )

        OR has_function_privilege(

            'service_role',

            v_oid,

            'EXECUTE'

        )

        THEN

            RAISE EXCEPTION
                'Unexpected function privilege: %',
                v_signature;

        END IF;


        v_function_checks := v_function_checks + 1;

    END LOOP;


    -- Verify that role and moderation fields remain
    -- protected against direct client updates.

    FOREACH v_role IN ARRAY ARRAY[

        'anon',

        'authenticated'

    ]

    LOOP

        FOREACH v_column IN ARRAY ARRAY[

            'role',

            'moderation_status',

            'ban_reason',

            'banned_at'

        ]

        LOOP

            IF has_column_privilege(

                v_role,

                'public.profiles',

                v_column,

                'UPDATE'

            )

            THEN

                RAISE EXCEPTION
                    'Unexpected profile update privilege: % %',
                    v_role,
                    v_column;

            END IF;

        END LOOP;

    END LOOP;


    RAISE NOTICE
        'Administrative function security checks passed: %',
        v_function_checks;

    RAISE NOTICE
        'Protected profile column checks passed: 8';

    RAISE NOTICE
        'ADMINISTRATOR ROLE SECURITY HARDENING PASSED';

END;

$checks$;


COMMIT;
