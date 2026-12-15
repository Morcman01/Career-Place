
-- ============================================================
-- CAREERPLACE - REVIEW RISK SECURITY
-- Migration: 20261216030000_review_risk_security
--
-- Objectives:
-- 1. Move review velocity detection into the database.
-- 2. Prevent client-generated risk events.
-- 3. Prevent client-controlled IP hashes.
-- 4. Protect risk event integrity.
-- 5. Preserve existing review and moderation workflows.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. AUTOMATIC REVIEW VELOCITY DETECTION
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.record_review_velocity_risk()

RETURNS trigger

LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_target_count bigint;

    v_window_end timestamptz;

BEGIN

    -- Skip trusted maintenance imports without
    -- an authenticated user context.

    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;


    -- Verify the review belongs to the current user.

    IF NEW.reviewer_id IS DISTINCT FROM auth.uid() THEN

        RAISE EXCEPTION
            'INVALID_REVIEWER'
            USING ERRCODE = '42501';

    END IF;


    IF public.is_current_user_banned() THEN

        RAISE EXCEPTION
            'USER_BANNED'
            USING ERRCODE = '42501';

    END IF;


    -- Serialize review velocity checks for
    -- the same reviewed profile.

    PERFORM pg_catalog.pg_advisory_xact_lock(

        pg_catalog.hashtextextended(

            'careerplace:review_velocity:'

            || NEW.reviewee_id::text,

            0

        )

    );


    -- Use the current wall-clock time after
    -- acquiring the transaction lock.

    v_window_end := clock_timestamp();


    -- Count reviews targeting the same user
    -- during the preceding ten minutes.

    SELECT COUNT(*)

    INTO v_target_count

    FROM public.user_reviews r

    WHERE r.reviewee_id = NEW.reviewee_id

      AND r.created_at >=
          v_window_end - interval '10 minutes'

      AND r.created_at <= v_window_end;


    -- Preserve the original threshold:
    -- more than five reviews within ten minutes.

    IF v_target_count > 5 THEN

        INSERT INTO public.risk_events (

            event_type,
            severity,
            target_type,
            target_id,
            metadata,
            ip_hash

        )

        VALUES (

            'review_bomb',

            'high',

            'profile',

            NEW.reviewee_id,

            jsonb_build_object(

                'review_id',
                NEW.id,

                'job_id',
                NEW.job_id,

                'reviewer_id',
                NEW.reviewer_id,

                'recent_target_count_10m',
                v_target_count,

                'recent_ip_count_10m',
                NULL,

                'source',
                'database_trigger'

            ),

            NULL

        );

    END IF;


    RETURN NEW;

END;

$function$;


-- ============================================================
-- 2. REGISTER REVIEW RISK TRIGGER
-- ============================================================

CREATE TRIGGER trg_record_review_velocity_risk

AFTER INSERT

ON public.user_reviews

FOR EACH ROW

EXECUTE FUNCTION public.record_review_velocity_risk();


-- ============================================================
-- 3. DISABLE LEGACY CLIENT-CALLABLE RISK FUNCTIONS
-- ============================================================

REVOKE ALL ON FUNCTION
    public.record_review_velocity_risk()

FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.check_review_velocity(uuid, text)

FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.log_risk_event(
        text,
        text,
        text,
        uuid,
        jsonb,
        text
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Harden the legacy functions' search paths.
-- Keep their definitions for migration history.

ALTER FUNCTION
    public.check_review_velocity(uuid, text)

SET search_path = '';


ALTER FUNCTION
    public.log_risk_event(
        text,
        text,
        text,
        uuid,
        jsonb,
        text
    )

SET search_path = '';


-- ============================================================
-- 4. RESTRICT REVIEW INSERT PRIVILEGES
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER

ON TABLE public.user_reviews

FROM PUBLIC, anon, authenticated;


REVOKE INSERT (

    id,
    job_id,
    application_id,
    reviewer_id,
    reviewee_id,
    reviewee_role,
    rating,
    comment,
    created_at,
    updated_at,
    moderation_status,
    ip_hash

)

ON TABLE public.user_reviews

FROM PUBLIC, anon, authenticated;


GRANT INSERT (

    job_id,
    application_id,
    reviewer_id,
    reviewee_id,
    reviewee_role,
    rating,
    comment

)

ON TABLE public.user_reviews

TO authenticated;


-- moderation_status now uses its existing
-- database default of 'active'.
--
-- ip_hash uses its existing NULL default.
--
-- Existing review records are not modified.


-- ============================================================
-- 5. PROTECT RISK EVENT INTEGRITY
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER

ON TABLE public.risk_events

FROM PUBLIC, anon, authenticated;


REVOKE INSERT (

    id,
    event_type,
    severity,
    target_type,
    target_id,
    metadata,
    ip_hash,
    is_resolved,
    created_at

)

ON TABLE public.risk_events

FROM PUBLIC, anon, authenticated;


REVOKE UPDATE (

    id,
    event_type,
    severity,
    target_type,
    target_id,
    metadata,
    ip_hash,
    is_resolved,
    created_at

)

ON TABLE public.risk_events

FROM PUBLIC, anon, authenticated;


-- Staff must resolve risk events through
-- authorized moderation RPCs.

DROP POLICY IF EXISTS
    "Staff can resolve risk events"

ON public.risk_events;


-- Keep the existing staff SELECT policy.
-- Database triggers and authorized security-definer
-- moderation functions retain their internal access.


-- ============================================================
-- 6. VERIFY COLUMN AND FUNCTION PRIVILEGES
-- ============================================================

DO $checks$

DECLARE

    v_column record;

    v_table text;

    v_role text;

    v_function text;

    v_privilege text;

    v_expected_insert boolean;

BEGIN

    FOR v_column IN

        SELECT table_name, column_name

        FROM information_schema.columns

        WHERE table_schema = 'public'

          AND table_name IN (
              'user_reviews',
              'risk_events'
          )

    LOOP

        v_table := format(
            'public.%I',
            v_column.table_name
        );


        v_expected_insert :=

            v_column.table_name = 'user_reviews'

            AND v_column.column_name IN (

                'job_id',
                'application_id',
                'reviewer_id',
                'reviewee_id',
                'reviewee_role',
                'rating',
                'comment'

            );


        IF has_column_privilege(

            'authenticated',
            v_table,
            v_column.column_name,
            'INSERT'

        )

        IS DISTINCT FROM v_expected_insert

        THEN

            RAISE EXCEPTION

                'Unexpected INSERT privilege: %.%',

                v_column.table_name,
                v_column.column_name;

        END IF;


        IF has_column_privilege(

            'authenticated',
            v_table,
            v_column.column_name,
            'UPDATE'

        )

        THEN

            RAISE EXCEPTION

                'Unexpected UPDATE privilege: %.%',

                v_column.table_name,
                v_column.column_name;

        END IF;


        IF has_column_privilege(

            'anon',
            v_table,
            v_column.column_name,
            'INSERT'

        )

        OR has_column_privilege(

            'anon',
            v_table,
            v_column.column_name,
            'UPDATE'

        )

        THEN

            RAISE EXCEPTION

                'Unexpected anonymous privilege: %.%',

                v_column.table_name,
                v_column.column_name;

        END IF;

    END LOOP;


    -- Verify broad table privileges.

    FOREACH v_table IN ARRAY ARRAY[

        'public.user_reviews',
        'public.risk_events'

    ]

    LOOP

        FOREACH v_role IN ARRAY ARRAY[

            'anon',
            'authenticated'

        ]

        LOOP

            FOREACH v_privilege IN ARRAY ARRAY[

                'INSERT',
                'UPDATE',
                'DELETE',
                'TRUNCATE',
                'TRIGGER'

            ]

            LOOP

                IF has_table_privilege(

                    v_role,
                    v_table,
                    v_privilege

                )

                THEN

                    RAISE EXCEPTION

                        'Unexpected % privilege: % on %',

                        v_privilege,
                        v_role,
                        v_table;

                END IF;

            END LOOP;

        END LOOP;

    END LOOP;


    -- Verify internal function permissions.

    FOREACH v_function IN ARRAY ARRAY[

        'public.record_review_velocity_risk()',

        'public.check_review_velocity(uuid,text)',

        'public.log_risk_event(text,text,text,uuid,jsonb,text)'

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

            )

            THEN

                RAISE EXCEPTION

                    'Unexpected EXECUTE privilege: % for %',

                    v_function,
                    v_role;

            END IF;

        END LOOP;

    END LOOP;


    RAISE NOTICE
        'All review column privilege checks passed';

    RAISE NOTICE
        'All risk event privilege checks passed';

    RAISE NOTICE
        'All table privilege checks passed';

    RAISE NOTICE
        'All internal function checks passed';

END;

$checks$;


COMMIT;
