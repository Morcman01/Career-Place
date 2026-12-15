
-- ============================================================
-- CAREERPLACE - CHAT SECURITY HARDENING
-- Migration: 20261216024000_chat_security
--
-- Objectives:
-- 1. Protect conversation participants.
-- 2. Protect message identity and content.
-- 3. Restrict read receipt updates.
-- 4. Prevent banned users from accessing chat.
-- 5. Preserve automatic conversation timestamps.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. VALIDATE MESSAGE CONTENT
-- ============================================================

ALTER TABLE public.chat_messages

ADD CONSTRAINT chat_messages_secure_content_check

CHECK (
    char_length(content) BETWEEN 1 AND 1000

    AND content ~ '[^[:space:]]'
);


-- ============================================================
-- 2. RESTRICT TABLE-LEVEL WRITE PRIVILEGES
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER

ON TABLE
    public.chat_conversations,
    public.chat_messages

FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 3. REMOVE EXISTING CONVERSATION COLUMN PRIVILEGES
-- ============================================================

REVOKE INSERT (
    id,
    job_id,
    employer_id,
    applicant_id,
    created_at,
    updated_at
)

ON TABLE public.chat_conversations

FROM PUBLIC, anon, authenticated;


REVOKE UPDATE (
    id,
    job_id,
    employer_id,
    applicant_id,
    created_at,
    updated_at
)

ON TABLE public.chat_conversations

FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 4. REMOVE EXISTING MESSAGE COLUMN PRIVILEGES
-- ============================================================

REVOKE INSERT (
    id,
    conversation_id,
    sender_id,
    content,
    is_read,
    created_at
)

ON TABLE public.chat_messages

FROM PUBLIC, anon, authenticated;


REVOKE UPDATE (
    id,
    conversation_id,
    sender_id,
    content,
    is_read,
    created_at
)

ON TABLE public.chat_messages

FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 5. GRANT MINIMUM REQUIRED PRIVILEGES
-- ============================================================

GRANT INSERT (
    job_id,
    employer_id,
    applicant_id
)

ON TABLE public.chat_conversations

TO authenticated;


GRANT INSERT (
    conversation_id,
    sender_id,
    content
)

ON TABLE public.chat_messages

TO authenticated;


GRANT UPDATE (
    is_read
)

ON TABLE public.chat_messages

TO authenticated;


-- ============================================================
-- 6. ENABLE ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.chat_conversations
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.chat_messages
ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 7. PROTECT CONVERSATION ACCESS
-- ============================================================

ALTER POLICY chat_conversations_select_participant

ON public.chat_conversations

TO authenticated

USING (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND (
        employer_id = auth.uid()
        OR applicant_id = auth.uid()
    )

);


-- ============================================================
-- 8. PROTECT CONVERSATION CREATION
-- ============================================================

ALTER POLICY chat_conversations_insert_applicant

ON public.chat_conversations

TO authenticated

WITH CHECK (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND applicant_id = auth.uid()

    AND employer_id <> applicant_id

    AND EXISTS (

        SELECT 1

        FROM public.job_listings j

        WHERE j.id = chat_conversations.job_id

          AND j.employer_id =
              chat_conversations.employer_id

    )

);


-- ============================================================
-- 9. REMOVE DIRECT CONVERSATION UPDATE POLICY
-- ============================================================

DROP POLICY IF EXISTS
    chat_conversations_update_participant

ON public.chat_conversations;


-- ============================================================
-- 10. PROTECT MESSAGE READ ACCESS
-- ============================================================

ALTER POLICY chat_messages_select_participant

ON public.chat_messages

TO authenticated

USING (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND EXISTS (

        SELECT 1

        FROM public.chat_conversations c

        WHERE c.id = chat_messages.conversation_id

          AND (
              c.employer_id = auth.uid()

              OR c.applicant_id = auth.uid()
          )

    )

);


-- ============================================================
-- 11. PROTECT MESSAGE CREATION
-- ============================================================

ALTER POLICY chat_messages_insert_participant

ON public.chat_messages

TO authenticated

WITH CHECK (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND sender_id = auth.uid()

    AND is_read = false

    AND EXISTS (

        SELECT 1

        FROM public.chat_conversations c

        WHERE c.id = chat_messages.conversation_id

          AND (
              c.employer_id = auth.uid()

              OR c.applicant_id = auth.uid()
          )

    )

);


