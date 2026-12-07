import Link from "next/link";
import { requireAdminOrModerator } from "@/app/lib/auth/require-admin";
import { getRiskEventLabel } from "@/app/lib/moderation/constants";
import { formatShortDate } from "@/app/lib/format";

export default async function AdminOverviewPage() {
    const guard = await requireAdminOrModerator({ redirectOnFail: true });
    const { supabase } = guard;

    const [
        pendingReportsRes,
        highRiskRes,
        reviewSpikesRes,
        pendingAppealsRes,
        recentAlertsRes,
    ] = await Promise.all([
        supabase
            .from("reports")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending"),
        supabase
            .from("risk_events")
            .select("id", { count: "exact", head: true })
            .eq("is_resolved", false)
            .eq("severity", "high"),
        supabase
            .from("risk_events")
            .select("id", { count: "exact", head: true })
            .eq("is_resolved", false)
            .eq("event_type", "review_bomb"),
        supabase
            .from("ban_appeals")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending"),
        supabase
            .from("risk_events")
            .select("id, event_type, severity, target_type, target_id, metadata, created_at")
            .eq("is_resolved", false)
            .order("created_at", { ascending: false })
            .limit(8),
    ]);

    const migrationMissing =
        pendingReportsRes.error?.code === "42P01" ||
        pendingReportsRes.error?.code === "PGRST205";

    const pendingReportsCount = pendingReportsRes.count ?? 0;
    const highRiskCount = highRiskRes.count ?? 0;
    const reviewSpikesCount = reviewSpikesRes.count ?? 0;
    const pendingAppealsCount = pendingAppealsRes.count ?? 0;
    const recentAlerts = recentAlertsRes.error ? [] : recentAlertsRes.data ?? [];

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">
                    Overview & Alerts
                </h1>
                <p className="mt-0.5 text-sm text-gray-600">
                    Ringkasan laporan pengguna, alert risiko otomatis, dan pengajuan banding aktif.
                </p>
            </div>

            {migrationMissing && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    Tabel moderasi belum dibuat di database. Jalankan file migrasi{" "}
                    <code className="font-mono text-xs">
                        supabase/migrations/20261202_admin_moderation.sql
                    </code>{" "}
                    di Supabase SQL Editor terlebih dahulu.
                </div>
            )}

            {/* Summary Metric Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Link
                    href="/admin/queue"
                    className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:border-blue-300"
                >
                    <p className="text-xs font-medium text-gray-500">
                        Laporan Menunggu
                    </p>
                    <p className="mt-2 text-3xl font-bold text-gray-900">
                        {pendingReportsCount}
                    </p>
                    <p className="mt-1 text-xs text-blue-600">
                        Lihat di Triage Queue →
                    </p>
                </Link>

                <Link
                    href="/admin/queue"
                    className="rounded-xl border border-red-200 bg-white p-5 shadow-sm transition hover:border-red-300"
                >
                    <p className="text-xs font-medium text-red-600">
                        Alert Risiko Tinggi
                    </p>
                    <p className="mt-2 text-3xl font-bold text-red-700">
                        {highRiskCount}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                        Belum diselesaikan
                    </p>
                </Link>

                <Link
                    href="/admin/queue"
                    className="rounded-xl border border-amber-200 bg-white p-5 shadow-sm transition hover:border-amber-300"
                >
                    <p className="text-xs font-medium text-amber-700">
                        Lonjakan Review (Velocity)
                    </p>
                    <p className="mt-2 text-3xl font-bold text-amber-800">
                        {reviewSpikesCount}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                        Indikasi review bombing aktif
                    </p>
                </Link>

                <Link
                    href="/admin/queue"
                    className="rounded-xl border border-purple-200 bg-white p-5 shadow-sm transition hover:border-purple-300"
                >
                    <p className="text-xs font-medium text-purple-700">
                        Pengajuan Banding Ban
                    </p>
                    <p className="mt-2 text-3xl font-bold text-purple-800">
                        {pendingAppealsCount}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                        Menunggu peninjauan CS
                    </p>
                </Link>
            </div>

            {/* Recent Unresolved Risk Events */}
            <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <div>
                        <h2 className="text-base font-semibold text-gray-900">
                            Alert Risiko Terbaru (Belum Selesai)
                        </h2>
                        <p className="text-xs text-gray-500">
                            Deteksi otomatis lowongan mencurigakan, 3+ laporan, dan lonjakan ulasan.
                        </p>
                    </div>
                    <Link
                        href="/admin/queue"
                        className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                    >
                        Buka Triage Queue
                    </Link>
                </div>

                {recentAlerts.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 p-6 text-center text-sm text-gray-500">
                        Tidak ada alert risiko aktif saat ini.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {recentAlerts.map((ev) => {
                            const targetHref =
                                ev.target_type === "job"
                                    ? `/jobs/${ev.target_id}`
                                    : ev.target_type === "profile"
                                      ? `/users/${ev.target_id}`
                                      : null;
                            return (
                                <div
                                    key={ev.id}
                                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-3.5"
                                >
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span
                                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                                    ev.severity === "high"
                                                        ? "bg-red-100 text-red-700"
                                                        : ev.severity === "medium"
                                                          ? "bg-amber-100 text-amber-800"
                                                          : "bg-gray-100 text-gray-700"
                                                }`}
                                            >
                                                {ev.severity}
                                            </span>
                                            <span className="text-sm font-semibold text-gray-900">
                                                {getRiskEventLabel(ev.event_type)}
                                            </span>
                                            <span className="rounded bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                                                {ev.target_type}
                                            </span>
                                        </div>
                                        <p className="text-xs text-gray-500">
                                            Target ID:{" "}
                                            <code className="font-mono">
                                                {ev.target_id}
                                            </code>{" "}
                                            • {formatShortDate(ev.created_at)}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {targetHref && (
                                            <Link
                                                href={targetHref}
                                                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                            >
                                                Lihat Target
                                            </Link>
                                        )}
                                        <Link
                                            href="/admin/queue"
                                            className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                                        >
                                            Tindaklanjuti
                                        </Link>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>
        </div>
    );
}
