export type UserRole = "user" | "moderator" | "admin";

export type ModerationStatus =
    | "active"
    | "pending_review"
    | "shadowbanned"
    | "removed";

export type ReportTargetType = "job" | "profile" | "review";

export type ReportReason =
    | "dangerous_or_illegal"
    | "fraud_or_scam"
    | "upfront_fee_or_ktp_request"
    | "fake_profile_or_spam"
    | "other";

export type ReportStatus = "pending" | "resolved" | "dismissed";

export type RiskSeverity = "low" | "medium" | "high";

export type BanAppealStatus = "pending" | "approved" | "rejected";

export type ModerationActionType =
    | "dismiss_report"
    | "resolve_risk_event"
    | "approve_content"
    | "shadowban"
    | "remove_listing"
    | "remove_review"
    | "ban_user";

export const REPORT_REASON_OPTIONS: {
    value: ReportReason;
    label: string;
    description: string;
}[] = [
    {
        value: "dangerous_or_illegal",
        label: "Pekerjaan Berbahaya atau Ilegal",
        description:
            "Pekerjaan melanggar hukum, berisiko tinggi, atau membahayakan pekerja.",
    },
    {
        value: "fraud_or_scam",
        label: "Penipuan / Biaya Pendaftaran di Muka",
        description:
            "Meminta transfer uang, deposit, biaya admin, atau janji gaji palsu.",
    },
    {
        value: "upfront_fee_or_ktp_request",
        label: "Permintaan Foto KTP / Data Pribadi Mencurigakan",
        description:
            "Meminta kirim foto KTP, paspor, atau data sensitif lewat WhatsApp/chat luar.",
    },
    {
        value: "fake_profile_or_spam",
        label: "Akun Palsu / Spam",
        description:
            "Profil tiruan, iklan tidak relevan, atau spamming berulang.",
    },
    {
        value: "other",
        label: "Lainnya",
        description: "Jelaskan masalah lain secara spesifik di kolom bawah.",
    },
];

export const ALLOWED_REPORT_REASONS = new Set<string>(
    REPORT_REASON_OPTIONS.map((opt) => opt.value)
);

export const REPORT_REASON_LABELS: Record<string, string> = Object.fromEntries(
    REPORT_REASON_OPTIONS.map((opt) => [opt.value, opt.label])
);

export const ACTION_LABELS: Record<string, string> = {
    report_submitted: "Laporan Masuk",
    dismiss_report: "Tolak Laporan",
    resolve_risk_event: "Selesaikan Alert Risiko",
    approve_content: "Setujui Konten",
    shadowban: "Shadowban",
    remove_listing: "Hapus Lowongan",
    remove_review: "Hapus Ulasan",
    ban_user: "Ban Pengguna",
    unban_user_appeal_approved: "Unban (Banding Diterima)",
    reject_ban_appeal: "Tolak Banding",
    update_user_role: "Ubah Role Pengguna",
};

export const RISK_EVENT_LABELS: Record<string, string> = {
    suspicious_listing: "Lowongan Mencurigakan",
    multiple_user_reports: "3+ Laporan Pengguna",
    review_bomb: "Lonjakan Review / Review Bomb",
    rate_limit: "Batas Kecepatan Terlampaui",
};

export function getReportReasonLabel(reason: string): string {
    return REPORT_REASON_LABELS[reason] ?? reason;
}

export function getModerationActionLabel(action: string): string {
    return ACTION_LABELS[action] ?? action;
}

export function getRiskEventLabel(eventType: string): string {
    return RISK_EVENT_LABELS[eventType] ?? eventType;
}
