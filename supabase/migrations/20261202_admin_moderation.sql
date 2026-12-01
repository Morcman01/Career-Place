-- ============================================================================
-- CareerPlace: Centralized Moderation, /admin Dashboard, Reporting & Ban Appeals
-- Run once in Supabase Dashboard -> SQL Editor.
--
-- To bootstrap your first admin account (self-promotion is forbidden in-app):
--   update public.profiles set role = 'admin' where id = '<your-user-uuid>';
-- ============================================================================

-- 1. User roles, moderation status, and ban metadata on public.profiles
alter table public.profiles
    add column if not exists role text not null default 'user'
        check (role in ('user', 'moderator', 'admin')),
    add column if not exists moderation_status text not null default 'active'
        check (moderation_status in ('active', 'pending_review', 'shadowbanned', 'removed')),
    add column if not exists ban_reason text,
    add column if not exists banned_at timestamptz;

create index if not exists idx_profiles_role
    on public.profiles (role)
    where role in ('moderator', 'admin');

create index if not exists idx_profiles_moderation_status
    on public.profiles (moderation_status);

-- Grant read-only SELECT on moderation columns; explicitly prevent client UPDATE
grant select (role, moderation_status, ban_reason, banned_at) on public.profiles to authenticated;
revoke update (role, moderation_status, ban_reason, banned_at) on public.profiles from authenticated, anon;

-- 2. Moderation status on job_listings and user_reviews (+ ip_hash on user_reviews)
alter table public.job_listings
    add column if not exists moderation_status text not null default 'active'
        check (moderation_status in ('active', 'pending_review', 'shadowbanned', 'removed'));

create index if not exists idx_job_listings_moderation_status
    on public.job_listings (moderation_status, status, created_at desc);

alter table public.user_reviews
    add column if not exists moderation_status text not null default 'active'
        check (moderation_status in ('active', 'pending_review', 'shadowbanned', 'removed')),
    add column if not exists ip_hash text;

create index if not exists idx_user_reviews_moderation_status
    on public.user_reviews (reviewee_id, moderation_status, created_at desc);

create index if not exists idx_user_reviews_ip_hash_created
    on public.user_reviews (ip_hash, created_at desc)
    where ip_hash is not null;

-- 3. SECURITY DEFINER RBAC & ban helper functions (non-recursive)
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role in ('admin', 'moderator')
          and p.moderation_status <> 'removed'
    );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role = 'admin'
          and p.moderation_status <> 'removed'
    );
$$;

create or replace function public.is_current_user_banned()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.moderation_status = 'removed'
    );
$$;

revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.is_current_user_banned() from public;
grant execute on function public.is_current_user_banned() to authenticated;

-- Prevent non-admin users from altering role and non-staff from altering moderation_status
create or replace function public.prevent_self_role_or_moderation_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    -- Allow direct SQL Editor / postgres / service_role operations (where auth.uid() is null)
    if auth.uid() is null then
        return new;
    end if;

    if new.role is distinct from old.role then
        if not public.is_admin() then
            raise exception 'Only admins can modify user roles'
                using errcode = '42501';
        end if;
    end if;

    if (
        new.moderation_status is distinct from old.moderation_status
        or new.ban_reason is distinct from old.ban_reason
        or new.banned_at is distinct from old.banned_at
    ) then
        if not public.is_staff() then
            raise exception 'Only staff can modify moderation status'
                using errcode = '42501';
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists trg_prevent_self_role_or_moderation_escalation on public.profiles;
create trigger trg_prevent_self_role_or_moderation_escalation
before update on public.profiles
for each row
execute function public.prevent_self_role_or_moderation_escalation();

-- 4. Update public_profiles view to hide shadowbanned/removed users from other users
create or replace view public.public_profiles as
select
    p.id,
    p.username,
    p.full_name,
    p.avatar_url,
    p.city
from public.profiles p
where
    p.moderation_status = 'active'
    or p.id = auth.uid()
    or public.is_staff();

grant select on public.public_profiles to authenticated, service_role;

