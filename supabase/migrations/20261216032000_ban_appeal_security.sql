
-- ============================================================
-- CAREERPLACE - BAN APPEAL SECURITY
-- Migration: 20261216032000_ban_appeal_security
--
-- Objectives:
-- 1. Protect appeal ownership and metadata.
-- 2. Bind appeals to the corresponding ban period.
-- 3. Prevent repeated appeal decisions.
-- 4. Serialize concurrent moderation decisions.
-- 5. Require authorized moderation RPCs.
-- 6. Preserve existing appeal history.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. ADD BAN PERIOD REFERENCE
-- ============================================================

ALTER TABLE public.ban_appeals

ADD COLUMN ban_started_at timestamptz;


COMMENT ON COLUMN public.ban_appeals.ban_started_at IS
    'Database-managed snapshot of the ban timestamp when the appeal was submitted.';


-- Existing historical appeals remain unchanged.
--
-- Legacy pending appeals without a trusted ban timestamp
-- cannot automatically unban a user.
-- Staff may reject them with an explanatory note,
-- allowing the user to submit a new appeal.


-- ============================================================
-- 2. VALIDATE APPEAL INSERTION
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_ban_appeal_insert()

RETURNS trigger

LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_actor_id uuid := auth.uid();

    v_moderation_status text;

    v_banned_at timestamptz;

BEGIN

    -- Authentication is required.

    IF v_actor_id IS NULL THEN

        RAISE EXCEPTION
            'AUTHENTICATION_REQUIRED'
            USING ERRCODE = '42501';

    END IF;


    -- Users may only submit their own appeals.

    IF NEW.user_id IS DISTINCT FROM v_actor_id THEN

        RAISE EXCEPTION
            'INVALID_APPEAL_OWNER'
            USING ERRCODE = '42501';

    END IF;


    -- Lock the user's profile.
    --
    -- This serializes appeal submissions with
    -- ban and unban operations affecting the same user.

    SELECT

        p.moderation_status,
        p.banned_at

    INTO

        v_moderation_status,
        v_banned_at

    FROM public.profiles p

    WHERE p.id = v_actor_id

    FOR UPDATE;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'PROFILE_NOT_FOUND'
            USING ERRCODE = 'P0002';

    END IF;


    -- Only currently banned users may appeal.

    IF v_moderation_status IS DISTINCT FROM 'removed' THEN

        RAISE EXCEPTION
            'ACCOUNT_NOT_BANNED'
            USING ERRCODE = '42501';

    END IF;


    IF v_banned_at IS NULL THEN

        RAISE EXCEPTION
            'BAN_TIMESTAMP_MISSING'
            USING ERRCODE = '22023';

    END IF;


    -- Normalize whitespace.

    NEW.message := regexp_replace(

        COALESCE(NEW.message, ''),

        '^[[:space:]]+|[[:space:]]+$',

        '',

        'g'

    );


    -- Validate appeal message.

    IF char_length(NEW.message) < 10

       OR char_length(NEW.message) > 2000

    THEN

        RAISE EXCEPTION
            'INVALID_APPEAL_MESSAGE_LENGTH'
            USING ERRCODE = '22023';

    END IF;


    -- All decision metadata is database-managed.

    NEW.status := 'pending';

    NEW.moderator_note := NULL;

    NEW.reviewed_by := NULL;

    NEW.reviewed_at := NULL;

    NEW.created_at := clock_timestamp();

    NEW.ban_started_at := v_banned_at;


    RETURN NEW;

END;

$function$;


-- ============================================================
-- 3. REGISTER VALIDATION TRIGGER
-- ============================================================

CREATE TRIGGER trg_guard_ban_appeal_insert

BEFORE INSERT

ON public.ban_appeals

FOR EACH ROW

EXECUTE FUNCTION public.guard_ban_appeal_insert();


REVOKE ALL ON FUNCTION
    public.guard_ban_appeal_insert()

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 4. RESTRICT DIRECT APPEAL MODIFICATION
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER

ON TABLE public.ban_appeals

FROM PUBLIC, anon, authenticated;


