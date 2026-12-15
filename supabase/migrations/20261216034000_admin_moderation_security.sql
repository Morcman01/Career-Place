
-- ============================================================
-- CAREERPLACE - ADMINISTRATIVE MODERATION SECURITY
-- Migration: 20261216034000_admin_moderation_security
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. SECURE ADMINISTRATIVE MODERATION RPC
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_apply_moderation(
    p_action text,
    p_target_type text,
    p_target_id uuid,
    p_reason text,
    p_report_id uuid DEFAULT NULL,
    p_risk_event_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE
    v_actor_id uuid := auth.uid();
    v_actor_role text;
    v_actor_status text;

    v_owner_id uuid;
    v_owner_role text;
    v_owner_status text;

    v_source_owner uuid;
    v_content_status text;
    v_reporter_id uuid;

    v_report public.reports%ROWTYPE;
    v_risk public.risk_events%ROWTYPE;

    v_rows bigint := 0;
    v_changes bigint := 0;

    v_clean_reason text := regexp_replace(
        COALESCE(p_reason, ''),
        '^[[:space:]]+|[[:space:]]+$',
        '',
        'g'
    );

BEGIN

    -- AUTHENTICATION

    IF v_actor_id IS NULL
       OR public.is_staff() IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'STAFF_ROLE_REQUIRED'
            USING ERRCODE = '42501';
    END IF;


    -- PARAMETER VALIDATION

    IF p_action IS NULL
       OR p_action NOT IN (
           'dismiss_report',
           'resolve_risk_event',
           'approve_content',
           'shadowban',
           'remove_listing',
           'remove_review',
           'ban_user'
       )
    THEN
        RAISE EXCEPTION 'INVALID_MODERATION_ACTION'
            USING ERRCODE = '22023';
    END IF;

    IF p_target_type IS NULL
       OR p_target_type NOT IN (
           'job', 'profile', 'review'
       )
       OR p_target_id IS NULL
    THEN
        RAISE EXCEPTION 'INVALID_MODERATION_TARGET'
            USING ERRCODE = '22023';
    END IF;

    IF char_length(v_clean_reason) NOT BETWEEN 3 AND 500 THEN
        RAISE EXCEPTION 'INVALID_MODERATION_REASON'
            USING ERRCODE = '22023';
    END IF;

    IF p_action = 'remove_listing'
       AND p_target_type <> 'job'
    THEN
        RAISE EXCEPTION 'ACTION_TARGET_MISMATCH'
            USING ERRCODE = '22023';
    END IF;

    IF p_action = 'remove_review'
       AND p_target_type <> 'review'
    THEN
        RAISE EXCEPTION 'ACTION_TARGET_MISMATCH'
            USING ERRCODE = '22023';
    END IF;


    -- One moderation request may reference one source.

    IF p_report_id IS NOT NULL
       AND p_risk_event_id IS NOT NULL
    THEN
        RAISE EXCEPTION 'MULTIPLE_MODERATION_SOURCES'
            USING ERRCODE = '22023';
    END IF;

    IF p_action = 'dismiss_report'
       AND p_report_id IS NULL
    THEN
        RAISE EXCEPTION 'REPORT_ID_REQUIRED'
            USING ERRCODE = '22023';
    END IF;

    IF p_action = 'resolve_risk_event'
       AND p_risk_event_id IS NULL
    THEN
        RAISE EXCEPTION 'RISK_EVENT_ID_REQUIRED'
            USING ERRCODE = '22023';
    END IF;


    -- SERIALIZE ADMINISTRATIVE MUTATIONS

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'careerplace:administrative_mutation', 0
        )
    );


    -- Lock and recheck actor authorization.

    SELECT role, moderation_status
    INTO v_actor_role, v_actor_status
    FROM public.profiles
    WHERE id = v_actor_id
    FOR NO KEY UPDATE;

    IF NOT FOUND
       OR v_actor_role IS NULL
       OR v_actor_role NOT IN ('admin', 'moderator')
       OR v_actor_status IS NULL
       OR v_actor_status = 'removed'
    THEN
        RAISE EXCEPTION 'STAFF_ROLE_REQUIRED'
            USING ERRCODE = '42501';
    END IF;


    -- VALIDATE REPORT REFERENCE

    IF p_report_id IS NOT NULL THEN

        SELECT *
        INTO v_report
        FROM public.reports
        WHERE id = p_report_id
        FOR NO KEY UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'REPORT_NOT_FOUND'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_report.status IS DISTINCT FROM 'pending' THEN
            RAISE EXCEPTION 'REPORT_ALREADY_PROCESSED'
                USING ERRCODE = '22023';
        END IF;


        -- Ban User from a report may target
        -- the reported user's profile directly.

        IF v_report.target_type IS DISTINCT FROM p_target_type
           OR v_report.target_id IS DISTINCT FROM p_target_id
        THEN

            IF NOT (
                p_action = 'ban_user'
                AND p_target_type = 'profile'
                AND v_report.reported_user_id IS NOT NULL
                AND v_report.reported_user_id = p_target_id
            )
            THEN
                RAISE EXCEPTION 'REPORT_TARGET_MISMATCH'
                    USING ERRCODE = '22023';
            END IF;

        END IF;

        v_reporter_id := v_report.reporter_id;

    END IF;


    -- VALIDATE RISK EVENT REFERENCE

    IF p_risk_event_id IS NOT NULL THEN

        SELECT *
        INTO v_risk
        FROM public.risk_events
        WHERE id = p_risk_event_id
        FOR NO KEY UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'RISK_EVENT_NOT_FOUND'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_risk.is_resolved IS DISTINCT FROM false THEN
            RAISE EXCEPTION 'RISK_EVENT_ALREADY_RESOLVED'
                USING ERRCODE = '22023';
        END IF;

        IF v_risk.target_type IS DISTINCT FROM p_target_type
           OR v_risk.target_id IS DISTINCT FROM p_target_id
        THEN
            RAISE EXCEPTION 'RISK_EVENT_TARGET_MISMATCH'
                USING ERRCODE = '22023';
        END IF;


        -- A review bomb target is the review recipient.
        -- Do not punish or alter the recipient based
        -- solely on this velocity alert.

        IF v_risk.event_type = 'review_bomb'
           AND p_action <> 'resolve_risk_event'
        THEN
            RAISE EXCEPTION 'REVIEW_BOMB_RESOLVE_ONLY'
                USING ERRCODE = '22023';
        END IF;

    END IF;


    -- ========================================================
    -- 2. CASE-ONLY ACTIONS
    --
    -- Allow closing reports and risk events even if
    -- their original content has already been deleted.
    -- ========================================================

    IF p_action = 'dismiss_report' THEN

        v_owner_id := v_report.reported_user_id;

        UPDATE public.reports
        SET status = 'dismissed'
        WHERE id = p_report_id
          AND status = 'pending';

        GET DIAGNOSTICS v_changes = ROW_COUNT;


    ELSIF p_action = 'resolve_risk_event' THEN

        CASE p_target_type
            WHEN 'profile' THEN
                SELECT id INTO v_owner_id
                FROM public.profiles
                WHERE id = p_target_id;

            WHEN 'job' THEN
                SELECT employer_id INTO v_owner_id
                FROM public.job_listings
                WHERE id = p_target_id;

            WHEN 'review' THEN
                SELECT reviewer_id INTO v_owner_id
                FROM public.user_reviews
                WHERE id = p_target_id;
        END CASE;

        UPDATE public.risk_events
        SET is_resolved = true
        WHERE id = p_risk_event_id
          AND is_resolved = false;

        GET DIAGNOSTICS v_changes = ROW_COUNT;


    ELSE

        -- ====================================================
        -- 3. RESOLVE AND LOCK CONTENT TARGET
        -- ====================================================

        CASE p_target_type

            WHEN 'profile' THEN

                SELECT id, moderation_status
                INTO v_owner_id, v_content_status
                FROM public.profiles
                WHERE id = p_target_id
                FOR NO KEY UPDATE;

            WHEN 'job' THEN

                SELECT employer_id, moderation_status
                INTO v_owner_id, v_content_status
                FROM public.job_listings
                WHERE id = p_target_id
                FOR NO KEY UPDATE;

            WHEN 'review' THEN

                SELECT reviewer_id, moderation_status
                INTO v_owner_id, v_content_status
                FROM public.user_reviews
                WHERE id = p_target_id
                FOR NO KEY UPDATE;

        END CASE;

        IF v_owner_id IS NULL THEN
            RAISE EXCEPTION 'MODERATION_TARGET_NOT_FOUND'
                USING ERRCODE = 'P0002';
        END IF;


        -- Validate original content ownership when
        -- a report-based ban targets a profile.

        IF p_report_id IS NOT NULL THEN

            v_source_owner := NULL;

            IF v_report.target_type = p_target_type
               AND v_report.target_id = p_target_id
            THEN

                v_source_owner := v_owner_id;

            ELSE

                CASE v_report.target_type

                    WHEN 'profile' THEN
                        SELECT id INTO v_source_owner
                        FROM public.profiles
                        WHERE id = v_report.target_id
                        FOR NO KEY UPDATE;

                    WHEN 'job' THEN
                        SELECT employer_id INTO v_source_owner
                        FROM public.job_listings
                        WHERE id = v_report.target_id
                        FOR NO KEY UPDATE;

                    WHEN 'review' THEN
                        SELECT reviewer_id INTO v_source_owner
                        FROM public.user_reviews
                        WHERE id = v_report.target_id
                        FOR NO KEY UPDATE;

                END CASE;

            END IF;

            IF v_source_owner IS DISTINCT FROM v_owner_id
               OR (
                   v_report.reported_user_id IS NOT NULL
                   AND v_report.reported_user_id
                       IS DISTINCT FROM v_owner_id
               )
            THEN
                RAISE EXCEPTION 'REPORT_OWNER_MISMATCH'
                    USING ERRCODE = '22023';
            END IF;

        END IF;


        -- ====================================================
        -- 4. STAFF HIERARCHY
        -- ====================================================

        SELECT role, moderation_status
        INTO v_owner_role, v_owner_status
        FROM public.profiles
        WHERE id = v_owner_id
        FOR NO KEY UPDATE;

        IF NOT FOUND OR v_owner_role IS NULL THEN
            RAISE EXCEPTION 'TARGET_USER_NOT_FOUND'
                USING ERRCODE = 'P0002';
        END IF;


        -- Prevent self-moderation of account status.

        IF v_owner_id = v_actor_id
           AND (
               p_target_type = 'profile'
               OR p_action = 'ban_user'
           )
        THEN
            RAISE EXCEPTION 'SELF_MODERATION_FORBIDDEN'
                USING ERRCODE = '42501';
        END IF;


        -- Moderators cannot moderate staff accounts
        -- or content belonging to staff.

        IF v_actor_role = 'moderator'
           AND v_owner_role IN ('admin', 'moderator')
        THEN
            RAISE EXCEPTION 'ADMIN_REQUIRED_FOR_STAFF_TARGET'
                USING ERRCODE = '42501';
        END IF;


        -- Administrators must be demoted before
        -- their accounts can be banned or shadowbanned.

        IF v_owner_role = 'admin'
           AND (
               p_action = 'ban_user'
               OR (
                   p_action = 'shadowban'
                   AND p_target_type = 'profile'
               )
           )
        THEN
            RAISE EXCEPTION 'ADMIN_ACCOUNT_PROTECTED'
                USING ERRCODE = '42501';
        END IF;


        -- ====================================================
        -- 5. APPLY VALIDATED MODERATION ACTION
        -- ====================================================

        IF p_action = 'approve_content' THEN

            CASE p_target_type

                WHEN 'job' THEN

                    UPDATE public.job_listings
                    SET moderation_status = 'active'
                    WHERE id = p_target_id
                      AND moderation_status <> 'active';

                WHEN 'review' THEN

                    UPDATE public.user_reviews
                    SET moderation_status = 'active'
                    WHERE id = p_target_id
                      AND moderation_status <> 'active';

                WHEN 'profile' THEN

                    UPDATE public.profiles
                    SET moderation_status = 'active',
                        ban_reason = NULL,
                        banned_at = NULL
                    WHERE id = p_target_id
                      AND (
                          moderation_status <> 'active'
                          OR ban_reason IS NOT NULL
                          OR banned_at IS NOT NULL
                      );

            END CASE;

            GET DIAGNOSTICS v_changes = ROW_COUNT;


        ELSIF p_action = 'shadowban' THEN

            -- Do not convert a stronger removal or ban
            -- into a weaker shadowban.

            IF v_content_status = 'removed' THEN
                RAISE EXCEPTION 'REMOVED_TARGET_CANNOT_SHADOWBAN'
                    USING ERRCODE = '22023';
            END IF;

            CASE p_target_type

                WHEN 'job' THEN

                    UPDATE public.job_listings
                    SET moderation_status = 'shadowbanned'
                    WHERE id = p_target_id
                      AND moderation_status <> 'shadowbanned';

                WHEN 'review' THEN

                    UPDATE public.user_reviews
                    SET moderation_status = 'shadowbanned'
                    WHERE id = p_target_id
                      AND moderation_status <> 'shadowbanned';

                WHEN 'profile' THEN

                    UPDATE public.profiles
                    SET moderation_status = 'shadowbanned'
                    WHERE id = p_target_id
                      AND moderation_status <> 'shadowbanned';

            END CASE;

            GET DIAGNOSTICS v_changes = ROW_COUNT;


        ELSIF p_action = 'remove_listing' THEN

            UPDATE public.job_listings
            SET moderation_status = 'removed',
                status = 'closed'
            WHERE id = p_target_id
              AND (
                  moderation_status <> 'removed'
                  OR status <> 'closed'
              );

            GET DIAGNOSTICS v_changes = ROW_COUNT;


        ELSIF p_action = 'remove_review' THEN

            UPDATE public.user_reviews
            SET moderation_status = 'removed'
            WHERE id = p_target_id
              AND moderation_status <> 'removed';

            GET DIAGNOSTICS v_changes = ROW_COUNT;


        ELSIF p_action = 'ban_user' THEN

            -- Preserve an existing ban period.

            IF v_owner_status = 'removed' THEN
                RAISE EXCEPTION 'ACCOUNT_ALREADY_BANNED'
                    USING ERRCODE = '22023';
            END IF;

            UPDATE public.profiles
            SET moderation_status = 'removed',
                ban_reason = v_clean_reason,
                banned_at = clock_timestamp()
            WHERE id = v_owner_id;

            GET DIAGNOSTICS v_changes = ROW_COUNT;


            -- Hide and close listings belonging
            -- to the newly banned account.

            UPDATE public.job_listings
            SET moderation_status = 'removed',
                status = 'closed'
            WHERE employer_id = v_owner_id
              AND (
                  moderation_status <> 'removed'
                  OR status <> 'closed'
              );

            GET DIAGNOSTICS v_rows = ROW_COUNT;
            v_changes := v_changes + v_rows;

        END IF;


        -- ====================================================
        -- 6. RESOLVE RELATED REPORTS AND RISK EVENTS
        -- ====================================================

        UPDATE public.reports r
        SET status = CASE
            WHEN p_action = 'approve_content'
            THEN 'dismissed'
            ELSE 'resolved'
        END
        WHERE r.status = 'pending'
          AND (
              (
                  p_report_id IS NOT NULL
                  AND r.id = p_report_id
              )
              OR (
                  p_action IN (
                      'shadowban',
                      'remove_listing',
                      'remove_review'
                  )
                  AND r.target_type = p_target_type
                  AND r.target_id = p_target_id
              )
              OR (
                  p_action = 'ban_user'
                  AND r.reported_user_id = v_owner_id
              )
          );

        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_changes := v_changes + v_rows;


        UPDATE public.risk_events e
        SET is_resolved = true
        WHERE e.is_resolved = false
          AND (
              (
                  p_risk_event_id IS NOT NULL
                  AND e.id = p_risk_event_id
              )
              OR (
                  p_action IN (
                      'shadowban',
                      'remove_listing',
                      'remove_review'
                  )
                  AND e.target_type = p_target_type
                  AND e.target_id = p_target_id
              )
              OR (
                  p_action = 'ban_user'
                  AND e.target_type = 'profile'
                  AND e.target_id = v_owner_id
              )
          );

        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_changes := v_changes + v_rows;

    END IF;


    -- ========================================================
    -- 7. VERIFY REAL CHANGES AND RECORD AUDIT
    -- ========================================================

    IF v_changes = 0 THEN
        RAISE EXCEPTION 'NO_MODERATION_CHANGE'
            USING ERRCODE = '22023';
    END IF;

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
        v_reporter_id,
        v_owner_id,
        p_action,
        p_target_type,
        p_target_id,
        v_clean_reason,
        jsonb_build_object(
            'report_id', p_report_id,
            'risk_event_id', p_risk_event_id,
            'affected_rows', v_changes,
            'source', 'secure_moderation_rpc'
        )
    );

    RETURN jsonb_build_object('ok', true);

