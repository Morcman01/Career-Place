"use client";

import { useState } from "react";

type UserAvatarProps = {
    name: string;
    avatarUrl?: string | null;
    size?: "sm" | "lg";
};

function getInitials(name: string): string {
    const cleaned = name.trim();
    if (!cleaned) return "U";
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }
    return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function UserAvatar({
    name,
    avatarUrl,
    size = "sm",
}: UserAvatarProps) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;

    const sizeClasses =
        size === "lg" ? "h-20 w-20 text-2xl" : "h-9 w-9 text-xs";

    if (showImage && avatarUrl) {
        return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={avatarUrl}
                alt={`Foto profil ${name || "pengguna"}`}
                referrerPolicy="no-referrer"
                onError={() => setFailedUrl(avatarUrl)}
                className={`${sizeClasses} shrink-0 rounded-full border border-[#E7E2DE] object-cover`}
            />
        );
    }

    return (
        <span
            aria-hidden="true"
            className={`${sizeClasses} inline-flex shrink-0 items-center justify-center rounded-full border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] font-bold text-[#C81E1E] select-none`}
        >
            {getInitials(name)}
        </span>
    );
}
