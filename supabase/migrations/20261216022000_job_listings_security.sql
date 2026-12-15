
-- ============================================================
-- CAREERPLACE - JOB LISTINGS SECURITY
-- Migration: 20261216022000_job_listings_security
--
-- Requires:
-- 20261216021000_job_risk_screening.sql
--
-- Objectives:
-- 1. Enforce database-level input validation.
-- 2. Automatically determine moderation status.
-- 3. Automatically create suspicious listing risk events.
-- 4. Restrict direct INSERT and UPDATE privileges.
-- 5. Preserve trusted admin and application RPC operations.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. VALIDATE AND SCREEN NEW JOB LISTINGS
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_job_listing_insert()

RETURNS trigger

LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_user_id uuid := auth.uid();
    v_reasons text[];

BEGIN

    -- Trusted maintenance operations without a user session
    -- remain governed by database privileges.

    IF v_user_id IS NULL THEN
        RETURN NEW;
    END IF;

    -- Validate ownership.

    IF NEW.employer_id IS DISTINCT FROM v_user_id THEN

        RAISE EXCEPTION 'JOB_EMPLOYER_MISMATCH'
            USING ERRCODE = '42501';

    END IF;

    -- Check account status.

    IF COALESCE(public.is_current_user_banned(), true) THEN

        RAISE EXCEPTION 'USER_BANNED'
            USING ERRCODE = '42501';

    END IF;

    -- Check profile completion.

    IF NOT COALESCE(
        public.is_current_user_profile_completed(),
        false
    ) THEN

        RAISE EXCEPTION 'PROFILE_INCOMPLETE'
            USING ERRCODE = '42501';

    END IF;


    -- ========================================================
    -- Normalize text input
    -- ========================================================

    NEW.title := btrim(NEW.title);
    NEW.description := btrim(NEW.description);
    NEW.province := btrim(NEW.province);
    NEW.city := btrim(NEW.city);

    NEW.address := NULLIF(
        btrim(NEW.address),
        ''
    );


    -- ========================================================
    -- Validate text length
    -- ========================================================

    IF NEW.title IS NULL
       OR char_length(NEW.title) NOT BETWEEN 3 AND 150
    THEN

        RAISE EXCEPTION 'INVALID_JOB_TITLE'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.description IS NULL
       OR char_length(NEW.description) NOT BETWEEN 10 AND 5000
    THEN

        RAISE EXCEPTION 'INVALID_JOB_DESCRIPTION'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.province IS NULL
       OR char_length(NEW.province) NOT BETWEEN 1 AND 100
    THEN

        RAISE EXCEPTION 'INVALID_JOB_PROVINCE'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.city IS NULL
       OR char_length(NEW.city) NOT BETWEEN 1 AND 100
    THEN

        RAISE EXCEPTION 'INVALID_JOB_CITY'
            USING ERRCODE = '23514';

    END IF;


    IF char_length(COALESCE(NEW.address, '')) > 300 THEN

        RAISE EXCEPTION 'INVALID_JOB_ADDRESS'
            USING ERRCODE = '23514';

    END IF;


    -- ========================================================
    -- Validate category
    -- ========================================================

    IF NEW.category_id IS NOT NULL
       AND NEW.category_id <= 0
    THEN

        RAISE EXCEPTION 'INVALID_JOB_CATEGORY'
            USING ERRCODE = '23514';

    END IF;


    -- ========================================================
    -- Validate salary
    -- ========================================================

    IF NEW.salary_min IS NOT NULL
       AND NEW.salary_min NOT BETWEEN 0 AND 1000000000
    THEN

        RAISE EXCEPTION 'INVALID_SALARY_MIN'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.salary_max IS NOT NULL
       AND NEW.salary_max NOT BETWEEN 0 AND 1000000000
    THEN

        RAISE EXCEPTION 'INVALID_SALARY_MAX'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.salary_min IS NOT NULL
       AND NEW.salary_max IS NOT NULL
       AND NEW.salary_max < NEW.salary_min
    THEN

        RAISE EXCEPTION 'INVALID_SALARY_RANGE'
            USING ERRCODE = '23514';

    END IF;


    -- ========================================================
    -- Validate worker capacity
    -- ========================================================

    IF NEW.workers_needed IS NULL
       OR NEW.workers_needed NOT BETWEEN 1 AND 1000
    THEN

        RAISE EXCEPTION 'INVALID_WORKER_CAPACITY'
            USING ERRCODE = '23514';

    END IF;


    -- ========================================================
    -- Validate coordinates
    -- ========================================================

    IF (NEW.latitude IS NULL)
       <> (NEW.longitude IS NULL)
    THEN

        RAISE EXCEPTION 'INCOMPLETE_COORDINATES'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.latitude IS NOT NULL
       AND NOT (
           NEW.latitude BETWEEN -90 AND 90
       )
    THEN

        RAISE EXCEPTION 'INVALID_LATITUDE'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.longitude IS NOT NULL
       AND NOT (
           NEW.longitude BETWEEN -180 AND 180
       )
    THEN

        RAISE EXCEPTION 'INVALID_LONGITUDE'
            USING ERRCODE = '23514';

    END IF;


    -- ========================================================
    -- Validate expiration and start date
    -- ========================================================

    IF NEW.expires_at IS NOT NULL
       AND (
           NOT isfinite(NEW.expires_at)
           OR NEW.expires_at <= now()
       )
    THEN

        RAISE EXCEPTION 'INVALID_JOB_EXPIRATION'
            USING ERRCODE = '23514';

    END IF;


    IF NEW.start_date IS NOT NULL
       AND NOT isfinite(NEW.start_date)
    THEN

        RAISE EXCEPTION 'INVALID_JOB_START_DATE'
            USING ERRCODE = '23514';

    END IF;


    -- ========================================================
    -- Database-controlled values
    -- ========================================================

    NEW.status := 'open';

    NEW.created_at := now();
    NEW.updated_at := now();


    -- ========================================================
    -- Database risk screening
    -- ========================================================

    v_reasons := public.job_listing_risk_reasons(
        NEW.title,
        NEW.description,
        NEW.salary_min,
        NEW.salary_max,
        NEW.salary_period
    );


    IF cardinality(v_reasons) > 0 THEN

        NEW.moderation_status := 'pending_review';

    ELSE

        NEW.moderation_status := 'active';

    END IF;


    RETURN NEW;