REVOKE INSERT (

    id,
    user_id,
    message,
    status,
    moderator_note,
    reviewed_by,
    created_at,
    reviewed_at,
    ban_started_at

)

ON TABLE public.ban_appeals

FROM PUBLIC, anon, authenticated;


REVOKE UPDATE (

    id,
    user_id,
    message,
    status,
    moderator_note,
    reviewed_by,
    created_at,
    reviewed_at,
    ban_started_at

)

ON TABLE public.ban_appeals

FROM PUBLIC, anon, authenticated;


-- Only these two fields may be supplied by the client.

GRANT INSERT (

    user_id,
    message

)

ON TABLE public.ban_appeals

TO authenticated;


-- ============================================================
-- 5. HARDEN ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.ban_appeals

ENABLE ROW LEVEL SECURITY;


ALTER POLICY "Banned users can submit own ban appeal"

ON public.ban_appeals

TO authenticated

WITH CHECK (

    auth.uid() IS NOT NULL

    AND user_id = auth.uid()

    AND public.is_current_user_banned()

    AND status = 'pending'

    AND moderator_note IS NULL

    AND reviewed_by IS NULL

    AND reviewed_at IS NULL

    AND ban_started_at IS NOT NULL

);


-- Staff must resolve appeals through an authorized RPC.

DROP POLICY IF EXISTS

    "Staff can review ban appeals"

ON public.ban_appeals;


-- Keep the existing SELECT policy:
-- "Users and staff can view ban appeals"
--
-- Keep the existing partial unique index:
-- idx_ban_appeals_one_pending_per_user


-- ============================================================
-- 6. HARDEN ADMINISTRATIVE APPEAL RESOLUTION RPC
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_resolve_ban_appeal(

    p_appeal_id uuid,

    p_decision text,

    p_note text

)

RETURNS jsonb

LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''

AS $function$

DECLARE

    v_actor_id uuid := auth.uid();

    v_target_id uuid;

    v_appeal public.ban_appeals%ROWTYPE;

    v_target_role text;

    v_target_status text;

    v_target_banned_at timestamptz;

    v_current_ban boolean;

    v_reviewed_at timestamptz;

    v_clean_note text := regexp_replace(

        COALESCE(p_note, ''),

        '^[[:space:]]+|[[:space:]]+$',

        '',

        'g'

    );

