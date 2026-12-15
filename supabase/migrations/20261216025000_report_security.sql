
-- ============================================================
-- CAREERPLACE - REPORT SECURITY HARDENING
-- Migration: 20261216025000_report_security
--
-- Objectives:
-- 1. Validate report targets at database level.
-- 2. Prevent forged report ownership and metadata.
-- 3. Record audit logs automatically.
-- 4. Preserve the 3-distinct-reporter threshold.
-- 5. Prevent repeated manual audit logging.
-- 6. Restrict direct moderation table modifications.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. REPORT DUPLICATE PROTECTION
-- ============================================================

-- A profile may only be reported once by the same reporter.

CREATE UNIQUE INDEX IF NOT EXISTS
    reports_secure_profile_once_idx

ON public.reports (
    reporter_id,
    target_id
)

WHERE target_type = 'profile';


-- For other target types, only one pending report
-- per reporter and target is allowed.

CREATE UNIQUE INDEX IF NOT EXISTS
    reports_secure_pending_target_idx

ON public.reports (
    reporter_id,
    target_type,
    target_id
)

WHERE target_type <> 'profile'
  AND status = 'pending';


-- ============================================================
-- 2. VALIDATE REPORT INSERTION
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_report_insert()

RETURNS trigger

LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''

AS $function$

DECLARE

    v_actor_id uuid := auth.uid();

    v_reported_user_id uuid;

BEGIN

    -- Allow trusted maintenance operations.

    IF v_actor_id IS NULL THEN

        IF current_user IN ('anon', 'authenticated') THEN
            RAISE EXCEPTION
                'AUTHENTICATION_REQUIRED'
                USING ERRCODE = '42501';
        END IF;

        RETURN NEW;

    END IF;


    -- Authentication and ownership validation.

    IF public.is_current_user_banned() THEN

        RAISE EXCEPTION
            'USER_BANNED'
            USING ERRCODE = '42501';

    END IF;


    IF NEW.reporter_id IS DISTINCT FROM v_actor_id THEN

        RAISE EXCEPTION
            'INVALID_REPORTER'
            USING ERRCODE = '42501';

    END IF;


    -- Validate target type.

    IF NEW.target_type IS NULL

       OR NEW.target_type NOT IN (
           'job',
           'profile',
           'review'
       )

       OR NEW.target_id IS NULL

    THEN

        RAISE EXCEPTION
            'REPORT_INVALID_TARGET'
            USING ERRCODE = '22023';

    END IF;


    -- Validate report reason.

    IF NEW.reason IS NULL

       OR NEW.reason NOT IN (
           'fraud_or_scam',
           'dangerous_or_illegal',
           'upfront_fee_or_ktp_request',
           'fake_profile_or_spam',
           'other'
       )

    THEN

        RAISE EXCEPTION
            'REPORT_INVALID_REASON'
            USING ERRCODE = '22023';

    END IF;


    -- Normalize leading and trailing whitespace.

    NEW.details := NULLIF(

        regexp_replace(

            COALESCE(NEW.details, ''),

            '^[[:space:]]+|[[:space:]]+$',

            '',

            'g'

        ),

        ''

    );


    IF char_length(COALESCE(NEW.details, '')) > 1000

    THEN

        RAISE EXCEPTION
            'REPORT_DETAILS_TOO_LONG'
            USING ERRCODE = '22023';

    END IF;


    IF NEW.reason = 'other'

       AND char_length(
           COALESCE(NEW.details, '')
       ) < 10

    THEN

        RAISE EXCEPTION
            'REPORT_DETAILS_REQUIRED'
            USING ERRCODE = '22023';

    END IF;


    -- Resolve the actual reported user.
    --
    -- SECURITY INVOKER ensures these queries use the
    -- reporting user's existing access permissions.

    CASE NEW.target_type

        WHEN 'profile' THEN

            SELECT p.id

            INTO v_reported_user_id

            FROM public.public_profiles p

            WHERE p.id = NEW.target_id;


        WHEN 'job' THEN

            SELECT j.employer_id

            INTO v_reported_user_id

            FROM public.job_listings j

            WHERE j.id = NEW.target_id;


        WHEN 'review' THEN

            SELECT r.reviewer_id

            INTO v_reported_user_id

            FROM public.user_reviews r

            WHERE r.id = NEW.target_id;

    END CASE;


    IF v_reported_user_id IS NULL THEN

        RAISE EXCEPTION
            'REPORT_TARGET_NOT_FOUND'
            USING ERRCODE = 'P0002';

    END IF;


    -- Prevent reporting one's own content.

    IF v_reported_user_id = v_actor_id THEN

        RAISE EXCEPTION
            'REPORT_SELF_TARGET'
            USING ERRCODE = '22023';

    END IF;


    -- Database-managed fields.

    NEW.reported_user_id := v_reported_user_id;

    NEW.status := 'pending';

    NEW.created_at := now();


    RETURN NEW;

