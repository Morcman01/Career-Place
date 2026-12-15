
-- ============================================================
-- CAREERPLACE - JOB CAPACITY SECURITY
-- Migration: 20261216023000_job_capacity_security
--
-- Objectives:
-- 1. Prevent reopening full or unavailable job listings.
-- 2. Enforce capacity during first application.
-- 3. Enforce capacity during reapplication.
-- 4. Preserve existing withdrawal and acceptance logic.
-- 5. Preserve recommendation eligibility rules.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. INTERNAL APPLICATION AVAILABILITY CHECK
-- ============================================================

CREATE OR REPLACE FUNCTION public.assert_job_accepts_applications(
    p_job_id uuid,
    p_user_id uuid
)

RETURNS void

LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''

AS $function$

DECLARE
    v_workers_needed integer;
    v_accepted_count bigint;

BEGIN

    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;

    -- Lock the job before checking accepted applications.

    SELECT j.workers_needed
    INTO v_workers_needed

    FROM public.job_listings j

    WHERE j.id = p_job_id
      AND j.status = 'open'
      AND j.moderation_status = 'active'
      AND j.employer_id <> p_user_id
      AND (
          j.expires_at IS NULL
          OR j.expires_at > now()
      )

    FOR SHARE;


    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_AVAILABLE';
    END IF;


    -- Count accepted workers after acquiring the job lock.

    SELECT COUNT(*)
    INTO v_accepted_count

    FROM public.applications a

    WHERE a.job_id = p_job_id
      AND a.status = 'accepted';


    IF v_accepted_count >= v_workers_needed THEN

        RAISE EXCEPTION 'JOB_NOT_AVAILABLE';

    END IF;

END;

$function$;


