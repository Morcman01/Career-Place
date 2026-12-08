"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    moderateContentAction,
    resolveBanAppealAction,
} from "@/app/actions/admin";
import {
    getModerationActionLabel,
    getReportReasonLabel,
    getRiskEventLabel,
    type ModerationActionType,
    type ReportTargetType,
} from "@/app/lib/moderation/constants";
import { formatShortDate } from "@/app/lib/format";

export type TriageReportItem = {
    id: string;
    reporterId: string;
    reporterLabel: string;
    reportedUserId: string | null;
    reportedUserLabel: string | null;
    targetType: ReportTargetType;
    targetId: string;
    targetLabel: string;
    reason: string;
    details: string | null;
    status: "pending" | "resolved" | "dismissed";
    createdAt: string;
};

export type TriageRiskEventItem = {
    id: string;
    eventType: string;
    severity: "low" | "medium" | "high";
    targetType: ReportTargetType;
    targetId: string;
    targetLabel: string;
    metadata: Record<string, unknown>;
    isResolved: boolean;
    createdAt: string;
};

export type TriageBanAppealItem = {
    id: string;
    userId: string;
    userLabel: string;
    banReason: string | null;
    message: string;
    status: "pending" | "approved" | "rejected";
    moderatorNote: string | null;
    createdAt: string;
};

type PendingModalAction =
    | {
          kind: "moderation";
          action: ModerationActionType;
          targetType: ReportTargetType;
          targetId: string;
          targetLabel: string;
          reportId?: string | null;
          riskEventId?: string | null;
      }
    | {
          kind: "appeal";
          appealId: string;
          userLabel: string;
          decision: "approved" | "rejected";
      };

type AdminTriageQueueProps = {
    reports: TriageReportItem[];
    riskEvents: TriageRiskEventItem[];
    appeals: TriageBanAppealItem[];
};

function getTargetHref(targetType: ReportTargetType, targetId: string): string | null {
    if (targetType === "job") return `/jobs/${targetId}`;
    if (targetType === "profile") return `/users/${targetId}`;
    return null;
}

const selectClass =
    "rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B]";

