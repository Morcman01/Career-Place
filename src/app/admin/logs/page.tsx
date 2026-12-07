import { requireAdminOrModerator } from "@/app/lib/auth/require-admin";
import AdminAuditLogViewer, {
    type AuditLogEntry,
} from "@/app/components/admin/AdminAuditLogViewer";

type ProfileRow = {
    id: string;
    username: string | null;
    full_name: string | null;
};

function formatUserLabel(p: ProfileRow | undefined, fallbackId: string): string {
    if (!p) return fallbackId.slice(0, 8);
    if (p.username && p.full_name) return `@${p.username} (${p.full_name})`;
    if (p.username) return `@${p.username}`;
    if (p.full_name) return p.full_name;
    return fallbackId.slice(0, 8);
}

export default async function AdminLogsPage() {
    const guard = await requireAdminOrModerator({ redirectOnFail: true });
    const { supabase } = guard;

    const { data: rawLogs, error } = await supabase
        .from("audit_logs")
        .select(
            "id, actor_id, reporter_id, reported_user_id, action, target_type, target_id, reason, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(200);

    const rows = error ? [] : rawLogs ?? [];

    const userIds = new Set<string>();
    for (const row of rows) {
        if (row.actor_id) userIds.add(row.actor_id);
        if (row.reporter_id) userIds.add(row.reporter_id);
        if (row.reported_user_id) userIds.add(row.reported_user_id);
    }

    const profileMap = new Map<string, ProfileRow>();
    if (userIds.size > 0) {
        const { data: profiles } = await supabase
            .from("public_profiles")
            .select("id, username, full_name")
            .in("id", [...userIds]);
        for (const p of (profiles ?? []) as ProfileRow[]) {
            profileMap.set(p.id, p);
        }
    }

    const logs: AuditLogEntry[] = rows.map((row) => ({
        id: row.id,
        actorId: row.actor_id,
        actorLabel: formatUserLabel(profileMap.get(row.actor_id), row.actor_id),
        reporterId: row.reporter_id ?? null,
        reporterLabel: row.reporter_id
            ? formatUserLabel(profileMap.get(row.reporter_id), row.reporter_id)
            : null,
        reportedUserId: row.reported_user_id ?? null,
        reportedUserLabel: row.reported_user_id
            ? formatUserLabel(
                  profileMap.get(row.reported_user_id),
                  row.reported_user_id
              )
            : null,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        reason: row.reason,
        createdAt: row.created_at,
    }));

    return <AdminAuditLogViewer logs={logs} />;
}
