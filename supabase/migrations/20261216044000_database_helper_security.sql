BEGIN;

-- Harden SECURITY DEFINER search paths.

ALTER FUNCTION public.has_applied_to_job(uuid)
SET search_path = '';

ALTER FUNCTION public.is_current_user_profile_completed()
SET search_path = '';

ALTER FUNCTION public.is_job_employer(uuid)
SET search_path = '';

ALTER FUNCTION public.is_profile_completed()
SET search_path = '';

ALTER FUNCTION public.log_report_audit_and_check_threshold(uuid)
SET search_path = '';

ALTER FUNCTION public.prevent_self_role_or_moderation_escalation()
SET search_path = '';

-- Fail closed for authenticated identities with
-- missing or invalid profile states.
-- Preserve existing behavior for maintenance without JWT.

CREATE OR REPLACE FUNCTION public.is_current_user_banned()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT auth.uid() IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.profiles p
           WHERE p.id = auth.uid()
             AND p.role IN (
                 'user',
                 'admin',
                 'moderator'
             )
             AND p.moderation_status IN (
                 'active',
                 'pending_review',
                 'shadowbanned'
             )
       );
$function$;

REVOKE EXECUTE
ON FUNCTION public.is_current_user_banned()
FROM PUBLIC, anon, service_role;

GRANT EXECUTE
ON FUNCTION public.is_current_user_banned()
TO authenticated;

-- Normalize legacy function privileges across environments.

REVOKE EXECUTE
ON FUNCTION public.handle_new_user()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE EXECUTE
ON FUNCTION public.is_profile_completed()
FROM PUBLIC, anon, service_role;

GRANT EXECUTE
ON FUNCTION public.is_profile_completed()
TO authenticated;

-- Keep legacy report helper inaccessible.

REVOKE EXECUTE
ON FUNCTION public.log_report_audit_and_check_threshold(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE EXECUTE
ON FUNCTION public.prevent_self_role_or_moderation_escalation()
FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prosecdef = true
          AND NOT COALESCE(
              'search_path=""' = ANY(p.proconfig),
              false
          )
    ) THEN
        RAISE EXCEPTION 'UNSAFE_SECURITY_DEFINER_SEARCH_PATH';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prosecdef = true
          AND has_function_privilege(
              'anon',
              p.oid,
              'EXECUTE'
          )
    ) THEN
        RAISE EXCEPTION 'ANONYMOUS_SECURITY_DEFINER_ACCESS';
    END IF;

    RAISE NOTICE
        'Database helper security configuration verified.';

END;
$$;

COMMIT;
