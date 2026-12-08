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
        <div className="min-h-screen bg-gray-50">
            <header className="border-b border-gray-200 bg-white">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
                    <div className="flex items-center gap-3">
                        <Link
                            href="/"
                            className="text-xl font-bold text-gray-900 hover:text-blue-600"
                        >
                            CareerPlace
                        </Link>
                        <span className="text-gray-300">/</span>
                        <span className="text-sm font-medium text-gray-600">
                            Pesan
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <Link
                            href="/"
                            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                        >
                            Kembali ke Beranda
                        </Link>
                        <UserProfileMenu
                            username={username}
                            avatarUrl={avatarUrl}
                            isStaff={isStaff}
                        />
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-6xl px-4 py-6">
                <ChatRoomClient initialConversationId={initialConversationId} />
            </main>
        </div>
    );
}
