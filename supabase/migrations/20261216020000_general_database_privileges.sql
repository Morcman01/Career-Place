
-- ============================================================
-- CAREERPLACE - GENERAL DATABASE PRIVILEGES HARDENING
-- Migration: 20261216020000_general_database_privileges
--
-- Objectives:
-- 1. Remove unnecessary TRUNCATE privileges.
-- 2. Remove unnecessary TRIGGER privileges.
-- 3. Preserve existing CRUD and column-level privileges.
-- 4. Preserve existing RLS policies and database triggers.
-- 5. Verify effective privileges before committing.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ============================================================
-- 1. Remove unnecessary privileges from application roles
-- ============================================================

REVOKE TRUNCATE, TRIGGER
ON TABLE
    public.applications,
    public.audit_logs,
    public.ban_appeals,
    public.chat_conversations,
    public.chat_messages,
    public.job_categories,
    public.job_hires,
    public.job_listings,
    public.profiles,
    public.reports,
    public.risk_events,
    public.user_reviews
FROM anon, authenticated;

-- ============================================================
-- 2. Verify effective privileges
-- ============================================================

DO $$
DECLARE
    v_table text;
    v_role text;

    v_tables text[] := ARRAY[
        'applications',
        'audit_logs',
        'ban_appeals',
        'chat_conversations',
        'chat_messages',
        'job_categories',
        'job_hires',
        'job_listings',
        'profiles',
        'reports',
        'risk_events',
        'user_reviews'
    ];

    v_roles text[] := ARRAY[
        'anon',
        'authenticated'
    ];

BEGIN

    FOREACH v_table IN ARRAY v_tables
    LOOP

        FOREACH v_role IN ARRAY v_roles
        LOOP

            IF has_table_privilege(
                v_role,
                format('public.%I', v_table),
                'TRUNCATE'
            ) THEN

                RAISE EXCEPTION
                    'TRUNCATE privilege still exists: % on %',
                    v_role,
                    v_table;

            END IF;

            IF has_table_privilege(
                v_role,
                format('public.%I', v_table),
                'TRIGGER'
            ) THEN

                RAISE EXCEPTION
                    'TRIGGER privilege still exists: % on %',
                    v_role,
                    v_table;

            END IF;

        END LOOP;

    END LOOP;

    RAISE NOTICE
        'All 48 general database privilege checks passed';

END;
$$;

-- ============================================================
-- 3. Commit verified changes
-- ============================================================

COMMIT;
