"use client";

import { useState, type MouseEvent } from "react";
import ReportModal from "@/app/components/ReportModal";
import type { ReportTargetType } from "@/app/lib/moderation/constants";

type ReportButtonProps = {
    targetType: ReportTargetType;
    targetId: string;
    targetLabel?: string;
    compact?: boolean;
    label?: string;
};

export default function ReportButton({
    targetType,
    targetId,
    targetLabel,
    compact = false,
    label,
}: ReportButtonProps) {
    const [open, setOpen] = useState(false);

    function handleClick(ev: MouseEvent<HTMLButtonElement>) {
        ev.preventDefault();
        ev.stopPropagation();
        setOpen(true);
    }

    const defaultLabel =
        targetType === "job"
            ? "Laporkan Lowongan"
            : targetType === "profile"
              ? "Laporkan Pengguna"
              : "Laporkan Ulasan";

    return (
        <>
            <button
                type="button"
                onClick={handleClick}
                title={label ?? defaultLabel}
                aria-label={label ?? defaultLabel}
                className={
                    compact
                        ? "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#71717A] transition hover:bg-[#FDF2F2] hover:text-[#C81E1E]"
                        : "inline-flex items-center gap-1.5 rounded-lg border border-[rgba(200,30,30,0.28)] bg-white px-3 py-1.5 text-xs font-medium text-[#C81E1E] transition hover:bg-[#FDF2F2]"
                }
            >
                <svg
                    className="h-3.5 w-3.5 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9"
                    />
                </svg>
                {!compact && <span>{label ?? defaultLabel}</span>}
            </button>

            <ReportModal
                open={open}
                targetType={targetType}
                targetId={targetId}
                targetLabel={targetLabel}
                onClose={() => setOpen(false)}
            />
        </>
    );
}
