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
                <h1 className="text-2xl font-bold text-[#18181B]">
                    Overview & Alerts
                </h1>
                <p className="mt-0.5 text-sm text-[#52525B]">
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
                    className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm transition hover:border-[rgba(200,30,30,0.35)]"
                >
                    <p className="text-xs font-medium text-[#71717A]">
                        Laporan Menunggu
                    </p>
                    <p className="mt-2 text-3xl font-bold text-[#18181B]">
                        {pendingReportsCount}
                    </p>
                    <p className="mt-1 text-xs text-[#C81E1E]">
                        Lihat di Triage Queue →
                    </p>
                </Link>

                <Link
                    href="/admin/queue"
                    className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-white p-5 shadow-sm transition hover:border-red-300"
                >
                    <p className="text-xs font-medium text-[#C81E1E]">
                        Alert Risiko Tinggi
                    </p>
                    <p className="mt-2 text-3xl font-bold text-[#C81E1E]">
                        {highRiskCount}
                    </p>
                    <p className="mt-1 text-xs text-[#71717A]">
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
                    <p className="mt-1 text-xs text-[#71717A]">
                        Indikasi review bombing aktif
                    </p>
                </Link>

                <Link
                    href="/admin/queue"
                    className="rounded-xl border border-purple-200 bg-white p-5 shadow-sm transition hover:border-purple-300"
                >
                    <p className="text-xs font-medium text-[#C81E1E]">
                        Pengajuan Banding Ban
                    </p>
                    <p className="mt-2 text-3xl font-bold text-purple-800">
                        {pendingAppealsCount}
                    </p>
                    <p className="mt-1 text-xs text-[#71717A]">
                        Menunggu peninjauan CS
                    </p>
                </Link>
            </div>

            {/* Recent Unresolved Risk Events */}
            <section className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E2DE] pb-3">
                    <div>
                        <h2 className="text-base font-semibold text-[#18181B]">
                            Alert Risiko Terbaru (Belum Selesai)
                        </h2>
                        <p className="text-xs text-[#71717A]">
                            Deteksi otomatis lowongan mencurigakan, 3+ laporan, dan lonjakan ulasan.
                        </p>
                    </div>
                    <Link
                        href="/admin/queue"
                        className="rounded-lg bg-[#C81E1E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#A31616]"
                    >
                        Buka Triage Queue
                    </Link>
                </div>

                {recentAlerts.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#E7E2DE] bg-[#FAF9F7] p-6 text-center text-sm text-[#71717A]">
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
                                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E2DE] p-3.5"
                                >
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span
                                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                                    ev.severity === "high"
                                                        ? "bg-red-100 text-[#C81E1E]"
                                                        : ev.severity === "medium"
                                                          ? "bg-amber-100 text-amber-800"
                                                          : "bg-[#F4F2EE] text-[#52525B]"
                                                }`}
                                            >
                                                {ev.severity}
                                            </span>
                                            <span className="text-sm font-semibold text-[#18181B]">
                                                {getRiskEventLabel(ev.event_type)}
                                            </span>
                                            <span className="rounded bg-[#F4F2EE] px-2 py-0.5 text-[11px] text-[#52525B]">
                                                {ev.target_type}
                                            </span>
                                        </div>
                                        <p className="text-xs text-[#71717A]">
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
                                                className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                            >
                                                Lihat Target
                                            </Link>
                                        )}
                                        <Link
                                            href="/admin/queue"
                                            className="rounded-lg bg-[#FDF2F2] px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FCE8E8]"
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
