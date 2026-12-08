"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";

type UserProfileMenuProps = {
    username: string;
    avatarUrl?: string | null;
    isStaff?: boolean;
};

export default function UserProfileMenu({
    username,
    avatarUrl,
    isStaff = false,
}: UserProfileMenuProps) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        function handleClickOutside(event: MouseEvent) {
            if (
                containerRef.current &&
                !containerRef.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [open]);

    async function handleLogout() {
        if (loggingOut) return;
        setLoggingOut(true);
        try {
            await fetch("/api/auth/logout", { method: "POST" });
        } finally {
            setOpen(false);
            router.replace("/login");
            router.refresh();
        }
    }

    const displayLabel = username.trim() || "Profil";

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label="Menu profil pengguna"
                className="flex items-center gap-2 rounded-full border border-[#E7E2DE] bg-white py-1 pl-1 pr-2.5 text-sm font-semibold text-[#18181B] transition hover:border-[rgba(200,30,30,0.28)] hover:bg-[#FDF2F2]"
            >
                <UserAvatar
                    name={displayLabel}
                    avatarUrl={avatarUrl}
                    size="sm"
                />
                <span className="hidden max-w-[120px] truncate sm:inline">
                    {displayLabel}
                </span>
                <svg
                    className={`h-4 w-4 text-[#71717A] transition-transform ${
                        open ? "rotate-180" : ""
                    }`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M19 9l-7 7-7-7"
                    />
                </svg>
            </button>

            {open && (
                <div
                    role="menu"
                    className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-[#E7E2DE] bg-white py-1.5 shadow-[0_14px_34px_-12px_rgba(24,24,27,0.18)]"
                >
                    <Link
                        href="/profile"
                        role="menuitem"
                        onClick={() => setOpen(false)}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-[#18181B] transition hover:bg-[#FAF9F7] hover:text-[#C81E1E]"
                    >
                        <svg
                            className="h-4 w-4 text-[#71717A]"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={1.9}
                            aria-hidden="true"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                            />
                        </svg>
                        <span>Profil Pengguna</span>
                    </Link>

                    <Link
                        href="/messages"
                        role="menuitem"
                        onClick={() => setOpen(false)}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-[#18181B] transition hover:bg-[#FAF9F7] hover:text-[#C81E1E]"
                    >
                        <svg
                            className="h-4 w-4 text-[#71717A]"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={1.9}
                            aria-hidden="true"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M8 10h8M8 14h5m-9 6l1.5-4.5A8 8 0 1112 20a7.9 7.9 0 01-3.5-.8L4 20z"
                            />
                        </svg>
                        <span>Pesan</span>
                    </Link>

                    {isStaff && (
                        <Link
                            href="/admin"
                            role="menuitem"
                            onClick={() => setOpen(false)}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-[#C81E1E] transition hover:bg-[#FDF2F2]"
                        >
                            <svg
                                className="h-4 w-4 text-[#C81E1E]"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={1.9}
                                aria-hidden="true"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                                />
                            </svg>
                            <span>Panel Admin</span>
                        </Link>
                    )}

                    <div className="my-1 border-t border-[#E7E2DE]" />

                    <button
                        type="button"
                        role="menuitem"
                        onClick={handleLogout}
                        disabled={loggingOut}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-[#C81E1E] transition hover:bg-[#FDF2F2] disabled:opacity-60"
                    >
                        <svg
                            className="h-4 w-4 text-[#C81E1E]"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={1.9}
                            aria-hidden="true"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                            />
                        </svg>
                        <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
                    </button>
                </div>
            )}
        </div>
    );
}
