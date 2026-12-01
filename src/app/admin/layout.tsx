import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdminOrModerator } from "@/app/lib/auth/require-admin";
import {
    getUserProfileLocation,
    resolveAvatarUrl,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import UserProfileMenu from "@/app/components/UserProfileMenu";

export default async function AdminLayout({
    children,
}: {
    children: ReactNode;
}) {
    const guard = await requireAdminOrModerator({ redirectOnFail: true });
    const profileLoc = await getUserProfileLocation(
        guard.supabase,
        guard.user.id
    );
    const username = resolveUsername(
        guard.user,
        profileLoc?.username,
        profileLoc?.full_name
    );
    const avatarUrl = resolveAvatarUrl(guard.user, profileLoc?.avatar_url);

    const navItems = [
        { href: "/admin", label: "Overview & Alerts" },
        { href: "/admin/queue", label: "Triage Queue" },
        { href: "/admin/logs", label: "Audit Logs" },
        ...(guard.role === "admin"
            ? [{ href: "/admin/team", label: "Team Roles" }]
            : []),
    ];

    return (
        <div className="min-h-screen bg-gray-50">
            <header className="border-b border-gray-200 bg-white">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
                    <div className="flex items-center gap-3">
                        <Link
                            href="/admin"
                            className="text-xl font-bold text-gray-900 hover:text-blue-600"
                        >
                            CareerPlace Admin
                        </Link>
                        <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                                guard.role === "admin"
                                    ? "bg-purple-100 text-purple-700"
                                    : "bg-blue-100 text-blue-700"
                            }`}
                        >
                            {guard.role}
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <Link
                            href="/"
                            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                        >
                            Kembali ke App
                        </Link>
                        <UserProfileMenu
                            username={username}
                            avatarUrl={avatarUrl}
                            isStaff
                        />
                    </div>
                </div>
            </header>

            <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 lg:flex-row lg:items-start">
                <aside className="w-full shrink-0 lg:sticky lg:top-6 lg:w-60">
                    <nav
                        aria-label="Navigasi panel admin"
                        className="rounded-xl border border-gray-200 bg-white p-2 shadow-sm"
                    >
                        <p className="px-3 pb-2 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                            Moderasi & Keamanan
                        </p>
                        <ul className="space-y-1">
                            {navItems.map((item) => (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        className="block rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-blue-50 hover:text-blue-700"
                                    >
                                        {item.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>
                </aside>

                <main className="min-w-0 flex-1">{children}</main>
            </div>
        </div>
    );
}
