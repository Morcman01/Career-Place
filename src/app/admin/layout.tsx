import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdminOrModerator } from "@/app/lib/auth/require-admin";
import {
    getUserProfileLocation,
    resolveAvatarUrl,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import BrandLogo from "@/app/components/BrandLogo";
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
        <div className="page-shell">
            <header className="site-header">
                <div className="container nav-wrap">
                    <div className="flex items-center gap-3">
                        <BrandLogo />
                        <span className="rounded-full border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-2.5 py-0.5 text-xs font-bold uppercase text-[#C81E1E]">
                            {guard.role}
                        </span>
                    </div>

                    <div className="header-actions">
                        <Link href="/" className="back-link">
                            ← Kembali ke App
                        </Link>
                        <UserProfileMenu
                            username={username}
                            avatarUrl={avatarUrl}
                            isStaff
                        />
                    </div>
                </div>
            </header>

            <div className="container flex flex-col gap-6 py-7 lg:flex-row lg:items-start">
                <aside className="w-full shrink-0 lg:sticky lg:top-24 lg:w-60">
                    <nav
                        aria-label="Navigasi panel admin"
                        className="rounded-2xl border border-[#E7E2DE] bg-white p-2.5 shadow-[0_2px_10px_rgba(24,24,27,0.03)]"
                    >
                        <p className="px-3 pb-2 pt-1.5 text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
                            Moderasi &amp; Keamanan
                        </p>
                        <ul className="space-y-1">
                            {navItems.map((item) => (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-[#52525B] transition hover:bg-[#FDF2F2] hover:text-[#C81E1E]"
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