END;
$function$;


-- ============================================================
-- 8. INTEGRATE BAN APPEAL WITH SHARED ADMIN LOCK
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
    v_actor_role text;
    v_actor_status text;

    v_target_id uuid;
    v_target_role text;
    v_target_status text;
    v_target_banned_at timestamptz;

    v_appeal public.ban_appeals%ROWTYPE;
    v_current_ban boolean;
    v_reviewed_at timestamptz;

    v_clean_note text := regexp_replace(
        COALESCE(p_note, ''),
        '^[[:space:]]+|[[:space:]]+$',
        '',
        'g'
    );

BEGIN

    IF v_actor_id IS NULL
       OR public.is_staff() IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'STAFF_ROLE_REQUIRED'
            USING ERRCODE = '42501';
    END IF;

    IF p_appeal_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_APPEAL_ID'
            USING ERRCODE = '22023';
    END IF;

    IF p_decision IS NULL
       OR p_decision NOT IN ('approved', 'rejected')
    THEN
        RAISE EXCEPTION 'INVALID_APPEAL_DECISION'
            USING ERRCODE = '22023';
    END IF;

    IF char_length(v_clean_note) NOT BETWEEN 3 AND 1000 THEN
        RAISE EXCEPTION 'INVALID_MODERATOR_NOTE_LENGTH'
            USING ERRCODE = '22023';
    END IF;


    -- Shared lock with role management and moderation.

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'careerplace:administrative_mutation', 0
        )
    );


    -- Recheck and lock actor authorization.

    SELECT role, moderation_status
    INTO v_actor_role, v_actor_status
    FROM public.profiles
    WHERE id = v_actor_id
    FOR NO KEY UPDATE;

    IF NOT FOUND
       OR v_actor_role IS NULL
       OR v_actor_role NOT IN ('admin', 'moderator')
       OR v_actor_status IS NULL
       OR v_actor_status = 'removed'
    THEN
        RAISE EXCEPTION 'STAFF_ROLE_REQUIRED'
            USING ERRCODE = '42501';
    END IF;


    -- Identify appeal owner.

    SELECT user_id
    INTO v_target_id
    FROM public.ban_appeals
    WHERE id = p_appeal_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPEAL_NOT_FOUND'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_target_id = v_actor_id THEN
        RAISE EXCEPTION 'SELF_APPEAL_RESOLUTION_FORBIDDEN'
            USING ERRCODE = '42501';
    END IF;


    -- Lock target profile before the appeal row.

    SELECT role, moderation_status, banned_at
    INTO
        v_target_role,
        v_target_status,
        v_target_banned_at
    FROM public.profiles
    WHERE id = v_target_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPEAL_USER_NOT_FOUND'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT *
    INTO v_appeal
    FROM public.ban_appeals
    WHERE id = p_appeal_id
      AND user_id = v_target_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPEAL_NOT_FOUND'
            USING ERRCODE = 'P0002';
    END IF;


    -- Preserve staff hierarchy.

    IF v_target_role IN ('admin', 'moderator')
       AND v_actor_role <> 'admin'
    THEN
        RAISE EXCEPTION 'ADMIN_ROLE_REQUIRED_FOR_STAFF_APPEAL'
            USING ERRCODE = '42501';
    END IF;

    IF v_appeal.status IS DISTINCT FROM 'pending' THEN
        RAISE EXCEPTION 'APPEAL_ALREADY_RESOLVED'
            USING ERRCODE = '22023';
    END IF;


    -- Preserve ban-period protection.

    v_current_ban :=
        v_target_status IS NOT DISTINCT FROM 'removed'
        AND v_target_banned_at IS NOT NULL
        AND v_appeal.ban_started_at IS NOT NULL
        AND v_appeal.ban_started_at = v_target_banned_at;

    IF p_decision = 'approved'
       AND v_current_ban IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'APPEAL_BAN_PERIOD_MISMATCH'
            USING ERRCODE = '22023';
    END IF;

    v_reviewed_at := clock_timestamp();

    UPDATE public.ban_appeals
    SET status = p_decision,
        moderator_note = v_clean_note,
        reviewed_by = v_actor_id,
        reviewed_at = v_reviewed_at
    WHERE id = v_appeal.id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPEAL_ALREADY_RESOLVED'
            USING ERRCODE = '22023';
    END IF;

    IF p_decision = 'approved' THEN

        UPDATE public.profiles
        SET moderation_status = 'active',
            ban_reason = NULL,
            banned_at = NULL
        WHERE id = v_target_id
          AND moderation_status = 'removed'
          AND banned_at = v_appeal.ban_started_at;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'APPEAL_BAN_PERIOD_MISMATCH'
                USING ERRCODE = '22023';
        END IF;

    END IF;


    -- Preserve existing audit contract.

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
            'appeal_id', v_appeal.id,
            'decision', p_decision,
            'ban_started_at', v_appeal.ban_started_at,
            'current_ban_match', v_current_ban,
            'reviewed_at', v_reviewed_at,
            'source', 'secure_appeal_rpc'
        )
    );

    RETURN jsonb_build_object('ok', true);

