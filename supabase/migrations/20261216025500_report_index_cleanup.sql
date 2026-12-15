BEGIN;

SET LOCAL lock_timeout = '5s';

DO $cleanup$
DECLARE
    v_pair record;
    v_original regclass;
    v_duplicate regclass;
BEGIN
    FOR v_pair IN
        SELECT *
        FROM (
            VALUES
                (
                    'idx_reports_unique_pending_non_profile',
                    'reports_secure_pending_target_idx'
                ),
                (
                    'idx_reports_unique_profile_once',
                    'reports_secure_profile_once_idx'
                )
        ) AS pairs(original_name, duplicate_name)
    LOOP

        v_original := to_regclass(
            format('public.%I', v_pair.original_name)
        );

        v_duplicate := to_regclass(
            format('public.%I', v_pair.duplicate_name)
        );

        IF v_duplicate IS NULL THEN
            RAISE EXCEPTION 'Expected index missing: %',
                v_pair.duplicate_name;
        END IF;

        -- Preserve the new index if the original is absent.
        IF v_original IS NULL THEN
            RAISE NOTICE 'Original index absent; preserving %',
                v_pair.duplicate_name;
            CONTINUE;
        END IF;

        -- Ensure the original index is valid and unique.
        IF NOT EXISTS (
            SELECT 1
            FROM pg_index
            WHERE indexrelid = v_original
              AND indrelid = 'public.reports'::regclass
              AND indisunique
              AND indisvalid
              AND indisready
              AND indislive
        ) THEN
            RAISE EXCEPTION 'Original index is not valid: %',
                v_pair.original_name;
        END IF;

        -- Compare index definitions, excluding their names.
        IF split_part(
            pg_get_indexdef(v_original), ' ON ', 2
        ) IS DISTINCT FROM split_part(
            pg_get_indexdef(v_duplicate), ' ON ', 2
        ) THEN
            RAISE EXCEPTION 'Index definitions differ: %',
                v_pair.original_name;
        END IF;

        EXECUTE format(
            'DROP INDEX public.%I',
            v_pair.duplicate_name
        );

        RAISE NOTICE 'Redundant index removed: %',
            v_pair.duplicate_name;

    END LOOP;

    RAISE NOTICE 'REPORT INDEX CLEANUP PASSED';
END;
$cleanup$;

COMMIT;