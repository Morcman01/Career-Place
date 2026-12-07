import { requireAdminOnly } from "@/app/lib/auth/require-admin";
import AdminTeamManager, {
    type TeamMemberItem,
} from "@/app/components/admin/AdminTeamManager";

export default async function AdminTeamPage() {
    const guard = await requireAdminOnly({
        redirectOnFail: true,
        redirectPath: "/admin",
    });

    const { data, error } = await guard.supabase.rpc("admin_list_team_members");

    const members: TeamMemberItem[] =
        !error && Array.isArray(data)
            ? (
                  data as {
                      id: string;
                      email: string;
                      username: string | null;
                      full_name: string | null;
                      avatar_url: string | null;
                      role: "admin" | "moderator";
                      created_at: string;
                  }[]
              ).map((row) => ({
                  id: row.id,
                  email: row.email,
                  username: row.username ?? null,
                  fullName: row.full_name ?? null,
                  avatarUrl: row.avatar_url ?? null,
                  role: row.role,
                  createdAt: row.created_at,
              }))
            : [];

    return (
        <AdminTeamManager
            members={members}
            currentAdminId={guard.user.id}
        />
    );
}