export default function AdminTriageQueue({
    reports,
    riskEvents,
    appeals,
}: AdminTriageQueueProps) {
    const router = useRouter();
    const [sourceFilter, setSourceFilter] = useState<
        "all" | "reports" | "risk_events" | "appeals"
    >("all");
    const [statusFilter, setStatusFilter] = useState<
        "open" | "closed" | "all"
    >("open");
    const [targetFilter, setTargetFilter] = useState<
        "all" | "job" | "profile" | "review"
    >("all");
    const [severityFilter, setSeverityFilter] = useState<
        "all" | "high" | "medium" | "low"
    >("all");

    const [modalAction, setModalAction] = useState<PendingModalAction | null>(
        null
    );
    const [reasonInput, setReasonInput] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [actionError, setActionError] = useState("");
    const [feedback, setFeedback] = useState("");

    const filteredReports = reports.filter((r) => {
        if (sourceFilter !== "all" && sourceFilter !== "reports") return false;
        if (statusFilter === "open" && r.status !== "pending") return false;
        if (statusFilter === "closed" && r.status === "pending") return false;
        if (targetFilter !== "all" && r.targetType !== targetFilter) return false;
        return true;
    });

    const filteredRiskEvents = riskEvents.filter((ev) => {
        if (sourceFilter !== "all" && sourceFilter !== "risk_events") {
            return false;
        }
        if (statusFilter === "open" && ev.isResolved) return false;
        if (statusFilter === "closed" && !ev.isResolved) return false;
        if (targetFilter !== "all" && ev.targetType !== targetFilter) return false;
        if (severityFilter !== "all" && ev.severity !== severityFilter) {
            return false;
        }
        return true;
    });

    const filteredAppeals = appeals.filter((a) => {
        if (sourceFilter !== "all" && sourceFilter !== "appeals") return false;
        if (statusFilter === "open" && a.status !== "pending") return false;
        if (statusFilter === "closed" && a.status === "pending") return false;
        return true;
    });

    async function handleConfirmModal(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (!modalAction || submitting) return;

        const trimmed = reasonInput.trim();
        if (trimmed.length < 3) {
            setActionError("Alasan / catatan wajib diisi minimal 3 karakter.");
            return;
        }

        setActionError("");
        setFeedback("");
        setSubmitting(true);

        try {
            const res =
                modalAction.kind === "moderation"
                    ? await moderateContentAction({
                          action: modalAction.action,
                          targetType: modalAction.targetType,
                          targetId: modalAction.targetId,
                          reason: trimmed,
                          reportId: modalAction.reportId ?? null,
                          riskEventId: modalAction.riskEventId ?? null,
                      })
                    : await resolveBanAppealAction({
                          appealId: modalAction.appealId,
                          decision: modalAction.decision,
                          note: trimmed,
                      });

            if (!res.ok) {
                setActionError(res.error);
                setSubmitting(false);
                return;
            }

            setFeedback(res.message ?? "Tindakan berhasil disimpan.");
            setModalAction(null);
            setReasonInput("");
            setSubmitting(false);
            router.refresh();
        } catch {
            setActionError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSubmitting(false);
        }
    }

    const totalVisible =
        filteredReports.length +
        filteredRiskEvents.length +
        filteredAppeals.length;

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-[#18181B]">
                    Triage Queue
                </h1>
                <p className="mt-0.5 text-sm text-[#52525B]">
                    Tinjau laporan pengguna, alert risiko otomatis, dan pengajuan banding ban. Setiap tindakan otomatis tercatat di Audit Logs.
                </p>
            </div>

            {feedback && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
                    {feedback}
                </div>
            )}

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E2DE] bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        aria-label="Filter sumber"
                        value={sourceFilter}
                        onChange={(e) =>
                            setSourceFilter(
                                e.target.value as
                                    | "all"
                                    | "reports"
                                    | "risk_events"
                                    | "appeals"
                            )
                        }
                        className={selectClass}
                    >
                        <option value="all">Semua Sumber</option>
                        <option value="reports">
                            Laporan Pengguna ({reports.length})
                        </option>
                        <option value="risk_events">
                            Alert Risiko ({riskEvents.length})
                        </option>
                        <option value="appeals">
                            Banding Ban ({appeals.length})
                        </option>
                    </select>

                    <select
                        aria-label="Filter status"
                        value={statusFilter}
                        onChange={(e) =>
                            setStatusFilter(
                                e.target.value as "open" | "closed" | "all"
                            )
                        }
                        className={selectClass}
                    >
                        <option value="open">Menunggu / Aktif</option>
                        <option value="closed">Selesai / Ditutup</option>
                        <option value="all">Semua Status</option>
                    </select>

                    <select
                        aria-label="Filter jenis target"
                        value={targetFilter}
                        onChange={(e) =>
                            setTargetFilter(
                                e.target.value as
                                    | "all"
                                    | "job"
                                    | "profile"
                                    | "review"
                            )
                        }
                        className={selectClass}
                    >
                        <option value="all">Semua Target</option>
                        <option value="job">Lowongan (Job)</option>
                        <option value="profile">Profil (Profile)</option>
                        <option value="review">Ulasan (Review)</option>
                    </select>

                    <select
                        aria-label="Filter severity"
                        value={severityFilter}
                        onChange={(e) =>
                            setSeverityFilter(
                                e.target.value as
                                    | "all"
                                    | "high"
                                    | "medium"
                                    | "low"
                            )
                        }
                        className={selectClass}
                    >
                        <option value="all">Semua Severity</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                    </select>
                </div>

                <span className="text-xs text-[#71717A]">
                    {totalVisible} item ditampilkan
                </span>
            </div>

            {totalVisible === 0 && (
                <div className="rounded-xl border border-[#E7E2DE] bg-white p-10 text-center">
                    <p className="font-medium text-[#18181B]">
                        Antrean moderasi kosong
                    </p>
                    <p className="mt-1 text-xs text-[#71717A]">
                        Tidak ada laporan, alert risiko, atau banding yang cocok dengan filter saat ini.
                    </p>
                </div>
            )}

            {/* Ban Appeals Section */}
            {filteredAppeals.length > 0 && (
                <section className="space-y-3">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C81E1E]">
                        Pengajuan Banding Ban ({filteredAppeals.length})
                    </h2>
                    {filteredAppeals.map((appeal) => (
                        <article
                            key={appeal.id}
                            className="rounded-xl border border-purple-200 bg-white p-5 shadow-sm"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="rounded-full bg-[#FDF2F2] px-2.5 py-0.5 text-xs font-semibold text-[#C81E1E]">
                                            Ban Appeal • {appeal.status}
                                        </span>
                                        <Link
                                            href={`/users/${appeal.userId}`}
                                            className="text-sm font-semibold text-[#18181B] hover:text-[#C81E1E]"
                                        >
                                            {appeal.userLabel}
                                        </Link>
                                    </div>
                                    <p className="text-xs text-[#71717A]">
                                        Diajukan {formatShortDate(appeal.createdAt)}
                                        {appeal.banReason
                                            ? ` • Alasan ban: ${appeal.banReason}`
                                            : ""}
                                    </p>
                                </div>

                                {appeal.status === "pending" && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActionError("");
                                                setReasonInput("");
                                                setModalAction({
                                                    kind: "appeal",
                                                    appealId: appeal.id,
                                                    userLabel: appeal.userLabel,
                                                    decision: "approved",
                                                });
                                            }}
                                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                        >
                                            Setujui & Unban
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActionError("");
                                                setReasonInput("");
                                                setModalAction({
                                                    kind: "appeal",
                                                    appealId: appeal.id,
                                                    userLabel: appeal.userLabel,
                                                    decision: "rejected",
                                                });
                                            }}
                                            className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-white px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FDF2F2]"
                                        >
                                            Tolak Banding
                                        </button>
                                    </div>
                                )}
                            </div>

                            <p className="mt-3 whitespace-pre-line rounded-lg bg-[#FAF9F7] p-3 text-sm text-[#18181B]">
                                {appeal.message}
                            </p>
                            {appeal.moderatorNote && (
                                <p className="mt-2 text-xs text-[#52525B]">
                                    <strong>Catatan Moderator:</strong>{" "}
                                    {appeal.moderatorNote}
                                </p>
                            )}
                        </article>
                    ))}
                </section>
            )}

            {/* User Reports Section */}
            {filteredReports.length > 0 && (
                <section className="space-y-3">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C81E1E]">
                        Laporan Pengguna ({filteredReports.length})
                    </h2>
                    {filteredReports.map((rep) => {
                        const targetHref = getTargetHref(
                            rep.targetType,
                            rep.targetId
                        );
                        return (
                            <article
                                key={rep.id}
                                className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="rounded-full bg-[#FDF2F2] px-2.5 py-0.5 text-xs font-semibold text-[#C81E1E]">
                                                Report • {rep.targetType}
                                            </span>
                                            <span
                                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                                    rep.status === "pending"
                                                        ? "bg-amber-100 text-amber-800"
                                                        : rep.status === "resolved"
                                                          ? "bg-emerald-100 text-emerald-700"
                                                          : "bg-[#F4F2EE] text-[#52525B]"
                                                }`}
                                            >
                                                {rep.status}
                                            </span>
                                            <span className="text-xs font-semibold text-[#C81E1E]">
                                                {getReportReasonLabel(rep.reason)}
                                            </span>
                                        </div>

                                        <p className="text-sm font-semibold text-[#18181B]">
                                            Target: {rep.targetLabel}
                                        </p>

                                        <p className="text-xs text-[#71717A]">
                                            Pelapor:{" "}
                                            <Link
                                                href={`/users/${rep.reporterId}`}
                                                className="font-medium text-[#52525B] hover:underline"
                                            >
                                                {rep.reporterLabel}
                                            </Link>
                                            {rep.reportedUserId && (
                                                <>
                                                    {" "}
                                                    • Terlapor:{" "}
                                                    <Link
                                                        href={`/users/${rep.reportedUserId}`}
                                                        className="font-medium text-[#52525B] hover:underline"
                                                    >
                                                        {rep.reportedUserLabel}
                                                    </Link>
                                                </>
                                            )}{" "}
                                            • {formatShortDate(rep.createdAt)}
                                        </p>
                                    </div>

                                    {targetHref && (
                                        <Link
                                            href={targetHref}
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                        >
                                            Buka Target ↗
                                        </Link>
                                    )}
                                </div>

                                {rep.details && (
                                    <p className="mt-3 whitespace-pre-line rounded-lg bg-[#FAF9F7] p-3 text-xs text-[#52525B]">
                                        &ldquo;{rep.details}&rdquo;
                                    </p>
                                )}

                                {rep.status === "pending" && (
                                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E7E2DE] pt-3">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActionError("");
                                                setReasonInput("");
                                                setModalAction({
                                                    kind: "moderation",
                                                    action: "dismiss_report",
                                                    targetType: rep.targetType,
                                                    targetId: rep.targetId,
                                                    targetLabel: rep.targetLabel,
                                                    reportId: rep.id,
                                                });
                                            }}
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                        >
                                            Approve / Dismiss Report
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActionError("");
                                                setReasonInput("");
                                                setModalAction({
                                                    kind: "moderation",
                                                    action: "shadowban",
                                                    targetType: rep.targetType,
                                                    targetId: rep.targetId,
                                                    targetLabel: rep.targetLabel,
                                                    reportId: rep.id,
                                                });
                                            }}
                                            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                                        >
                                            Shadowban
                                        </button>
                                        {rep.targetType === "job" && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActionError("");
                                                    setReasonInput("");
                                                    setModalAction({
                                                        kind: "moderation",
                                                        action: "remove_listing",
                                                        targetType: "job",
                                                        targetId: rep.targetId,
                                                        targetLabel:
                                                            rep.targetLabel,
                                                        reportId: rep.id,
                                                    });
                                                }}
                                                className="rounded-lg border border-red-300 bg-[#FDF2F2] px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-red-100"
                                            >
                                                Remove Listing
                                            </button>
                                        )}
                                        {rep.targetType === "review" && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActionError("");
                                                    setReasonInput("");
                                                    setModalAction({
                                                        kind: "moderation",
                                                        action: "remove_review",
                                                        targetType: "review",
                                                        targetId: rep.targetId,
                                                        targetLabel:
                                                            rep.targetLabel,
                                                        reportId: rep.id,
                                                    });
                                                }}
                                                className="rounded-lg border border-red-300 bg-[#FDF2F2] px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-red-100"
                                            >
                                                Remove Review
                                            </button>
                                        )}
                                        {rep.reportedUserId && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActionError("");
                                                    setReasonInput("");
                                                    setModalAction({
                                                        kind: "moderation",
                                                        action: "ban_user",
                                                        targetType: "profile",
                                                        targetId:
                                                            rep.reportedUserId!,
                                                        targetLabel:
                                                            rep.reportedUserLabel ??
                                                            rep.reportedUserId!,
                                                        reportId: rep.id,
                                                    });
                                                }}
                                                className="rounded-lg bg-[#C81E1E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A31616]"
                                            >
                                                Ban User
                                            </button>
                                        )}
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </section>
            )}

            {/* Risk Events Section */}
            {filteredRiskEvents.length > 0 && (
                <section className="space-y-3">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C81E1E]">
                        Alert Risiko Otomatis ({filteredRiskEvents.length})
                    </h2>
                    {filteredRiskEvents.map((ev) => {
                        const targetHref = getTargetHref(
                            ev.targetType,
                            ev.targetId
                        );
                        return (
                            <article
                                key={ev.id}
                                className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span
                                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                                                    ev.severity === "high"
                                                        ? "bg-red-100 text-[#C81E1E]"
                                                        : ev.severity ===
                                                            "medium"
                                                          ? "bg-amber-100 text-amber-800"
                                                          : "bg-[#F4F2EE] text-[#52525B]"
                                                }`}
                                            >
                                                {ev.severity}
                                            </span>
                                            <span className="text-sm font-semibold text-[#18181B]">
                                                {getRiskEventLabel(ev.eventType)}
                                            </span>
                                            <span className="rounded bg-[#F4F2EE] px-2 py-0.5 text-[11px] text-[#52525B]">
                                                {ev.targetType}
                                            </span>
                                            {ev.isResolved && (
                                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                                    Resolved
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-[#52525B]">
                                            Target: <strong>{ev.targetLabel}</strong>{" "}
                                            • {formatShortDate(ev.createdAt)}
                                        </p>
                                    </div>

                                    {targetHref && (
                                        <Link
                                            href={targetHref}
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                        >
                                            Buka Target ↗
                                        </Link>
                                    )}
                                </div>

                                {Object.keys(ev.metadata).length > 0 && (
                                    <pre className="mt-3 overflow-x-auto rounded-lg bg-[#FAF9F7] p-3 text-[11px] text-[#52525B]">
                                        {JSON.stringify(ev.metadata, null, 2)}
                                    </pre>
                                )}

                                {!ev.isResolved && (
                                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E7E2DE] pt-3">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActionError("");
                                                setReasonInput("");
                                                setModalAction({
                                                    kind: "moderation",
                                                    action: "approve_content",
                                                    targetType: ev.targetType,
                                                    targetId: ev.targetId,
                                                    targetLabel: ev.targetLabel,
                                                    riskEventId: ev.id,
                                                });
                                            }}
                                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                        >
                                            Approve & Resolve
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActionError("");
                                                setReasonInput("");
                                                setModalAction({
                                                    kind: "moderation",
                                                    action: "shadowban",
                                                    targetType: ev.targetType,
                                                    targetId: ev.targetId,
                                                    targetLabel: ev.targetLabel,
                                                    riskEventId: ev.id,
                                                });
                                            }}
                                            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                                        >
                                            Shadowban
                                        </button>
                                        {ev.targetType === "job" && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActionError("");
                                                    setReasonInput("");
                                                    setModalAction({
                                                        kind: "moderation",
                                                        action: "remove_listing",
                                                        targetType: "job",
                                                        targetId: ev.targetId,
                                                        targetLabel:
                                                            ev.targetLabel,
                                                        riskEventId: ev.id,
                                                    });
                                                }}
                                                className="rounded-lg border border-red-300 bg-[#FDF2F2] px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-red-100"
                                            >
                                                Remove Listing
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActionError("");
                                                setReasonInput("");
                                                setModalAction({
                                                    kind: "moderation",
                                                    action: "ban_user",
                                                    targetType: ev.targetType,
                                                    targetId: ev.targetId,
                                                    targetLabel: ev.targetLabel,
                                                    riskEventId: ev.id,
                                                });
                                            }}
                                            className="rounded-lg bg-[#C81E1E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A31616]"
                                        >
                                            Ban User
                                        </button>
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </section>
            )}

            {/* Mandatory Reason Confirmation Modal */}
            {modalAction && (
                <div
                    role="dialog"
                    aria-modal="true"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
                >
                    <form
                        onSubmit={handleConfirmModal}
                        className="w-full max-w-md space-y-4 rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-xl"
                    >
                        <div>
                            <h3 className="text-base font-semibold text-[#18181B]">
                                {modalAction.kind === "moderation"
                                    ? `Konfirmasi: ${getModerationActionLabel(modalAction.action)}`
                                    : modalAction.decision === "approved"
                                      ? "Konfirmasi: Setujui Banding & Unban"
                                      : "Konfirmasi: Tolak Banding"}
                            </h3>
                            <p className="mt-1 text-xs text-[#71717A]">
                                Target:{" "}
                                <strong className="text-[#18181B]">
                                    {modalAction.kind === "moderation"
                                        ? modalAction.targetLabel
                                        : modalAction.userLabel}
                                </strong>
                            </p>
                        </div>

                        <div className="space-y-1">
                            <label
                                htmlFor="mod-reason"
                                className="text-xs font-medium text-[#52525B]"
                            >
                                Alasan / Catatan Moderator (wajib dicatat di Audit Log)
                            </label>
                            <textarea
                                id="mod-reason"
                                rows={3}
                                maxLength={500}
                                value={reasonInput}
                                onChange={(e) => setReasonInput(e.target.value)}
                                placeholder="Tuliskan alasan singkat tindakan moderasi..."
                                autoFocus
                                className="w-full rounded-lg border border-[#D6CFC9] px-3 py-2 text-sm text-[#18181B] focus:border-[#C81E1E] focus:outline-none"
                            />
                        </div>

                        {actionError && (
                            <p className="text-xs text-[#C81E1E]">{actionError}</p>
                        )}

                        <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-3">
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => setModalAction(null)}
                                className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                            >
                                Batal
                            </button>
                            <button
                                type="submit"
                                disabled={submitting}
                                className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                            >
                                {submitting ? "Memproses..." : "Konfirmasi"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
