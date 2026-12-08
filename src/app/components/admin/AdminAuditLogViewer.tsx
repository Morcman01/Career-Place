"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { getModerationActionLabel } from "@/app/lib/moderation/constants";
import { formatShortDate } from "@/app/lib/format";

export type AuditLogEntry = {
    id: string;
    actorId: string;
    actorLabel: string;
    reporterId: string | null;
    reporterLabel: string | null;
    reportedUserId: string | null;
    reportedUserLabel: string | null;
    action: string;
    targetType: string;
    targetId: string;
    reason: string;
    createdAt: string;
};

export default function AdminAuditLogViewer({
    logs,
}: {
    logs: AuditLogEntry[];
}) {
    const [search, setSearch] = useState("");
    const [actionFilter, setActionFilter] = useState("all");

    const distinctActions = useMemo(
        () => [...new Set(logs.map((l) => l.action))].sort(),
        [logs]
    );

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return logs.filter((entry) => {
            if (actionFilter !== "all" && entry.action !== actionFilter) {
                return false;
            }
            if (!q) return true;
            return (
                entry.actorLabel.toLowerCase().includes(q) ||
                (entry.reporterLabel?.toLowerCase().includes(q) ?? false) ||
                (entry.reportedUserLabel?.toLowerCase().includes(q) ?? false) ||
                entry.action.toLowerCase().includes(q) ||
                getModerationActionLabel(entry.action)
                    .toLowerCase()
                    .includes(q) ||
                entry.reason.toLowerCase().includes(q) ||
                entry.targetId.toLowerCase().includes(q)
            );
        });
    }, [logs, search, actionFilter]);

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-[#18181B]">Audit Logs</h1>
                <p className="mt-0.5 text-sm text-[#52525B]">
                    Catatan permanen (read-only) seluruh laporan masuk, tindakan moderasi, dan perubahan role.
                </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E2DE] bg-white p-4 shadow-sm">
                <div className="flex flex-1 flex-wrap items-center gap-2.5">
                    <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari aktor, pelapor, terlapor, target ID, atau alasan..."
                        aria-label="Cari audit log"
                        className="w-full max-w-md rounded-lg border border-[#D6CFC9] px-3 py-1.5 text-sm text-[#18181B] focus:border-[#C81E1E] focus:outline-none"
                    />
                    <select
                        aria-label="Filter aksi"
                        value={actionFilter}
                        onChange={(e) => setActionFilter(e.target.value)}
                        className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B]"
                    >
                        <option value="all">Semua Aksi</option>
                        {distinctActions.map((act) => (
                            <option key={act} value={act}>
                                {getModerationActionLabel(act)}
                            </option>
                        ))}
                    </select>
                </div>
                <span className="text-xs text-[#71717A]">
                    {filtered.length} dari {logs.length} entri
                </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E7E2DE] bg-white shadow-sm">
                {filtered.length === 0 ? (
                    <p className="p-8 text-center text-sm text-[#71717A]">
                        Tidak ada catatan audit log yang sesuai.
                    </p>
                ) : (
                    <table className="min-w-full divide-y divide-[#E7E2DE] text-left text-xs">
                        <thead className="bg-[#FAF9F7] text-[11px] font-semibold uppercase tracking-wide text-[#71717A]">
                            <tr>
                                <th className="px-4 py-3">Waktu</th>
                                <th className="px-4 py-3">Aksi</th>
                                <th className="px-4 py-3">Aktor</th>
                                <th className="px-4 py-3">Pelapor</th>
                                <th className="px-4 py-3">Terlapor</th>
                                <th className="px-4 py-3">Target</th>
                                <th className="px-4 py-3">Alasan</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2DE]">
                            {filtered.map((log) => {
                                const targetHref =
                                    log.targetType === "job"
                                        ? `/jobs/${log.targetId}`
                                        : log.targetType === "profile"
                                          ? `/users/${log.targetId}`
                                          : null;

                                return (
                                    <tr key={log.id} className="hover:bg-[#FAF9F7]">
                                        <td className="whitespace-nowrap px-4 py-3 text-[#71717A]">
                                            {formatShortDate(log.createdAt)}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3">
                                            <span className="rounded-full bg-[#F4F2EE] px-2.5 py-0.5 font-semibold text-[#18181B]">
                                                {getModerationActionLabel(
                                                    log.action
                                                )}
                                            </span>
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 font-medium text-[#18181B]">
                                            <Link
                                                href={`/users/${log.actorId}`}
                                                className="hover:text-[#C81E1E] hover:underline"
                                            >
                                                {log.actorLabel}
                                            </Link>
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-[#52525B]">
                                            {log.reporterId ? (
                                                <Link
                                                    href={`/users/${log.reporterId}`}
                                                    className="hover:text-[#C81E1E] hover:underline"
                                                >
                                                    {log.reporterLabel}
                                                </Link>
                                            ) : (
                                                <span className="text-[#71717A]">
                                                    -
                                                </span>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-[#52525B]">
                                            {log.reportedUserId ? (
                                                <Link
                                                    href={`/users/${log.reportedUserId}`}
                                                    className="hover:text-[#C81E1E] hover:underline"
                                                >
                                                    {log.reportedUserLabel}
                                                </Link>
                                            ) : (
                                                <span className="text-[#71717A]">
                                                    -
                                                </span>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3">
                                            {targetHref ? (
                                                <Link
                                                    href={targetHref}
                                                    className="font-mono text-[#C81E1E] hover:underline"
                                                >
                                                    {log.targetType}:{" "}
                                                    {log.targetId.slice(0, 8)}
                                                </Link>
                                            ) : (
                                                <span className="font-mono text-[#52525B]">
                                                    {log.targetType}:{" "}
                                                    {log.targetId.slice(0, 8)}
                                                </span>
                                            )}
                                        </td>
                                        <td className="max-w-xs px-4 py-3 text-[#52525B]">
                                            {log.reason}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}
