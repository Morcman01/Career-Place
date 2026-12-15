BEGIN;

-- Preserve historical audit records after actor deletion.
-- actor_id remains a non-null historical UUID.

ALTER TABLE public.audit_logs
DROP CONSTRAINT audit_logs_actor_id_fkey;

COMMENT ON COLUMN public.audit_logs.actor_id IS
'Historical actor UUID retained after profile deletion.';

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.audit_logs'::regclass
          AND conname = 'audit_logs_actor_id_fkey'
    ) THEN
        RAISE EXCEPTION 'ACTOR_FOREIGN_KEY_STILL_EXISTS';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'audit_logs'
          AND column_name = 'actor_id'
          AND data_type = 'uuid'
          AND is_nullable = 'NO'
    ) THEN
        RAISE EXCEPTION 'ACTOR_ID_STRUCTURE_CHANGED';
    END IF;

    IF has_any_column_privilege(
        'authenticated',
        'public.audit_logs',
        'INSERT'
    )
    OR has_any_column_privilege(
        'authenticated',
        'public.audit_logs',
        'UPDATE'
    )
    OR has_table_privilege(
        'authenticated',
        'public.audit_logs',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'UNSAFE_AUDIT_LOG_WRITE_ACCESS';
    END IF;

    RAISE NOTICE 'Audit log retention configuration verified.';

END;
$$;

COMMIT;