-- ============================================================
-- 12. PROTECT READ RECEIPTS
-- ============================================================

ALTER POLICY chat_messages_update_read_participant

ON public.chat_messages

TO authenticated

USING (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND sender_id <> auth.uid()

    AND is_read = false

    AND EXISTS (

        SELECT 1

        FROM public.chat_conversations c

        WHERE c.id = chat_messages.conversation_id

          AND (
              c.employer_id = auth.uid()

              OR c.applicant_id = auth.uid()
          )

    )

)

WITH CHECK (

    auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND sender_id <> auth.uid()

    AND is_read = true

    AND EXISTS (

        SELECT 1

        FROM public.chat_conversations c

        WHERE c.id = chat_messages.conversation_id

          AND (
              c.employer_id = auth.uid()

              OR c.applicant_id = auth.uid()
          )

    )

);


-- ============================================================
-- 13. HARDEN CONVERSATION TIMESTAMP FUNCTION
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.touch_chat_conversation()

RETURNS trigger

LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''

AS $function$

BEGIN

    UPDATE public.chat_conversations

    SET updated_at = GREATEST(
        updated_at,
        NEW.created_at
    )

    WHERE id = NEW.conversation_id;


    RETURN NEW;

END;

$function$;


REVOKE ALL ON FUNCTION
    public.touch_chat_conversation()

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 14. VERIFY COLUMN PRIVILEGES
-- ============================================================

DO $checks$

DECLARE

    v_column record;
    v_table text;
    v_role text;

    v_expected_insert boolean;
    v_expected_update boolean;

BEGIN

    FOR v_column IN

        SELECT
            table_name,
            column_name

        FROM information_schema.columns

        WHERE table_schema = 'public'

          AND table_name IN (
              'chat_conversations',
              'chat_messages'
          )

    LOOP

        v_table :=
            format(
                'public.%I',
                v_column.table_name
            );


        v_expected_insert :=

            CASE

                WHEN v_column.table_name =
                    'chat_conversations'

                THEN v_column.column_name IN (
                    'job_id',
                    'employer_id',
                    'applicant_id'
                )

                WHEN v_column.table_name =
                    'chat_messages'

                THEN v_column.column_name IN (
                    'conversation_id',
                    'sender_id',
                    'content'
                )

                ELSE false

            END;


        v_expected_update :=

            v_column.table_name = 'chat_messages'

            AND v_column.column_name = 'is_read';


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

        IS DISTINCT FROM v_expected_update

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
                'Anonymous write privilege detected: %.%',
                v_column.table_name,
                v_column.column_name;

        END IF;

    END LOOP;


    -- Verify destructive and broad write privileges.

    FOREACH v_table IN ARRAY ARRAY[
        'public.chat_conversations',
        'public.chat_messages'
    ]

    LOOP

        FOREACH v_role IN ARRAY ARRAY[
            'anon',
            'authenticated'
        ]

        LOOP

            IF has_table_privilege(
                v_role, v_table, 'INSERT'
            )

            OR has_table_privilege(
                v_role, v_table, 'UPDATE'
            )

            OR has_table_privilege(
                v_role, v_table, 'DELETE'
            )

            OR has_table_privilege(
                v_role, v_table, 'TRUNCATE'
            )

            OR has_table_privilege(
                v_role, v_table, 'TRIGGER'
            )

            THEN

                RAISE EXCEPTION
                    'Excessive table privilege: % on %',
                    v_role,
                    v_table;

            END IF;

        END LOOP;

    END LOOP;


    -- Verify internal function privileges.

    FOREACH v_role IN ARRAY ARRAY[
        'anon',
        'authenticated',
        'service_role'
    ]

    LOOP

        IF has_function_privilege(
            v_role,
            'public.touch_chat_conversation()',
            'EXECUTE'
        )

        THEN

            RAISE EXCEPTION
                'Unexpected trigger function privilege: %',
                v_role;

        END IF;

    END LOOP;


    RAISE NOTICE
        'All chat column privilege checks passed';

    RAISE NOTICE
        'All chat table privilege checks passed';

    RAISE NOTICE
        'All chat function privilege checks passed';

END;

$checks$;


COMMIT;
