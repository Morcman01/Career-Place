import { redirect } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getCurrentUserModerationState } from "@/app/lib/auth/require-admin";
import {
    getUserProfileLocation,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import BannedAppealView from "@/app/components/BannedAppealView";
import type { BanAppealItem } from "@/app/actions/appeals";

export default async function BannedPage() {
    const supabase = await createClient();
    const { user } = await getAuthenticatedUser(supabase);

    if (!user) {
        redirect("/login");
    }

    const [modState, profileLoc, appealsRes] = await Promise.all([
        getCurrentUserModerationState(supabase, user.id),
        getUserProfileLocation(supabase, user.id),
        supabase
            .from("ban_appeals")
            .select("id, message, status, moderator_note, created_at, reviewed_at")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(20),
    ]);

    if (modState.moderationStatus !== "removed") {
        redirect("/");
    }

    const initialAppeals: BanAppealItem[] =
        !appealsRes.error && Array.isArray(appealsRes.data)
            ? appealsRes.data.map((a) => ({
                  id: a.id,
                  message: a.message,
                  status: a.status as BanAppealItem["status"],
                  moderatorNote: a.moderator_note ?? null,
                  createdAt: a.created_at,
                  reviewedAt: a.reviewed_at ?? null,
              }))
            : [];

    const username = resolveUsername(
        user,
        profileLoc?.username,
        profileLoc?.full_name
    );

    return (
        <BannedAppealView
            username={username}
            banReason={modState.banReason}
            bannedAt={modState.bannedAt}
            initialAppeals={initialAppeals}
        />
    );
}