END;
$function$;


-- ============================================================
-- 9. RESTRICT RPC EXECUTION
-- ============================================================

REVOKE ALL ON FUNCTION
    public.admin_apply_moderation(
        text, text, uuid, text, uuid, uuid
    )
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.admin_apply_moderation(
        text, text, uuid, text, uuid, uuid
    )
TO authenticated;

REVOKE ALL ON FUNCTION
    public.admin_resolve_ban_appeal(uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.admin_resolve_ban_appeal(uuid, text, text)
TO authenticated;


-- ============================================================
-- 10. VERIFY SECURITY AND SHARED LOCK CONFIGURATION
-- ============================================================

DO $checks$
DECLARE
    v_signature text;
    v_oid oid;
    v_count integer := 0;
BEGIN

    FOREACH v_signature IN ARRAY ARRAY[
        'public.admin_apply_moderation(text,text,uuid,text,uuid,uuid)',
        'public.admin_resolve_ban_appeal(uuid,text,text)',
        'public.admin_update_user_role(text,uuid,text,text)'
    ]
    LOOP

        v_oid := to_regprocedure(v_signature);

        IF v_oid IS NULL THEN
            RAISE EXCEPTION 'Missing RPC: %', v_signature;
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM pg_proc p
            WHERE p.oid = v_oid
              AND p.prosecdef
              AND p.provolatile = 'v'
              AND p.proconfig @>
                  ARRAY['search_path=""']::text[]
              AND p.prosrc LIKE
                  '%careerplace:administrative_mutation%'
              AND p.prosrc LIKE
                  '%pg_advisory_xact_lock%'
        )
        THEN
            RAISE EXCEPTION
                'Invalid RPC configuration: %', v_signature;
        END IF;

        IF NOT has_function_privilege(
            'authenticated', v_oid, 'EXECUTE'
        )
        OR has_function_privilege(
            'anon', v_oid, 'EXECUTE'
        )
        OR has_function_privilege(
            'service_role', v_oid, 'EXECUTE'
        )
        THEN
            RAISE EXCEPTION
                'Invalid RPC privileges: %', v_signature;
        END IF;

        v_count := v_count + 1;

    END LOOP;

    RAISE NOTICE
        'Administrative RPC security checks passed: %',
        v_count;

    RAISE NOTICE
        'Shared administrative lock configuration verified';

    RAISE NOTICE
        'ADMINISTRATIVE MODERATION SECURITY HARDENING PASSED';

END;
$checks$;

COMMIT;