BEGIN

    -- Authentication and staff authorization.

    IF v_actor_id IS NULL

       OR NOT public.is_staff()

    THEN

        RAISE EXCEPTION
            'STAFF_ROLE_REQUIRED'
            USING ERRCODE = '42501';

    END IF;


    -- Validate appeal identifier.

    IF p_appeal_id IS NULL THEN

        RAISE EXCEPTION
            'INVALID_APPEAL_ID'
            USING ERRCODE = '22023';

    END IF;


    -- Validate decision explicitly, including NULL.

    IF p_decision IS NULL

       OR p_decision NOT IN (
           'approved',
           'rejected'
       )

    THEN

        RAISE EXCEPTION
            'INVALID_APPEAL_DECISION'
            USING ERRCODE = '22023';

    END IF;


    -- Validate moderator note.

    IF char_length(v_clean_note) < 3

       OR char_length(v_clean_note) > 1000

    THEN

        RAISE EXCEPTION
            'INVALID_MODERATOR_NOTE_LENGTH'
            USING ERRCODE = '22023';

    END IF;


    -- Identify the appeal owner.

    SELECT a.user_id

    INTO v_target_id

    FROM public.ban_appeals a

    WHERE a.id = p_appeal_id;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'APPEAL_NOT_FOUND'
            USING ERRCODE = 'P0002';

    END IF;


    -- Staff may not resolve their own appeals.

    IF v_target_id = v_actor_id THEN

        RAISE EXCEPTION
            'SELF_APPEAL_RESOLUTION_FORBIDDEN'
            USING ERRCODE = '42501';

    END IF;


    -- Lock profile FIRST.
    --
    -- Maintain the same lock order used during submission.

    SELECT

        p.role,

        p.moderation_status,

        p.banned_at

    INTO

        v_target_role,

        v_target_status,

        v_target_banned_at

    FROM public.profiles p

    WHERE p.id = v_target_id

    FOR UPDATE;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'APPEAL_USER_NOT_FOUND'
            USING ERRCODE = 'P0002';

    END IF;


    -- Lock appeal SECOND.

    SELECT a.*

    INTO v_appeal

    FROM public.ban_appeals a

    WHERE a.id = p_appeal_id

      AND a.user_id = v_target_id

    FOR UPDATE;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'APPEAL_NOT_FOUND'
            USING ERRCODE = 'P0002';

    END IF;


    -- Recheck actor authorization after waiting for locks.

    IF NOT public.is_staff() THEN

        RAISE EXCEPTION
            'STAFF_ROLE_REQUIRED'
            USING ERRCODE = '42501';

    END IF;


    -- Moderators may process ordinary user appeals.
    -- Appeals belonging to staff require an administrator.

    IF v_target_role IN ('admin', 'moderator')

       AND NOT public.is_admin()

    THEN

        RAISE EXCEPTION
            'ADMIN_ROLE_REQUIRED_FOR_STAFF_APPEAL'
            USING ERRCODE = '42501';

    END IF;


    -- Each appeal can only be resolved once.

    IF v_appeal.status IS DISTINCT FROM 'pending' THEN

        RAISE EXCEPTION
            'APPEAL_ALREADY_RESOLVED'
            USING ERRCODE = '22023';

    END IF;


    -- Verify the appeal belongs to the current ban period.

    v_current_ban :=

        v_target_status IS NOT DISTINCT FROM 'removed'

        AND v_target_banned_at IS NOT NULL

        AND v_appeal.ban_started_at IS NOT NULL

        AND v_appeal.ban_started_at =
            v_target_banned_at;


    -- Stale or legacy appeals cannot unban a user.
    --
    -- Staff may reject a stale appeal to clear the
    -- pending slot without modifying the account.

    IF p_decision = 'approved'

       AND v_current_ban IS DISTINCT FROM true

    THEN

        RAISE EXCEPTION
            'APPEAL_BAN_PERIOD_MISMATCH'
            USING ERRCODE = '22023';

    END IF;


    v_reviewed_at := clock_timestamp();


    -- Persist the moderator's decision.

    UPDATE public.ban_appeals

    SET

        status = p_decision,

        moderator_note = v_clean_note,

        reviewed_by = v_actor_id,

        reviewed_at = v_reviewed_at

    WHERE id = v_appeal.id

      AND status = 'pending';


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'APPEAL_ALREADY_RESOLVED'
            USING ERRCODE = '22023';

    END IF;


    -- Only an approved appeal for the current ban
    -- period may reactivate the account.

    IF p_decision = 'approved' THEN

        UPDATE public.profiles

        SET

            moderation_status = 'active',

            ban_reason = NULL,

            banned_at = NULL

        WHERE id = v_target_id

          AND moderation_status = 'removed'

          AND banned_at = v_appeal.ban_started_at;


        IF NOT FOUND THEN

            RAISE EXCEPTION
                'APPEAL_BAN_PERIOD_MISMATCH'
                USING ERRCODE = '22023';

        END IF;

    END IF;


    -- Record the decision in the same transaction.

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

        v_actor_id,

        v_target_id,

        v_target_id,

        CASE

            WHEN p_decision = 'approved'

            THEN 'unban_user_appeal_approved'

            ELSE 'reject_ban_appeal'

        END,

        'profile',

        v_target_id,

        v_clean_note,

        jsonb_build_object(

            'appeal_id',
            v_appeal.id,

            'decision',
            p_decision,

            'ban_started_at',
            v_appeal.ban_started_at,

            'current_ban_match',
            v_current_ban,

            'reviewed_at',
            v_reviewed_at,

            'source',
            'secure_appeal_rpc'

        )

    );


    -- Preserve the existing response contract.

    RETURN jsonb_build_object(

        'ok', true

    );

END;

$function$;


-- ============================================================
-- 7. RESTRICT RPC EXECUTION
-- ============================================================

REVOKE ALL ON FUNCTION

    public.admin_resolve_ban_appeal(uuid, text, text)

FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION

    public.admin_resolve_ban_appeal(uuid, text, text)

TO authenticated;


-- All authenticated callers must still pass
-- the internal staff authorization checks.


-- ============================================================
-- 8. VERIFY SECURITY PRIVILEGES
-- ============================================================

DO $checks$

DECLARE

    v_column record;

    v_role text;

    v_privilege text;

    v_expected_insert boolean;

    v_column_checks integer := 0;

BEGIN

    FOR v_column IN

        SELECT column_name

        FROM information_schema.columns

        WHERE table_schema = 'public'

          AND table_name = 'ban_appeals'

    LOOP

        v_expected_insert :=

            v_column.column_name IN (

                'user_id',

                'message'

            );


        IF has_column_privilege(

            'authenticated',

            'public.ban_appeals',

            v_column.column_name,

            'INSERT'

        )

        IS DISTINCT FROM v_expected_insert

        THEN

            RAISE EXCEPTION

                'Unexpected INSERT privilege: %',

                v_column.column_name;

        END IF;


        IF has_column_privilege(

            'authenticated',

            'public.ban_appeals',

            v_column.column_name,

            'UPDATE'

        )

        THEN

            RAISE EXCEPTION

                'Unexpected UPDATE privilege: %',

                v_column.column_name;

        END IF;


        IF has_column_privilege(

            'anon',

            'public.ban_appeals',

            v_column.column_name,

            'INSERT'

        )

        OR has_column_privilege(

            'anon',

            'public.ban_appeals',

            v_column.column_name,

            'UPDATE'

        )

        THEN

            RAISE EXCEPTION

                'Unexpected anonymous privilege: %',

                v_column.column_name;

        END IF;


        v_column_checks := v_column_checks + 4;

    END LOOP;


    -- Verify table-wide write restrictions.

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

                'public.ban_appeals',

                v_privilege

            )

            THEN

                RAISE EXCEPTION

                    'Unexpected table privilege: % %',

                    v_role,

                    v_privilege;

            END IF;

        END LOOP;

    END LOOP;


    -- Verify internal trigger execution restrictions.

    FOREACH v_role IN ARRAY ARRAY[

        'anon',

        'authenticated',

        'service_role'

    ]

    LOOP

        IF has_function_privilege(

            v_role,

            'public.guard_ban_appeal_insert()',

            'EXECUTE'

        )

        THEN

            RAISE EXCEPTION

                'Unexpected trigger EXECUTE privilege: %',

                v_role;

        END IF;

    END LOOP;


    -- Verify the public administrative RPC permissions.

    IF NOT has_function_privilege(

        'authenticated',

        'public.admin_resolve_ban_appeal(uuid,text,text)',

        'EXECUTE'

    )

    THEN

        RAISE EXCEPTION

            'Authenticated RPC execution missing';

    END IF;


    IF has_function_privilege(

        'anon',

        'public.admin_resolve_ban_appeal(uuid,text,text)',

        'EXECUTE'

    )

    OR has_function_privilege(

        'service_role',

        'public.admin_resolve_ban_appeal(uuid,text,text)',

        'EXECUTE'

    )

    THEN

        RAISE EXCEPTION

            'Unexpected administrative RPC privilege';

    END IF;


    -- Verify original duplicate protection remains valid.

    IF NOT EXISTS (

        SELECT 1

        FROM pg_index

        WHERE indexrelid = to_regclass(

            'public.idx_ban_appeals_one_pending_per_user'

        )

          AND indrelid = 'public.ban_appeals'::regclass

          AND indisunique

          AND indisvalid

          AND indisready

          AND indislive

    )

    THEN

        RAISE EXCEPTION

            'Original pending appeal unique index missing or invalid';

    END IF;


    RAISE NOTICE

        'Ban appeal column privilege checks passed: %',

        v_column_checks;


    RAISE NOTICE

        'Ban appeal table privilege checks passed';


    RAISE NOTICE

        'Ban appeal function privilege checks passed';


    RAISE NOTICE

        'Original unique index preserved';


    RAISE NOTICE

        'BAN APPEAL SECURITY HARDENING PASSED';

END;

$checks$;


COMMIT;