END;

$function$;


-- ============================================================
-- 3. AUTOMATIC REPORT AUDIT AND RISK DETECTION
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.record_report_audit_and_threshold()

RETURNS trigger

LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_pending_count bigint;

    v_already_alerted boolean;

BEGIN

    -- Do not generate automatic events for trusted
    -- maintenance imports without a user context.

    IF auth.uid() IS NULL THEN

        RETURN NEW;

    END IF;


    IF NEW.reporter_id IS DISTINCT FROM auth.uid() THEN

        RAISE EXCEPTION
            'INVALID_REPORTER'
            USING ERRCODE = '42501';

    END IF;


    -- Serialize threshold checks for the same target.
    -- The lock is released automatically when the
    -- transaction commits or rolls back.

    PERFORM pg_catalog.pg_advisory_xact_lock(

        pg_catalog.hashtextextended(

            'careerplace:report:'

            || NEW.target_type

            || ':'

            || NEW.target_id::text,

            0

        )

    );


    -- Record a single submission audit entry.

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

        NEW.reporter_id,

        NEW.reporter_id,

        NEW.reported_user_id,

        'report_submitted',

        NEW.target_type,

        NEW.target_id,

        COALESCE(
            NULLIF(NEW.details, ''),
            NEW.reason
        ),

        jsonb_build_object(

            'report_id',
            NEW.id,

            'report_reason_category',
            NEW.reason,

            'source',
            'database_trigger'

        )

    );


    -- Count distinct pending reporters.

    SELECT COUNT(DISTINCT r.reporter_id)

    INTO v_pending_count

    FROM public.reports r

    WHERE r.target_type = NEW.target_type

      AND r.target_id = NEW.target_id

      AND r.status = 'pending';


    IF v_pending_count >= 3 THEN


        SELECT EXISTS (

            SELECT 1

            FROM public.risk_events e

            WHERE e.event_type =
                'multiple_user_reports'

              AND e.target_type =
                  NEW.target_type

              AND e.target_id =
                  NEW.target_id

              AND e.is_resolved = false

        )

        INTO v_already_alerted;


        IF NOT v_already_alerted THEN

            INSERT INTO public.risk_events (

                event_type,
                severity,
                target_type,
                target_id,
                metadata

            )

            VALUES (

                'multiple_user_reports',

                'high',

                NEW.target_type,

                NEW.target_id,

                jsonb_build_object(

                    'pending_report_count',
                    v_pending_count,

                    'reported_user_id',
                    NEW.reported_user_id,

                    'latest_report_id',
                    NEW.id,

                    'source',
                    'database_trigger'

                )

            );

        END IF;

    END IF;


    RETURN NEW;

END;

$function$;


-- ============================================================
-- 4. REGISTER DATABASE TRIGGERS
-- ============================================================

CREATE TRIGGER trg_guard_report_insert

BEFORE INSERT

ON public.reports

FOR EACH ROW

EXECUTE FUNCTION public.guard_report_insert();


CREATE TRIGGER trg_record_report_audit_threshold

AFTER INSERT

ON public.reports

FOR EACH ROW

EXECUTE FUNCTION
    public.record_report_audit_and_threshold();


-- ============================================================
-- 5. PROTECT INTERNAL FUNCTIONS
-- ============================================================

REVOKE ALL ON FUNCTION
    public.guard_report_insert()

FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.record_report_audit_and_threshold()