END;

$function$;


-- ============================================================
-- 2. AUTOMATIC RISK EVENT CREATION
-- ============================================================

CREATE OR REPLACE FUNCTION public.record_job_listing_risk()

RETURNS trigger

LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_reasons text[];

BEGIN

    -- Skip trusted maintenance operations without user session.

    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.moderation_status <> 'pending_review' THEN
        RETURN NEW;
    END IF;


    v_reasons := public.job_listing_risk_reasons(
        NEW.title,
        NEW.description,
        NEW.salary_min,
        NEW.salary_max,
        NEW.salary_period
    );


    IF cardinality(v_reasons) > 0 THEN

        INSERT INTO public.risk_events (
            event_type,
            severity,
            target_type,
            target_id,
            metadata,
            ip_hash
        )

        VALUES (
            'suspicious_listing',
            'high',
            'job',
            NEW.id,

            jsonb_build_object(
                'title', NEW.title,
                'employer_id', NEW.employer_id,
                'reasons', to_jsonb(v_reasons),
                'source', 'database_trigger'
            ),

            NULL
        );

    END IF;


    RETURN NEW;

END;

$function$;


-- ============================================================
-- 3. INSTALL DATABASE TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS
    trg_guard_job_listing_insert
ON public.job_listings;


CREATE TRIGGER trg_guard_job_listing_insert

BEFORE INSERT

ON public.job_listings

FOR EACH ROW

EXECUTE FUNCTION public.guard_job_listing_insert();


DROP TRIGGER IF EXISTS
    trg_record_job_listing_risk
ON public.job_listings;


CREATE TRIGGER trg_record_job_listing_risk

AFTER INSERT

ON public.job_listings

FOR EACH ROW

