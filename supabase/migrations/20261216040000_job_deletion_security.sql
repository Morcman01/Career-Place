BEGIN;

-- Prevent direct hard deletion of job listings by application users.
-- Preserve applications, hires, conversations, and reviews.

REVOKE DELETE ON TABLE public.job_listings
FROM PUBLIC, anon, authenticated;

-- Remove the obsolete employer deletion policy.

DROP POLICY IF EXISTS job_listings_delete
ON public.job_listings;

-- Verify the expected privilege configuration before committing.

DO $$
BEGIN
    IF has_table_privilege(
        'authenticated',
        'public.job_listings',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'AUTHENTICATED_DELETE_STILL_ALLOWED';
    END IF;

    IF has_table_privilege(
        'anon',
        'public.job_listings',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'ANONYMOUS_DELETE_STILL_ALLOWED';
    END IF;

    IF has_table_privilege(
        'service_role',
        'public.job_listings',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'SERVICE_ROLE_DELETE_STILL_ALLOWED';
    END IF;

    IF NOT has_table_privilege(
        'postgres',
        'public.job_listings',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'MAINTENANCE_DELETE_UNAVAILABLE';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'job_listings'
          AND cmd IN ('DELETE', 'ALL')
    ) THEN
        RAISE EXCEPTION 'UNEXPECTED_JOB_DELETE_POLICY';
    END IF;

    RAISE NOTICE 'Job deletion security verification passed.';
END;
$$;

COMMIT;
