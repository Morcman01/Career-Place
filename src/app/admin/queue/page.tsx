import { requireAdminOrModerator } from "@/app/lib/auth/require-admin";
import AdminTriageQueue, {
    type TriageBanAppealItem,
    type TriageReportItem,
    type TriageRiskEventItem,
} from "@/app/components/admin/AdminTriageQueue";
import type { ReportTargetType } from "@/app/lib/moderation/constants";

type ProfileRow = {
    id: string;
    username: string | null;
    full_name: string | null;
    ban_reason?: string | null;
};

function formatUserLabel(p: ProfileRow | undefined, fallbackId: string): string {
    if (!p) return fallbackId.slice(0, 8);
    if (p.username && p.full_name) return `@${p.username} (${p.full_name})`;
    if (p.username) return `@${p.username}`;
    if (p.full_name) return p.full_name;
    return fallbackId.slice(0, 8);
}

export default async function AdminQueuePage() {
    const guard = await requireAdminOrModerator({ redirectOnFail: true });
    const { supabase } = guard;

    const [reportsRes, riskRes, appealsRes] = await Promise.all([
        supabase
            .from("reports")
            .select(
                "id, reporter_id, reported_user_id, target_type, target_id, reason, details, status, created_at"
            )
            .order("created_at", { ascending: false })
            .limit(100),
        supabase
            .from("risk_events")
            .select(
                "id, event_type, severity, target_type, target_id, metadata, is_resolved, created_at"
            )
            .order("created_at", { ascending: false })
            .limit(100),
        supabase
            .from("ban_appeals")
            .select("id, user_id, message, status, moderator_note, created_at")
            .order("created_at", { ascending: false })
            .limit(100),
    ]);

    const rawReports = reportsRes.error ? [] : reportsRes.data ?? [];
    const rawRisk = riskRes.error ? [] : riskRes.data ?? [];
    const rawAppeals = appealsRes.error ? [] : appealsRes.data ?? [];

    // Batch-collect user IDs and job IDs for readable labels
    const userIds = new Set<string>();
    const jobIds = new Set<string>();

    for (const r of rawReports) {
        if (r.reporter_id) userIds.add(r.reporter_id);
        if (r.reported_user_id) userIds.add(r.reported_user_id);
        if (r.target_type === "profile") userIds.add(r.target_id);
        if (r.target_type === "job") jobIds.add(r.target_id);
    }
    for (const ev of rawRisk) {
        if (ev.target_type === "profile") userIds.add(ev.target_id);
        if (ev.target_type === "job") jobIds.add(ev.target_id);
    }
    for (const a of rawAppeals) {
        userIds.add(a.user_id);
    }

    const [profilesRes, jobsRes] = await Promise.all([
        userIds.size > 0
            ? supabase
                  .from("public_profiles")
                  .select("id, username, full_name")
                  .in("id", [...userIds])
            : Promise.resolve({ data: [], error: null }),
        jobIds.size > 0
            ? supabase
                  .from("job_listings")
                  .select("id, title")
                  .in("id", [...jobIds])
            : Promise.resolve({ data: [], error: null }),
    ]);

    const profileMap = new Map<string, ProfileRow>(
        ((profilesRes.data ?? []) as ProfileRow[]).map((p) => [p.id, p])
    );
    const jobTitleMap = new Map<string, string>(
        ((jobsRes.data ?? []) as { id: string; title: string }[]).map((j) => [
            j.id,
            j.title,
        ])
    );

    const resolveTargetLabel = (type: string, id: string): string => {
        if (type === "job") return jobTitleMap.get(id) ?? `Job #${id.slice(0, 8)}`;
        if (type === "profile") return formatUserLabel(profileMap.get(id), id);
        return `Review #${id.slice(0, 8)}`;
    };

    const reports: TriageReportItem[] = rawReports.map((r) => ({
        id: r.id,
        reporterId: r.reporter_id,
        reporterLabel: formatUserLabel(
            profileMap.get(r.reporter_id),
            r.reporter_id
        ),
        reportedUserId: r.reported_user_id ?? null,
        reportedUserLabel: r.reported_user_id
            ? formatUserLabel(
                  profileMap.get(r.reported_user_id),
                  r.reported_user_id
              )
            : null,
        targetType: r.target_type as ReportTargetType,
        targetId: r.target_id,
        targetLabel: resolveTargetLabel(r.target_type, r.target_id),
        reason: r.reason,
        details: r.details ?? null,
        status: r.status as TriageReportItem["status"],
        createdAt: r.created_at,
    }));

    const riskEvents: TriageRiskEventItem[] = rawRisk.map((ev) => ({
        id: ev.id,
        eventType: ev.event_type,
        severity: ev.severity as TriageRiskEventItem["severity"],
        targetType: ev.target_type as ReportTargetType,
        targetId: ev.target_id,
        targetLabel: resolveTargetLabel(ev.target_type, ev.target_id),
        metadata:
            ev.metadata && typeof ev.metadata === "object"
                ? (ev.metadata as Record<string, unknown>)
                : {},
        isResolved: Boolean(ev.is_resolved),
        createdAt: ev.created_at,
    }));

    const appeals: TriageBanAppealItem[] = rawAppeals.map((a) => ({
        id: a.id,
        userId: a.user_id,
        userLabel: formatUserLabel(profileMap.get(a.user_id), a.user_id),
        banReason: null,
        message: a.message,
        status: a.status as TriageBanAppealItem["status"],
        moderatorNote: a.moderator_note ?? null,
        createdAt: a.created_at,
    }));

    return (
        <AdminTriageQueue
            reports={reports}
            riskEvents={riskEvents}
            appeals={appeals}
        />
    );
}