REVOKE ALL ON FUNCTION
    public.assert_job_accepts_applications(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 2. UPDATE APPLICATION ELIGIBILITY FUNCTION
-- ============================================================

CREATE OR REPLACE FUNCTION public.can_apply_to_job(
    p_job_id uuid
)

RETURNS boolean

LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''

AS $function$

    SELECT EXISTS (

        SELECT 1

        FROM public.job_listings j

        WHERE j.id = p_job_id

          AND auth.uid() IS NOT NULL

          AND NOT public.is_current_user_banned()

          AND j.status = 'open'

          AND j.moderation_status = 'active'

          AND j.employer_id <> auth.uid()

          AND (
              j.expires_at IS NULL
              OR j.expires_at > now()
          )

          AND (

              SELECT COUNT(*)

              FROM public.applications a

              WHERE a.job_id = j.id
                AND a.status = 'accepted'

          ) < j.workers_needed

    );

$function$;


REVOKE ALL ON FUNCTION
    public.can_apply_to_job(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.can_apply_to_job(uuid)
TO authenticated;


-- ============================================================
-- 3. PROTECT FIRST APPLICATION INSERT
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.guard_application_insert_job()

RETURNS trigger

LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''

AS $function$

BEGIN

    -- Preserve trusted database maintenance operations.

    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;


    IF NEW.applicant_id IS DISTINCT FROM auth.uid() THEN

        RAISE EXCEPTION
            'APPLICATION_INSERT_FORBIDDEN';

    END IF;


    -- Validate availability and capacity.

    PERFORM public.assert_job_accepts_applications(
        NEW.job_id,
        auth.uid()
    );


    RETURN NEW;

END;

$function$;


REVOKE ALL ON FUNCTION
    public.guard_application_insert_job()
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 4. PROTECT JOB REOPENING
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.guard_job_listing_status_update()

RETURNS trigger

LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE
    v_accepted_count bigint;

BEGIN

    -- Closing a listing remains allowed.
    -- Only opening requires an availability check.

    IF NEW.status <> 'open' THEN
        RETURN NEW;
    END IF;


    IF NEW.moderation_status <> 'active' THEN

        RAISE EXCEPTION
            'JOB_MODERATION_NOT_ACTIVE'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.expires_at IS NOT NULL
       AND NEW.expires_at <= now()
    THEN

        RAISE EXCEPTION
            'JOB_EXPIRED'
            USING ERRCODE = '23514';

    END IF;


    -- UPDATE already locks the corresponding job row.

    SELECT COUNT(*)
    INTO v_accepted_count

    FROM public.applications a

    WHERE a.job_id = OLD.id
      AND a.status = 'accepted';


    IF v_accepted_count >= NEW.workers_needed THEN

        RAISE EXCEPTION
            'JOB_CAPACITY_REACHED'
            USING ERRCODE = '23514';

    END IF;


    RETURN NEW;

END;

$function$;


DROP TRIGGER IF EXISTS
    trg_guard_job_listing_status_update
ON public.job_listings;


CREATE TRIGGER trg_guard_job_listing_status_update

BEFORE UPDATE OF status

ON public.job_listings

FOR EACH ROW

EXECUTE FUNCTION
    public.guard_job_listing_status_update();


REVOKE ALL ON FUNCTION
    public.guard_job_listing_status_update()
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 5. RESTRICT DIRECT JOB STATUS UPDATES
-- ============================================================

-- Ordinary users may only manage their own listings.
-- Staff moderation continues through the existing admin RPC.

ALTER POLICY job_listings_update

ON public.job_listings

TO authenticated

USING (
    NOT public.is_current_user_banned()
    AND employer_id = auth.uid()
)

WITH CHECK (
    NOT public.is_current_user_banned()
    AND employer_id = auth.uid()
    AND status IN ('open', 'closed')
);


-- ============================================================
-- 6. PROTECT REAPPLICATION CAPACITY
-- ============================================================

CREATE OR REPLACE FUNCTION public.reapply_to_job(
    p_job_id uuid,
    p_message text DEFAULT NULL,
    p_cv_url text DEFAULT NULL
)

RETURNS jsonb

LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_user_id uuid := auth.uid();

    v_application public.applications%ROWTYPE;

BEGIN

    -- Authentication.

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;


    IF public.is_current_user_banned() THEN
        RAISE EXCEPTION 'USER_BANNED';
    END IF;


    -- Preserve existing profile requirements.

    IF NOT public.application_profile_is_complete() THEN

        RAISE EXCEPTION 'PROFILE_INCOMPLETE';

    END IF;


    -- Preserve existing message validation.

    IF char_length(COALESCE(p_message, '')) > 1000 THEN

        RAISE EXCEPTION 'MESSAGE_TOO_LONG';

    END IF;


    -- Preserve existing CV ownership validation.

    IF NOT public.application_cv_is_valid(
        p_job_id,
        p_cv_url
    ) THEN

        RAISE EXCEPTION 'INVALID_CV_PATH';

    END IF;


    -- Check capacity and lock the job first.

    PERFORM public.assert_job_accepts_applications(
        p_job_id,
        v_user_id
    );


    -- Lock the user's previous application.

    SELECT *
    INTO v_application

    FROM public.applications

    WHERE job_id = p_job_id
      AND applicant_id = v_user_id

    FOR UPDATE;


    IF NOT FOUND THEN

        RAISE EXCEPTION 'APPLICATION_NOT_FOUND';

    END IF;


    IF v_application.status <> 'withdrawn' THEN

        RAISE EXCEPTION 'APPLICATION_NOT_WITHDRAWN';

    END IF;


    -- Preserve the maximum of two attempts.

    IF v_application.attempt_count >= 2 THEN

        RAISE EXCEPTION 'APPLICATION_LIMIT_REACHED';

    END IF;


    UPDATE public.applications

    SET
        status = 'pending',
        attempt_count = attempt_count + 1,
        message = NULLIF(btrim(p_message), ''),
        cv_url = p_cv_url,
        accepted_at = NULL

    WHERE id = v_application.id

    RETURNING *
    INTO v_application;


    RETURN jsonb_build_object(

        'ok', true,

        'applicationId', v_application.id,

        'status', v_application.status,

        'attemptCount', v_application.attempt_count,

        'remainingAttempts',
            2 - v_application.attempt_count

    );

END;

$function$;


REVOKE ALL ON FUNCTION
    public.reapply_to_job(uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.reapply_to_job(uuid, text, text)
TO authenticated;


-- ============================================================
-- 7. VERIFY FUNCTION PRIVILEGES
-- ============================================================

DO $checks$

DECLARE

    v_function text;
    v_role text;

BEGIN

    FOREACH v_function IN ARRAY ARRAY[
        'public.assert_job_accepts_applications(uuid,uuid)',
        'public.guard_application_insert_job()',
        'public.guard_job_listing_status_update()'
    ]

    LOOP

        FOREACH v_role IN ARRAY ARRAY[
            'anon',
            'authenticated',
            'service_role'
        ]

        LOOP

            IF has_function_privilege(
                v_role,
                v_function,
                'EXECUTE'
            ) THEN

                RAISE EXCEPTION
                    'Unexpected function privilege: % on %',
                    v_role,
                    v_function;

            END IF;

        END LOOP;

    END LOOP;


    FOREACH v_function IN ARRAY ARRAY[
        'public.can_apply_to_job(uuid)',
        'public.reapply_to_job(uuid,text,text)'
    ]

    LOOP

        IF NOT has_function_privilege(
            'authenticated',
            v_function,
            'EXECUTE'
        )

        OR has_function_privilege(
            'anon',
            v_function,
            'EXECUTE'
        )

        OR has_function_privilege(
            'service_role',
            v_function,
            'EXECUTE'
        )

        THEN

            RAISE EXCEPTION
                'Unexpected RPC privileges: %',
                v_function;

        END IF;

    END LOOP;


    RAISE NOTICE
        'All 15 capacity function privilege checks passed';

END;

$checks$;


COMMIT;
