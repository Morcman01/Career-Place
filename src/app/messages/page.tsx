import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import {
    getUserProfileLocation,
    resolveAvatarUrl,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import { getCurrentUserModerationState } from "@/app/lib/auth/require-admin";
import BrandLogo from "@/app/components/BrandLogo";
import UserProfileMenu from "@/app/components/UserProfileMenu";
import ChatRoomClient from "@/app/components/ChatRoomClient";

export default async function MessagesPage(props: {
    searchParams: Promise<{ c?: string }>;
}) {
    const searchParams = await props.searchParams;
    const supabase = await createClient();
    const { user } = await getAuthenticatedUser(supabase);

    if (!user) {
        redirect("/login");
    }

    const [profile, modState] = await Promise.all([
        getUserProfileLocation(supabase, user.id),
        getCurrentUserModerationState(supabase, user.id),
    ]);

    const username = resolveUsername(
        user,
        profile?.username,
        profile?.full_name
    );
    const avatarUrl = resolveAvatarUrl(user, profile?.avatar_url);
    const isStaff = modState.role === "admin" || modState.role === "moderator";
    const initialConversationId =
        typeof searchParams.c === "string" ? searchParams.c : "";

    return (
        <div className="page-shell">
            <header className="site-header">
                <div className="container nav-wrap">
                    <BrandLogo />

                    <div className="header-actions">
                        <Link href="/" className="back-link">
                            ← Kembali ke Loker
                        </Link>
                        <UserProfileMenu
                            username={username}
                            avatarUrl={avatarUrl}
                            isStaff={isStaff}
                        />
                    </div>
                </div>
            </header>

            <main className="container section-stage">
                <ChatRoomClient initialConversationId={initialConversationId} />
            </main>
        </div>
    );
}