-- 5. Update visibility & ban-enforcement RLS policies on job_listings, applications, user_reviews
drop policy if exists "job_listings_select" on public.job_listings;
create policy "job_listings_select"
on public.job_listings for select
to authenticated
using (
    not public.is_current_user_banned()
    and (
        public.is_staff()
        or (employer_id = auth.uid() and moderation_status <> 'removed')
        or (status = 'open' and moderation_status = 'active')
        or (public.has_applied_to_job(id) and moderation_status <> 'removed')
    )
);

drop policy if exists "job_listings_insert" on public.job_listings;
create policy "job_listings_insert"
on public.job_listings for insert
to authenticated
with check (
    not public.is_current_user_banned()
    and employer_id = auth.uid()
    and public.is_current_user_profile_completed()
    and moderation_status in ('active', 'pending_review')
);

drop policy if exists "job_listings_update" on public.job_listings;
create policy "job_listings_update"
on public.job_listings for update
to authenticated
using (
    not public.is_current_user_banned()
    and (employer_id = auth.uid() or public.is_staff())
)
with check (
    not public.is_current_user_banned()
    and (employer_id = auth.uid() or public.is_staff())
);

drop policy if exists "applications_select" on public.applications;
create policy "applications_select"
on public.applications for select
to authenticated
using (
    not public.is_current_user_banned()
    and (
        public.is_staff()
        or applicant_id = auth.uid()
        or public.is_job_employer(job_id)
    )
);

drop policy if exists "applications_insert" on public.applications;
create policy "applications_insert"
on public.applications for insert
to authenticated
with check (
    not public.is_current_user_banned()
    and applicant_id = auth.uid()
    and public.can_apply_to_job(job_id)
);

-- Update can_apply_to_job so users cannot apply to pending_review/shadowbanned/removed jobs
create or replace function public.can_apply_to_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.job_listings j
        where j.id = p_job_id
          and j.status = 'open'
          and j.moderation_status = 'active'
          and j.employer_id <> auth.uid()
    );
$$;

drop policy if exists "Authenticated users can read reviews" on public.user_reviews;
create policy "Authenticated users can read reviews"
on public.user_reviews for select
to authenticated
using (
    not public.is_current_user_banned()
    and (
        public.is_staff()
        or reviewer_id = auth.uid()
        or moderation_status = 'active'
    )
);

drop policy if exists "Interacted users can insert review" on public.user_reviews;
create policy "Interacted users can insert review"
on public.user_reviews for insert
to authenticated
with check (
    not public.is_current_user_banned()
    and reviewer_id = auth.uid()
    and reviewer_id <> reviewee_id
    and moderation_status = 'active'
    and exists (
        select 1
        from public.applications a
        join public.job_listings j on j.id = a.job_id
        where a.id = application_id
          and a.job_id = job_id
          and a.status = 'accepted'
          and (
              (reviewee_role = 'worker' and j.employer_id = auth.uid() and a.applicant_id = reviewee_id)
              or
              (reviewee_role = 'employer' and a.applicant_id = auth.uid() and j.employer_id = reviewee_id)
          )
    )
);

-- 6. reports table
create table if not exists public.reports (
    id uuid primary key default gen_random_uuid(),
    reporter_id uuid not null references public.profiles(id) on delete cascade,
    reported_user_id uuid references public.profiles(id) on delete set null,
    target_type text not null check (target_type in ('job', 'profile', 'review')),
    target_id uuid not null,
    reason text not null check (
        reason in (
            'fraud_or_scam',
            'dangerous_or_illegal',
            'upfront_fee_or_ktp_request',
            'fake_profile_or_spam',
            'other'
        )
    ),
    details text check (details is null or char_length(details) <= 1000),
    status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
    created_at timestamptz not null default now()
);

-- Strict once-ever report limit per profile per reporter
create unique index if not exists idx_reports_unique_profile_once
    on public.reports (reporter_id, target_id)
    where target_type = 'profile';

-- Prevent duplicate pending reports on the same job/review by the same reporter
create unique index if not exists idx_reports_unique_pending_non_profile
    on public.reports (reporter_id, target_type, target_id)
    where target_type <> 'profile' and status = 'pending';

create index if not exists idx_reports_status_created
    on public.reports (status, created_at desc);

create index if not exists idx_reports_target
    on public.reports (target_type, target_id, status);

