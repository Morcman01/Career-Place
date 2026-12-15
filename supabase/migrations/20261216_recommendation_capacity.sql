-- =====================================================
-- CAREERPLACE
-- RECOMMENDATION CAPACITY FILTER
-- =====================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION
    public.get_recommendation_eligible_jobs(
        p_job_ids uuid[]
    )

RETURNS TABLE (
    job_id uuid
)

LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''

AS $function$

BEGIN

    -- Require an authenticated and non-banned user.

    IF auth.uid() IS NULL
       OR COALESCE(
           public.is_current_user_banned(),
           true
       )
    THEN
        RETURN;
    END IF;

    -- Prevent oversized requests.

    IF COALESCE(cardinality(p_job_ids), 0) > 500 THEN

        RAISE EXCEPTION
            'Maximum 500 job IDs per recommendation request'
            USING ERRCODE = '22023';

    END IF;

    -- Return only eligible job IDs.
    -- Accepted workers determine the actual capacity.

    RETURN QUERY

    SELECT
        j.id

    FROM public.job_listings j

    WHERE j.id = ANY(p_job_ids)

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

      ) < j.workers_needed;

END;

$function$;


-- =====================================================
-- FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION
    public.get_recommendation_eligible_jobs(uuid[])
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION
    public.get_recommendation_eligible_jobs(uuid[])
TO authenticated;


COMMENT ON FUNCTION
    public.get_recommendation_eligible_jobs(uuid[])
IS
    'Returns eligible job IDs with available worker capacity for authenticated recommendation requests.';


-- =====================================================
-- SECURITY VERIFICATION
-- =====================================================

DO $checks$

BEGIN

    IF has_function_privilege(
        'anon',
        'public.get_recommendation_eligible_jobs(uuid[])',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'Anonymous execution must be blocked';

    END IF;


    IF NOT has_function_privilege(
        'authenticated',
        'public.get_recommendation_eligible_jobs(uuid[])',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'Authenticated execution must be allowed';

    END IF;


    RAISE NOTICE
        'Recommendation capacity security checks passed';

END;

$checks$;

COMMIT;

NOTIFY pgrst, 'reload schema';