FROM PUBLIC, anon, authenticated, service_role;


-- Disable legacy client-callable report audit RPC.
-- The new trigger replaces this functionality.

REVOKE ALL ON FUNCTION
    public.log_report_audit_and_check_threshold(uuid)

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 6. RESTRICT REPORT TABLE PRIVILEGES
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER

ON TABLE public.reports

FROM PUBLIC, anon, authenticated;


REVOKE INSERT (

    id,
    reporter_id,
    reported_user_id,
    target_type,
    target_id,
    reason,
    details,
    status,
    created_at

)

ON TABLE public.reports

FROM PUBLIC, anon, authenticated;


REVOKE UPDATE (

    id,
    reporter_id,
    reported_user_id,
    target_type,
    target_id,
    reason,
    details,
    status,
    created_at

)

ON TABLE public.reports

FROM PUBLIC, anon, authenticated;


GRANT INSERT (

    reporter_id,
    target_type,
    target_id,
    reason,
    details

)

ON TABLE public.reports

TO authenticated;


-- ============================================================
-- 7. PROTECT REPORT ROW ACCESS
-- ============================================================

ALTER TABLE public.reports

ENABLE ROW LEVEL SECURITY;


ALTER POLICY "Users can insert own reports"

ON public.reports

TO authenticated

WITH CHECK (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND reporter_id = auth.uid()

    AND reported_user_id IS NOT NULL

    AND reported_user_id <> auth.uid()

    AND status = 'pending'

);


-- Required for INSERT ... RETURNING.
-- Users may read only their own submitted reports.

CREATE POLICY "Users can view own reports"

ON public.reports

FOR SELECT

TO authenticated

USING (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND reporter_id = auth.uid()

);


-- Staff moderation must go through authorized RPCs.

DROP POLICY IF EXISTS "Staff can update reports"

ON public.reports;


-- Keep the existing staff SELECT policy.


-- ============================================================
-- 8. PROTECT AUDIT LOG INTEGRITY
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER

ON TABLE public.audit_logs

FROM PUBLIC, anon, authenticated;


REVOKE INSERT (

    id,
    actor_id,
    reporter_id,
    reported_user_id,
    action,
    target_type,
    target_id,
    reason,
    metadata,
    created_at

)

ON TABLE public.audit_logs

FROM PUBLIC, anon, authenticated;


REVOKE UPDATE (

    id,
    actor_id,
    reporter_id,
    reported_user_id,
    action,
    target_type,
    target_id,
    reason,
    metadata,
    created_at

)

ON TABLE public.audit_logs

FROM PUBLIC, anon, authenticated;


DROP POLICY IF EXISTS "Staff can insert audit logs"

ON public.audit_logs;


-- Keep the existing staff SELECT policy.
-- Security-definer moderation functions retain
-- their internal audit logging capabilities.


-- ============================================================
-- 9. VERIFY SECURITY PRIVILEGES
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
              'reports',
              'audit_logs'
          )

    LOOP

        v_table := format(
            'public.%I',
            v_column.table_name
        );


        v_expected_insert :=

            v_column.table_name = 'reports'

            AND v_column.column_name IN (

                'reporter_id',
                'target_type',
                'target_id',
                'reason',
                'details'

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

                'Anonymous write privilege: %.%',

                v_column.table_name,

                v_column.column_name;

        END IF;

    END LOOP;


    -- No direct table-wide modification privileges.

    FOREACH v_table IN ARRAY ARRAY[

        'public.reports',

        'public.audit_logs'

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

                        'Unexpected % privilege for % on %',

                        v_privilege,

                        v_role,

                        v_table;

                END IF;

            END LOOP;

        END LOOP;

    END LOOP;


    -- No direct execution of internal functions.

    FOREACH v_function IN ARRAY ARRAY[

        'public.guard_report_insert()',

        'public.record_report_audit_and_threshold()',

        'public.log_report_audit_and_check_threshold(uuid)'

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
        'All report column privilege checks passed';

    RAISE NOTICE
        'All audit log privilege checks passed';

    RAISE NOTICE
        'All table privilege checks passed';

    RAISE NOTICE
        'All internal function checks passed';

END;

$checks$;


COMMIT;