alter table public.reports enable row level security;

grant select, insert, update on public.reports to authenticated;
grant select on public.reports to service_role;

drop policy if exists "Users can insert own reports" on public.reports;
create policy "Users can insert own reports"
on public.reports for insert
to authenticated
with check (
    not public.is_current_user_banned()
    and reporter_id = auth.uid()
    and status = 'pending'
    and (reported_user_id is null or reported_user_id <> auth.uid())
);

drop policy if exists "Staff can view reports" on public.reports;
create policy "Staff can view reports"
on public.reports for select
to authenticated
using (public.is_staff());

drop policy if exists "Staff can update reports" on public.reports;
create policy "Staff can update reports"
on public.reports for update
to authenticated
using (public.is_staff())
with check (public.is_staff());

-- 7. risk_events table
create table if not exists public.risk_events (
    id uuid primary key default gen_random_uuid(),
    event_type text not null,
    severity text not null check (severity in ('low', 'medium', 'high')),
    target_type text not null check (target_type in ('job', 'profile', 'review')),
    target_id uuid not null,
    metadata jsonb not null default '{}'::jsonb,
    ip_hash text,
    is_resolved boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists idx_risk_events_unresolved_created
    on public.risk_events (is_resolved, severity, created_at desc);

create index if not exists idx_risk_events_target
    on public.risk_events (target_type, target_id, is_resolved);

alter table public.risk_events enable row level security;

grant select, update on public.risk_events to authenticated;
grant select on public.risk_events to service_role;

drop policy if exists "Staff can view risk events" on public.risk_events;
create policy "Staff can view risk events"
on public.risk_events for select
to authenticated
using (public.is_staff());

drop policy if exists "Staff can resolve risk events" on public.risk_events;
create policy "Staff can resolve risk events"
on public.risk_events for update
to authenticated
using (public.is_staff())
with check (public.is_staff());

-- 8. audit_logs table (strictly append-only / immutable)
create table if not exists public.audit_logs (
    id uuid primary key default gen_random_uuid(),
    actor_id uuid not null references public.profiles(id) on delete cascade,
    reporter_id uuid references public.profiles(id) on delete set null,
    reported_user_id uuid references public.profiles(id) on delete set null,
    action text not null,
    target_type text not null,
    target_id uuid not null,
    reason text not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created
    on public.audit_logs (created_at desc);

create index if not exists idx_audit_logs_actor
    on public.audit_logs (actor_id, created_at desc);

create index if not exists idx_audit_logs_target
    on public.audit_logs (target_type, target_id);

alter table public.audit_logs enable row level security;

-- Strictly SELECT + INSERT only; revoke UPDATE/DELETE so rows are immutable
revoke update, delete on public.audit_logs from public, anon, authenticated;
grant select, insert on public.audit_logs to authenticated;
grant select on public.audit_logs to service_role;

drop policy if exists "Staff can read audit logs" on public.audit_logs;
create policy "Staff can read audit logs"
on public.audit_logs for select
to authenticated
using (public.is_staff());

drop policy if exists "Staff can insert audit logs" on public.audit_logs;
create policy "Staff can insert audit logs"
on public.audit_logs for insert
to authenticated
with check (
    public.is_staff()
    and actor_id = auth.uid()
);

-- 9. ban_appeals table (for banned users to appeal via Customer Service UI)
create table if not exists public.ban_appeals (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    message text not null check (char_length(message) between 10 and 2000),
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    moderator_note text check (moderator_note is null or char_length(moderator_note) <= 1000),
    reviewed_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    reviewed_at timestamptz
);

create unique index if not exists idx_ban_appeals_one_pending_per_user
    on public.ban_appeals (user_id)
    where status = 'pending';

create index if not exists idx_ban_appeals_status_created
    on public.ban_appeals (status, created_at desc);

alter table public.ban_appeals enable row level security;

grant select, insert, update on public.ban_appeals to authenticated;
grant select on public.ban_appeals to service_role;

drop policy if exists "Users and staff can view ban appeals" on public.ban_appeals;
create policy "Users and staff can view ban appeals"
on public.ban_appeals for select
to authenticated
using (
    user_id = auth.uid()
    or public.is_staff()
);

drop policy if exists "Banned users can submit own ban appeal" on public.ban_appeals;
create policy "Banned users can submit own ban appeal"
on public.ban_appeals for insert
to authenticated
with check (
    user_id = auth.uid()
    and public.is_current_user_banned()
    and status = 'pending'
);

drop policy if exists "Staff can review ban appeals" on public.ban_appeals;
create policy "Staff can review ban appeals"
on public.ban_appeals for update
to authenticated
using (public.is_staff())
with check (public.is_staff());

-- 10. Controlled SECURITY DEFINER RPCs for risk events, audit logging, moderation & team roles

-- Log automated risk events cleanly from authenticated handlers without granting raw table INSERT
create or replace function public.log_risk_event(
    p_event_type text,
    p_severity text,
    p_target_type text,
    p_target_id uuid,
    p_metadata jsonb default '{}'::jsonb,
    p_ip_hash text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;

    insert into public.risk_events (
        event_type,
        severity,
        target_type,
        target_id,
        metadata,
        ip_hash
    )
    values (
        p_event_type,
        p_severity,
        p_target_type,
        p_target_id,
        coalesce(p_metadata, '{}'::jsonb),
        p_ip_hash
    )
    returning id into v_id;

    return v_id;
end;
$$;

revoke all on function public.log_risk_event(text, text, text, uuid, jsonb, text) from public;
grant execute on function public.log_risk_event(text, text, text, uuid, jsonb, text) to authenticated;

-- Write report audit log (both reporter and reported user) + auto-alert at 3+ distinct pending reports
create or replace function public.log_report_audit_and_check_threshold(
    p_report_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_report public.reports%rowtype;
    v_pending_count int;
    v_already_alerted boolean;
    v_risk_id uuid := null;
begin
    if auth.uid() is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;

    select * into v_report
    from public.reports
    where id = p_report_id
      and reporter_id = auth.uid();

    if not found then
        raise exception 'Report not found' using errcode = 'P0002';
    end if;

    -- Log submission with BOTH reporter_id and reported_user_id in audit_logs
    insert into public.audit_logs (
        actor_id,
        reporter_id,
        reported_user_id,
        action,
        target_type,
        target_id,
        reason,
        metadata
    )
    values (
        v_report.reporter_id,
        v_report.reporter_id,
        v_report.reported_user_id,
        'report_submitted',
        v_report.target_type,
        v_report.target_id,
        coalesce(nullif(trim(v_report.details), ''), v_report.reason),
        jsonb_build_object(
            'report_id', v_report.id,
            'report_reason_category', v_report.reason
        )
    );

    -- Check if target accumulated 3+ distinct pending reports
    select count(distinct reporter_id) into v_pending_count
    from public.reports
    where target_type = v_report.target_type
      and target_id = v_report.target_id
      and status = 'pending';

    if v_pending_count >= 3 then
        select exists (
            select 1
            from public.risk_events
            where event_type = 'multiple_user_reports'
              and target_type = v_report.target_type
              and target_id = v_report.target_id
              and is_resolved = false
        ) into v_already_alerted;

        if not v_already_alerted then
            insert into public.risk_events (
                event_type,
                severity,
                target_type,
                target_id,
                metadata
            )
            values (
                'multiple_user_reports',
                'high',
                v_report.target_type,
                v_report.target_id,
                jsonb_build_object(
                    'pending_report_count', v_pending_count,
                    'reported_user_id', v_report.reported_user_id,
                    'latest_report_id', v_report.id
                )
            )
            returning id into v_risk_id;
        end if;
    end if;

    return jsonb_build_object(
        'pending_count', v_pending_count,
        'risk_event_id', v_risk_id
    );
end;
$$;

revoke all on function public.log_report_audit_and_check_threshold(uuid) from public;
grant execute on function public.log_report_audit_and_check_threshold(uuid) to authenticated;

-- Check 10-minute review velocity for a target user and IP hash without exposing raw IP hashes
create or replace function public.check_review_velocity(
    p_reviewee_id uuid,
    p_ip_hash text default null
)
returns table (recent_target_count bigint, recent_ip_count bigint)
language sql
stable
security definer
set search_path = public
as $$
    select
        (
            select count(*)::bigint
            from public.user_reviews r
            where r.reviewee_id = p_reviewee_id
              and r.created_at >= now() - interval '10 minutes'
        ) as recent_target_count,
        (
            select case
                when p_ip_hash is null or p_ip_hash = '' then 0::bigint
                else count(*)::bigint
            end
            from public.user_reviews r
            where r.ip_hash = p_ip_hash
              and r.created_at >= now() - interval '10 minutes'
        ) as recent_ip_count;
$$;

revoke all on function public.check_review_velocity(uuid, text) from public;
grant execute on function public.check_review_velocity(uuid, text) to authenticated;

-- Atomic staff moderation action + audit log (records actor, reporter, and reported user)
create or replace function public.admin_apply_moderation(
    p_action text,
    p_target_type text,
    p_target_id uuid,
    p_reason text,
    p_report_id uuid default null,
    p_risk_event_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor_id uuid := auth.uid();
    v_reporter_id uuid := null;
    v_reported_user_id uuid := null;
    v_clean_reason text := trim(coalesce(p_reason, ''));
begin
    if not public.is_staff() then
        raise exception 'Forbidden: staff role required' using errcode = '42501';
    end if;

    if char_length(v_clean_reason) < 3 or char_length(v_clean_reason) > 500 then
        raise exception 'Moderation reason must be between 3 and 500 characters' using errcode = '22023';
    end if;

    if p_report_id is not null then
        select reporter_id, reported_user_id
        into v_reporter_id, v_reported_user_id
        from public.reports
        where id = p_report_id;
    end if;

    if v_reported_user_id is null then
        if p_target_type = 'profile' then
            v_reported_user_id := p_target_id;
        elsif p_target_type = 'job' then
            select employer_id into v_reported_user_id
            from public.job_listings where id = p_target_id;
        elsif p_target_type = 'review' then
            select reviewer_id into v_reported_user_id
            from public.user_reviews where id = p_target_id;
        end if;
    end if;

    if p_action = 'dismiss_report' then
        if p_report_id is not null then
            update public.reports
            set status = 'dismissed'
            where id = p_report_id;
        end if;

    elsif p_action = 'resolve_risk_event' then
        if p_risk_event_id is not null then
            update public.risk_events
            set is_resolved = true
            where id = p_risk_event_id;
        end if;

    elsif p_action = 'approve_content' then
        if p_target_type = 'job' then
            update public.job_listings set moderation_status = 'active' where id = p_target_id;
        elsif p_target_type = 'profile' then
            update public.profiles
            set moderation_status = 'active', ban_reason = null, banned_at = null
            where id = p_target_id;
        elsif p_target_type = 'review' then
            update public.user_reviews set moderation_status = 'active' where id = p_target_id;
        end if;

        if p_report_id is not null then
            update public.reports set status = 'dismissed' where id = p_report_id;
        end if;
        if p_risk_event_id is not null then
            update public.risk_events set is_resolved = true where id = p_risk_event_id;
        end if;

    elsif p_action = 'shadowban' then
        if p_target_type = 'job' then
            update public.job_listings set moderation_status = 'shadowbanned' where id = p_target_id;
        elsif p_target_type = 'profile' then
            if p_target_id = v_actor_id then
                raise exception 'Cannot shadowban yourself' using errcode = '22023';
            end if;
            update public.profiles set moderation_status = 'shadowbanned' where id = p_target_id;
        elsif p_target_type = 'review' then
            update public.user_reviews set moderation_status = 'shadowbanned' where id = p_target_id;
        end if;

        update public.reports
        set status = 'resolved'
        where (p_report_id is not null and id = p_report_id)
           or (target_type = p_target_type and target_id = p_target_id and status = 'pending');

        update public.risk_events
        set is_resolved = true
        where (p_risk_event_id is not null and id = p_risk_event_id)
           or (target_type = p_target_type and target_id = p_target_id and is_resolved = false);

    elsif p_action = 'remove_listing' then
        update public.job_listings
        set moderation_status = 'removed', status = 'closed'
        where id = p_target_id;

        update public.reports
        set status = 'resolved'
        where (p_report_id is not null and id = p_report_id)
           or (target_type = 'job' and target_id = p_target_id and status = 'pending');

        update public.risk_events
        set is_resolved = true
        where (p_risk_event_id is not null and id = p_risk_event_id)
           or (target_type = 'job' and target_id = p_target_id and is_resolved = false);

    elsif p_action = 'remove_review' then
        update public.user_reviews
        set moderation_status = 'removed'
        where id = p_target_id;

        update public.reports
        set status = 'resolved'
        where (p_report_id is not null and id = p_report_id)
           or (target_type = 'review' and target_id = p_target_id and status = 'pending');

        update public.risk_events
        set is_resolved = true
        where (p_risk_event_id is not null and id = p_risk_event_id)
           or (target_type = 'review' and target_id = p_target_id and is_resolved = false);

    elsif p_action = 'ban_user' then
        if v_reported_user_id is null then
            raise exception 'Target user not found' using errcode = 'P0002';
        end if;
        if v_reported_user_id = v_actor_id then
            raise exception 'Cannot ban yourself' using errcode = '22023';
        end if;
        if exists (select 1 from public.profiles where id = v_reported_user_id and role = 'admin') then
            raise exception 'Cannot ban an admin account' using errcode = '42501';
        end if;

        update public.profiles
        set moderation_status = 'removed',
            ban_reason = v_clean_reason,
            banned_at = now()
        where id = v_reported_user_id;

        -- Hide all active/open listings owned by the banned user
        update public.job_listings
        set moderation_status = 'removed', status = 'closed'
        where employer_id = v_reported_user_id
          and moderation_status <> 'removed';

        update public.reports
        set status = 'resolved'
        where (p_report_id is not null and id = p_report_id)
           or (reported_user_id = v_reported_user_id and status = 'pending');

        update public.risk_events
        set is_resolved = true
        where (p_risk_event_id is not null and id = p_risk_event_id)
           or (target_type = 'profile' and target_id = v_reported_user_id and is_resolved = false);
    else
        raise exception 'Unsupported moderation action: %', p_action using errcode = '22023';
    end if;

    insert into public.audit_logs (
        actor_id,
        reporter_id,
        reported_user_id,
        action,
        target_type,
        target_id,
        reason,
        metadata
    )
    values (
        v_actor_id,
        v_reporter_id,
        v_reported_user_id,
        p_action,
        p_target_type,
        p_target_id,
        v_clean_reason,
        jsonb_build_object(
            'report_id', p_report_id,
            'risk_event_id', p_risk_event_id
        )
    );

    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_apply_moderation(text, text, uuid, text, uuid, uuid) from public;
grant execute on function public.admin_apply_moderation(text, text, uuid, text, uuid, uuid) to authenticated;

-- Resolve a ban appeal (approve -> unban user; reject -> save moderator note) + audit log
create or replace function public.admin_resolve_ban_appeal(
    p_appeal_id uuid,
    p_decision text,
    p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor_id uuid := auth.uid();
    v_appeal public.ban_appeals%rowtype;
    v_clean_note text := trim(coalesce(p_note, ''));
begin
    if not public.is_staff() then
        raise exception 'Forbidden: staff role required' using errcode = '42501';
    end if;

    if p_decision not in ('approved', 'rejected') then
        raise exception 'Decision must be approved or rejected' using errcode = '22023';
    end if;

    if char_length(v_clean_note) < 3 or char_length(v_clean_note) > 1000 then
        raise exception 'Moderator note must be between 3 and 1000 characters' using errcode = '22023';
    end if;

    select * into v_appeal
    from public.ban_appeals
    where id = p_appeal_id;

    if not found then
        raise exception 'Appeal not found' using errcode = 'P0002';
    end if;

    update public.ban_appeals
    set status = p_decision,
        moderator_note = v_clean_note,
        reviewed_by = v_actor_id,
        reviewed_at = now()
    where id = p_appeal_id;

    if p_decision = 'approved' then
        update public.profiles
        set moderation_status = 'active',
            ban_reason = null,
            banned_at = null
        where id = v_appeal.user_id;
    end if;

    insert into public.audit_logs (
        actor_id,
        reporter_id,
        reported_user_id,
        action,
        target_type,
        target_id,
        reason,
        metadata
    )
    values (
        v_actor_id,
        v_appeal.user_id,
        v_appeal.user_id,
        case when p_decision = 'approved' then 'unban_user_appeal_approved' else 'reject_ban_appeal' end,
        'profile',
        v_appeal.user_id,
        v_clean_note,
        jsonb_build_object('appeal_id', v_appeal.id)
    );

    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_resolve_ban_appeal(uuid, text, text) from public;
grant execute on function public.admin_resolve_ban_appeal(uuid, text, text) to authenticated;

-- Admin-only: list current admins & moderators with their auth email
create or replace function public.admin_list_team_members()
returns table (
    id uuid,
    email text,
    username text,
    full_name text,
    avatar_url text,
    role text,
    created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
    if not public.is_admin() then
        raise exception 'Forbidden: admin role required' using errcode = '42501';
    end if;

    return query
    select
        p.id,
        u.email::text,
        p.username,
        p.full_name,
        p.avatar_url,
        p.role,
        p.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role in ('admin', 'moderator')
    order by
        case when p.role = 'admin' then 0 else 1 end,
        p.created_at asc;
end;
$$;

revoke all on function public.admin_list_team_members() from public;
grant execute on function public.admin_list_team_members() to authenticated;

-- Admin-only: promote/demote a user by email or user_id + write immutable audit log
create or replace function public.admin_update_user_role(
    p_email text default null,
    p_user_id uuid default null,
    p_new_role text default 'moderator',
    p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    v_actor_id uuid := auth.uid();
    v_target_id uuid;
    v_target_email text;
    v_old_role text;
    v_admin_count int;
    v_clean_reason text := trim(coalesce(p_reason, ''));
begin
    if not public.is_admin() then
        raise exception 'Forbidden: admin role required' using errcode = '42501';
    end if;

    if p_new_role not in ('user', 'moderator', 'admin') then
        raise exception 'Invalid role' using errcode = '22023';
    end if;

    if char_length(v_clean_reason) < 3 or char_length(v_clean_reason) > 500 then
        raise exception 'Reason must be between 3 and 500 characters' using errcode = '22023';
    end if;

    if p_user_id is not null then
        select u.id, u.email::text into v_target_id, v_target_email
        from auth.users u where u.id = p_user_id;
    elsif p_email is not null and trim(p_email) <> '' then
        select u.id, u.email::text into v_target_id, v_target_email
        from auth.users u where lower(u.email) = lower(trim(p_email));
    end if;

    if v_target_id is null then
        raise exception 'User not found' using errcode = 'P0002';
    end if;

    select role into v_old_role from public.profiles where id = v_target_id;
    if v_old_role is null then
        raise exception 'Profile not found' using errcode = 'P0002';
    end if;

    if v_target_id = v_actor_id and p_new_role <> 'admin' then
        raise exception 'You cannot demote your own admin account' using errcode = '22023';
    end if;

    if v_old_role = 'admin' and p_new_role <> 'admin' then
        select count(*) into v_admin_count
        from public.profiles where role = 'admin';
        if v_admin_count <= 1 then
            raise exception 'Cannot demote the last remaining admin' using errcode = '22023';
        end if;
    end if;

    update public.profiles
    set role = p_new_role
    where id = v_target_id;

    insert into public.audit_logs (
        actor_id,
        reporter_id,
        reported_user_id,
        action,
        target_type,
        target_id,
        reason,
        metadata
    )
    values (
        v_actor_id,
        null,
        v_target_id,
        'update_user_role',
        'profile',
        v_target_id,
        v_clean_reason,
        jsonb_build_object(
            'old_role', v_old_role,
            'new_role', p_new_role,
            'email', v_target_email
        )
    );

    return jsonb_build_object(
        'ok', true,
        'user_id', v_target_id,
        'email', v_target_email,
        'role', p_new_role
    );
end;
$$;

revoke all on function public.admin_update_user_role(text, uuid, text, text) from public;
grant execute on function public.admin_update_user_role(text, uuid, text, text) to authenticated;
