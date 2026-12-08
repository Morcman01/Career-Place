"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { submitReport } from "@/app/actions/reports";
import {
    REPORT_REASON_OPTIONS,
    type ReportReason,
    type ReportTargetType,
} from "@/app/lib/moderation/constants";

type ReportModalProps = {
    open: boolean;
    targetType: ReportTargetType;
    targetId: string;
    targetLabel?: string;
    onClose: () => void;
    onSubmitted?: () => void;
};

const TARGET_TYPE_TITLES: Record<ReportTargetType, string> = {
    job: "Laporkan Lowongan Kerja",
    profile: "Laporkan Profil Pengguna",
    review: "Laporkan Ulasan",
};

export default function ReportModal({
    open,
    targetType,
    targetId,
    targetLabel,
    onClose,
    onSubmitted,
}: ReportModalProps) {
    const router = useRouter();
    const [reason, setReason] = useState<ReportReason>("fraud_or_scam");
    const [details, setDetails] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [submitted, setSubmitted] = useState(false);

    if (!open) return null;

    function handleClose() {
        if (submitting) return;
        setError("");
        setSubmitted(false);
        setDetails("");
        setReason("fraud_or_scam");
        onClose();
    }

    async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (submitting) return;

        const trimmedDetails = details.trim();
        if (reason === "other" && trimmedDetails.length < 10) {
            setError(
                "Mohon tulis penjelasan minimal 10 karakter jika memilih 'Lainnya'."
            );
            return;
        }

        setError("");
        setSubmitting(true);

        try {
            const res = await submitReport({
                targetType,
                targetId,
                reason,
                details: trimmedDetails,
            });

            if (!res.ok) {
                if (res.unauthenticated) {
                    router.replace("/login");
                    return;
                }
                setError(res.error);
                setSubmitting(false);
                return;
            }

            setSubmitted(true);
            setSubmitting(false);
            onSubmitted?.();
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSubmitting(false);
        }
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-modal-title"
            onClick={(e) => {
                if (e.target === e.currentTarget) handleClose();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
            <div className="w-full max-w-lg rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-xl">
                {submitted ? (
                    <div className="space-y-4 text-center">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                            <svg
                                className="h-6 w-6"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={2}
                                aria-hidden="true"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M5 13l4 4L19 7"
                                />
                            </svg>
                        </div>
                        <div>
                            <h3
                                id="report-modal-title"
                                className="text-base font-semibold text-[#18181B]"
                            >
                                Laporan Berhasil Dikirim
                            </h3>
                            <p className="mt-1 text-sm text-[#52525B]">
                                Terima kasih telah membantu menjaga keamanan CareerPlace. Tim moderator kami akan segera meninjau laporanmu.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleClose}
                            className="rounded-lg bg-[#C81E1E] px-5 py-2 text-sm font-medium text-white hover:bg-[#A31616]"
                        >
                            Selesai
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} noValidate className="space-y-4">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h3
                                    id="report-modal-title"
                                    className="text-base font-semibold text-[#18181B]"
                                >
                                    {TARGET_TYPE_TITLES[targetType]}
                                </h3>
                                {targetLabel && (
                                    <p className="mt-0.5 text-xs text-[#71717A]">
                                        Target:{" "}
                                        <span className="font-medium text-[#52525B]">
                                            {targetLabel}
                                        </span>
                                    </p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={handleClose}
                                disabled={submitting}
                                className="text-xs text-[#71717A] hover:text-[#52525B]"
                            >
                                Tutup
                            </button>
                        </div>

                        <fieldset className="space-y-2">
                            <legend className="text-xs font-medium text-[#52525B]">
                                Pilih alasan laporan
                            </legend>
                            {REPORT_REASON_OPTIONS.map((opt) => {
                                const selected = reason === opt.value;
                                return (
                                    <label
                                        key={opt.value}
                                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                                            selected
                                                ? "border-red-300 bg-[#FDF2F2]/60"
                                                : "border-[#E7E2DE] hover:bg-[#FAF9F7]"
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="report-reason"
                                            value={opt.value}
                                            checked={selected}
                                            onChange={() => setReason(opt.value)}
                                            className="mt-0.5 h-4 w-4 accent-red-600"
                                        />
                                        <span className="text-xs">
                                            <span className="block font-semibold text-[#18181B]">
                                                {opt.label}
                                            </span>
                                            <span className="mt-0.5 block text-[#71717A]">
                                                {opt.description}
                                            </span>
                                        </span>
                                    </label>
                                );
                            })}
                        </fieldset>

                        <div className="space-y-1">
                            <div className="flex items-center justify-between">
                                <label
                                    htmlFor="report-details"
                                    className="text-xs font-medium text-[#52525B]"
                                >
                                    Detail tambahan{" "}
                                    {reason === "other"
                                        ? "(wajib diisi)"
                                        : "(opsional)"}
                                </label>
                                <span className="text-[11px] text-[#71717A]">
                                    {details.length}/1000
                                </span>
                            </div>
                            <textarea
                                id="report-details"
                                rows={3}
                                maxLength={1000}
                                value={details}
                                onChange={(e) => setDetails(e.target.value)}
                                placeholder="Tuliskan detail kejadian, bukti percakapan, atau alasan khusus lainnya..."
                                className="w-full rounded-lg border border-[#D6CFC9] px-3 py-2 text-sm text-[#18181B] focus:border-red-500 focus:outline-none"
                            />
                        </div>

                        {targetType === "profile" && (
                            <p className="text-[11px] text-[#71717A]">
                                Catatan: Setiap pengguna hanya dapat melaporkan profil yang sama satu kali.
                            </p>
                        )}

                        {error && (
                            <p className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-2 text-xs text-[#C81E1E]">
                                {error}
                            </p>
                        )}

                        <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-3">
                            <button
                                type="button"
                                onClick={handleClose}
                                disabled={submitting}
                                className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                            >
                                Batal
                            </button>
                            <button
                                type="submit"
                                disabled={submitting}
                                className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                            >
                                {submitting ? "Mengirim..." : "Kirim Laporan"}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
