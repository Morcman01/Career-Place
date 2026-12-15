
-- ============================================================
-- CAREERPLACE - IP HASH PRIVACY HARDENING
-- Migration: 20261216031000_ip_hash_privacy
--
-- Objectives:
-- 1. Prevent direct access to historical IP hashes.
-- 2. Preserve non-sensitive review and risk event fields.
-- 3. Preserve existing RLS policies.
-- 4. Preserve historical records.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. REMOVE TABLE-LEVEL SELECT PRIVILEGES
-- ============================================================

REVOKE SELECT
ON TABLE public.user_reviews
FROM PUBLIC, anon, authenticated;

REVOKE SELECT
ON TABLE public.risk_events
FROM PUBLIC, anon, authenticated;


-- Explicitly remove IP hash column privileges.

REVOKE SELECT (ip_hash)
ON TABLE public.user_reviews
FROM PUBLIC, anon, authenticated;

REVOKE SELECT (ip_hash)
ON TABLE public.risk_events
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 2. RESTORE SAFE REVIEW COLUMN ACCESS
-- ============================================================

GRANT SELECT (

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
    moderation_status

)

ON TABLE public.user_reviews

TO authenticated;


-- ============================================================
-- 3. RESTORE SAFE RISK EVENT COLUMN ACCESS
-- ============================================================

GRANT SELECT (

    id,
    event_type,
    severity,
    target_type,
    target_id,
    metadata,
    is_resolved,
    created_at

)

ON TABLE public.risk_events

TO authenticated;


-- Existing RLS policies remain unchanged.
-- Ordinary users cannot read risk event rows.
-- Staff can read permitted risk event columns.
--
-- Historical IP hash values remain stored.
-- Internal SECURITY DEFINER functions retain access
-- through their database owner privileges.


-- ============================================================
-- 4. VERIFY COLUMN PRIVILEGES
-- ============================================================

DO $checks$

DECLARE

    v_column record;

    v_table text;

    v_role text;

    v_privilege text;

    v_expected_select boolean;

    v_select_checks integer := 0;

    v_write_checks integer := 0;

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

        v_expected_select :=
            v_column.column_name <> 'ip_hash';


        -- Verify authenticated SELECT access.

        IF has_column_privilege(

            'authenticated',
            v_table,
            v_column.column_name,
            'SELECT'

        )

        IS DISTINCT FROM v_expected_select

        THEN

            RAISE EXCEPTION

                'Unexpected SELECT privilege: %.%',

                v_column.table_name,
                v_column.column_name;

        END IF;

        v_select_checks := v_select_checks + 1;


        -- Anonymous users must not read any column.

        IF has_column_privilege(

            'anon',
            v_table,
            v_column.column_name,
            'SELECT'

        )

        THEN

            RAISE EXCEPTION

                'Anonymous SELECT privilege: %.%',

                v_column.table_name,
                v_column.column_name;

        END IF;

        v_select_checks := v_select_checks + 1;

    END LOOP;


    -- Verify IP hash write protection is preserved.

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
                'UPDATE'

            ]

            LOOP

                IF has_column_privilege(

                    v_role,
                    v_table,
                    'ip_hash',
                    v_privilege

                )

                THEN

                    RAISE EXCEPTION

                        'Unexpected IP hash privilege: % % %',

                        v_role,
                        v_table,
                        v_privilege;

                END IF;

                v_write_checks := v_write_checks + 1;

            END LOOP;

        END LOOP;

    END LOOP;


    RAISE NOTICE

        'SELECT privilege checks passed: %',

        v_select_checks;


    RAISE NOTICE

        'IP hash write protection checks passed: %',

        v_write_checks;


    RAISE NOTICE

        'IP HASH PRIVACY HARDENING PASSED';

END;

$checks$;


COMMIT;