EXECUTE FUNCTION public.record_job_listing_risk();


-- ============================================================
-- 4. RESTRICT DIRECT TRIGGER FUNCTION EXECUTION
-- ============================================================

REVOKE ALL ON FUNCTION
    public.guard_job_listing_insert()
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.record_job_listing_risk()
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 5. REMOVE EXCESSIVE TABLE-LEVEL PRIVILEGES
-- ============================================================

REVOKE INSERT, UPDATE

ON TABLE public.job_listings

FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 6. REMOVE EXISTING COLUMN-LEVEL WRITE PRIVILEGES
-- ============================================================

DO $revoke_columns$

DECLARE

    v_columns text;

BEGIN

    SELECT string_agg(
        quote_ident(column_name),
        ', ' ORDER BY ordinal_position
    )

    INTO v_columns

    FROM information_schema.columns

    WHERE table_schema = 'public'
      AND table_name = 'job_listings';


    EXECUTE format(
        'REVOKE INSERT (%s), UPDATE (%s)
         ON TABLE public.job_listings
         FROM PUBLIC, anon, authenticated',
        v_columns,
        v_columns
    );

END;

$revoke_columns$;


-- ============================================================
-- 7. GRANT ONLY REQUIRED INSERT COLUMNS
-- ============================================================

GRANT INSERT (
    employer_id,
    category_id,
    title,
    description,
    job_type,
    salary_min,
    salary_max,
    salary_period,
    workers_needed,
    province,
    city,
    address,
    latitude,
    longitude,
    is_urgent,
    start_date,
    expires_at
)

ON TABLE public.job_listings

TO authenticated;


-- ============================================================
-- 8. PRESERVE EXISTING STATUS UPDATE FEATURE
-- ============================================================

GRANT UPDATE (
    status
)

ON TABLE public.job_listings

TO authenticated;


-- ============================================================
-- 9. VERIFY COLUMN PRIVILEGES
-- ============================================================

DO $checks$

DECLARE

    v_column record;

    v_insert_columns text[] := ARRAY[
        'employer_id',
        'category_id',
        'title',
        'description',
        'job_type',
        'salary_min',
        'salary_max',
        'salary_period',
        'workers_needed',
        'province',
        'city',
        'address',
        'latitude',
        'longitude',
        'is_urgent',
        'start_date',
        'expires_at'
    ];

BEGIN

    IF has_table_privilege(
        'authenticated',
        'public.job_listings',
        'INSERT'
    )

    OR has_table_privilege(
        'authenticated',
        'public.job_listings',
        'UPDATE'
    )

    THEN

        RAISE EXCEPTION
            'Excessive table-level write privileges remain';

    END IF;


    FOR v_column IN

        SELECT column_name

        FROM information_schema.columns

        WHERE table_schema = 'public'
          AND table_name = 'job_listings'

    LOOP

        IF has_column_privilege(
            'authenticated',
            'public.job_listings',
            v_column.column_name,
            'INSERT'
        )

        IS DISTINCT FROM
            (v_column.column_name = ANY(v_insert_columns))

        THEN

            RAISE EXCEPTION
                'Unexpected INSERT privilege: %',
                v_column.column_name;

        END IF;


        IF has_column_privilege(
            'authenticated',
            'public.job_listings',
            v_column.column_name,
            'UPDATE'
        )

        IS DISTINCT FROM
            (v_column.column_name = 'status')

        THEN

            RAISE EXCEPTION
                'Unexpected UPDATE privilege: %',
                v_column.column_name;

        END IF;


        IF has_column_privilege(
            'anon',
            'public.job_listings',
            v_column.column_name,
            'INSERT'
        )

        OR has_column_privilege(
            'anon',
            'public.job_listings',
            v_column.column_name,
            'UPDATE'
        )

        THEN

            RAISE EXCEPTION
                'Unexpected anonymous write privilege: %',
                v_column.column_name;

        END IF;

    END LOOP;


    RAISE NOTICE
        'Job listings column privilege verification passed';

END;

$checks$;


-- ============================================================
-- 10. COMMIT
-- ============================================================

COMMIT;
