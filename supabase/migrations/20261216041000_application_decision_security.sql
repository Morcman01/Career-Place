BEGIN;

CREATE OR REPLACE FUNCTION public.decide_job_application(
    p_job_id uuid,
    p_application_id uuid,
    p_expected_attempt integer,
    p_next_status text,
    p_close_job boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid;
    v_job public.job_listings%ROWTYPE;
    v_application public.applications%ROWTYPE;

    v_employer_status text;
    v_applicant_status text;

    v_accepted_count bigint;
    v_accepted_at timestamptz;
BEGIN
    -- 1. Authentication.

    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;

    -- 2. Validate request parameters.

    IF p_next_status IS NULL
       OR p_next_status NOT IN ('accepted', 'rejected')
    THEN
        RAISE EXCEPTION 'INVALID_APPLICATION_STATUS';
    END IF;

    IF p_expected_attempt IS NULL
       OR p_expected_attempt NOT IN (1, 2)
    THEN
        RAISE EXCEPTION 'INVALID_APPLICATION_ATTEMPT';
    END IF;

    -- 3. Synchronize with administrative mutations.
    -- Administrative RPCs acquire the exclusive version
    -- of this advisory lock.
    -- Concurrent application decisions may share it.

    PERFORM pg_advisory_xact_lock_shared(
        hashtextextended(
            'careerplace:administrative_mutation',
            0
        )
    );

    -- 4. Verify employer moderation status.
    -- Missing or unknown profile status fails closed.

    SELECT p.moderation_status
    INTO v_employer_status
    FROM public.profiles p
    WHERE p.id = v_user_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'EMPLOYER_PROFILE_UNAVAILABLE';
    END IF;

    IF v_employer_status = 'removed' THEN
        RAISE EXCEPTION 'USER_BANNED';
    END IF;

    IF v_employer_status IS NULL
       OR v_employer_status NOT IN (
           'active',
           'pending_review',
           'shadowbanned'
       )
    THEN
        RAISE EXCEPTION 'EMPLOYER_PROFILE_UNAVAILABLE';
    END IF;

    -- 5. Lock job and verify ownership.

    SELECT *
    INTO v_job
    FROM public.job_listings
    WHERE id = p_job_id
      AND employer_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_FOUND';
    END IF;

    -- 6. Lock the requested application.

    SELECT *
    INTO v_application
    FROM public.applications
    WHERE id = p_application_id
      AND job_id = p_job_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPLICATION_NOT_FOUND';
    END IF;

    -- 7. Validate application attempt and state.

    IF v_application.attempt_count
       IS DISTINCT FROM p_expected_attempt
    THEN
        RAISE EXCEPTION 'APPLICATION_CHANGED';
    END IF;

    IF v_application.status = 'withdrawn' THEN
        RAISE EXCEPTION 'APPLICATION_WITHDRAWN';
    END IF;

    IF v_application.status IS DISTINCT FROM 'pending' THEN
        RAISE EXCEPTION 'APPLICATION_NOT_PENDING';
    END IF;

    -- 8. Additional acceptance security.
    -- Rejection remains available for pending applications.
    -- Closed or expired active jobs may still process
    -- applications that were previously submitted.

    IF p_next_status = 'accepted' THEN

        IF v_job.moderation_status
           IS DISTINCT FROM 'active'
        THEN
            RAISE EXCEPTION 'JOB_MODERATION_RESTRICTED';
        END IF;

        -- Verify and lock applicant moderation status.

        SELECT p.moderation_status
        INTO v_applicant_status
        FROM public.profiles p
        WHERE p.id = v_application.applicant_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'APPLICANT_UNAVAILABLE';
        END IF;

        IF v_applicant_status IS NULL
           OR v_applicant_status NOT IN (
               'active',
               'pending_review',
               'shadowbanned'
           )
        THEN
            RAISE EXCEPTION 'APPLICANT_UNAVAILABLE';
        END IF;

        -- 9. Preserve capacity enforcement.

        SELECT COUNT(*)
        INTO v_accepted_count
        FROM public.applications
        WHERE job_id = p_job_id
          AND status = 'accepted';

        IF v_accepted_count >=
            GREATEST(1, v_job.workers_needed)
        THEN
            RAISE EXCEPTION 'JOB_CAPACITY_REACHED';
        END IF;

        v_accepted_at := now();

    ELSE

        v_accepted_at := NULL;

    END IF;

    -- 10. Update application status.

    UPDATE public.applications
    SET
        status = p_next_status,
        accepted_at = v_accepted_at
    WHERE id = v_application.id
    RETURNING *
    INTO v_application;

    -- 11. Record the accepted worker.

    IF p_next_status = 'accepted' THEN

        INSERT INTO public.job_hires (
            job_id,
            application_id,
            employer_id,
            worker_id,
            hired_at
        )
        VALUES (
            v_job.id,
            v_application.id,
            v_user_id,
            v_application.applicant_id,
            v_accepted_at
        );

        v_accepted_count := v_accepted_count + 1;

        -- Preserve automatic job closure behavior.

        IF COALESCE(p_close_job, true)
           OR v_accepted_count >=
              GREATEST(1, v_job.workers_needed)
        THEN

            IF v_job.status <> 'closed' THEN

                UPDATE public.job_listings
                SET status = 'closed'
                WHERE id = v_job.id;

                v_job.status := 'closed';

            END IF;

        END IF;

    END IF;

    -- 12. Preserve the existing API response contract.

    RETURN jsonb_build_object(
        'ok', true,
        'applicationStatus', v_application.status,
        'jobStatus', v_job.status,
        'acceptedAt', v_accepted_at,
        'attemptCount', v_application.attempt_count
    );

END;
$function$;

-- Restrict RPC execution to authenticated users.

REVOKE ALL ON FUNCTION public.decide_job_application(
    uuid, uuid, integer, text, boolean
)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.decide_job_application(
    uuid, uuid, integer, text, boolean
)
TO authenticated;

-- Verify security configuration before committing.

DO $$
DECLARE
    v_function oid;
BEGIN
    v_function :=
        'public.decide_job_application(uuid,uuid,integer,text,boolean)'
        ::regprocedure::oid;

    IF has_function_privilege(
        'anon', v_function, 'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'ANONYMOUS_EXECUTION_STILL_ALLOWED';
    END IF;

    IF has_function_privilege(
        'service_role', v_function, 'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'SERVICE_ROLE_EXECUTION_STILL_ALLOWED';
    END IF;

    IF NOT has_function_privilege(
        'authenticated', v_function, 'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'AUTHENTICATED_EXECUTION_UNAVAILABLE';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_proc
        WHERE oid = v_function
          AND prosecdef = true
          AND 'search_path=""' = ANY(proconfig)
    ) THEN
        RAISE EXCEPTION 'UNSAFE_FUNCTION_CONFIGURATION';
    END IF;

    RAISE NOTICE 'Application decision security configuration verified.';
END;
$$;

COMMIT;
