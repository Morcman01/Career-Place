"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
    submitBanAppeal,
    type BanAppealItem,
} from "@/app/actions/appeals";
import { formatShortDate } from "@/app/lib/format";

type BannedAppealViewProps = {
    username: string;
    banReason: string | null;
    bannedAt: string | null;
    initialAppeals: BanAppealItem[];
};

function getAppealBadge(status: BanAppealItem["status"]) {
    if (status === "approved") {
        return {
            label: "Diterima",
            className: "bg-emerald-100 text-emerald-700",
        };
    }
    if (status === "rejected") {
        return {
            label: "Ditolak",
            className: "bg-red-100 text-[#C81E1E]",
        };
    }
    return {
        label: "Menunggu Peninjauan",
        className: "bg-amber-100 text-amber-800",
    };
}

export default function BannedAppealView({
    username,
    banReason,
    bannedAt,
    initialAppeals,
}: BannedAppealViewProps) {
    const router = useRouter();
    const [appeals, setAppeals] = useState<BanAppealItem[]>(initialAppeals);
    const [message, setMessage] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const hasPendingAppeal = appeals.some((a) => a.status === "pending");

    async function handleLogout() {
        if (loggingOut) return;
        setLoggingOut(true);
        try {
            await fetch("/api/auth/logout", { method: "POST" });
        } finally {
            router.replace("/login");
            router.refresh();
        }
    }

    async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (submitting || hasPendingAppeal) return;

        setError("");
        setSuccess("");

        const trimmed = message.trim();
        if (trimmed.length < 10) {
            setError("Jelaskan alasan banding minimal 10 karakter.");
            return;
        }

        setSubmitting(true);
        try {
            const res = await submitBanAppeal(trimmed);
            if (!res.ok) {
                setError(res.error);
                setSubmitting(false);
                return;
            }

            setAppeals((prev) => [res.appeal, ...prev]);
            setMessage("");
            setSuccess(
                "Pengajuan banding berhasil dikirim. Tim Customer Service & moderator kami akan segera meninjaunya."
            );
            setSubmitting(false);
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSubmitting(false);
        }
    }

    return (
        <div className="min-h-screen bg-[#FAF9F7]">
            <header className="border-b border-[#E7E2DE] bg-white">
                <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4">
                    <div>
                        <p className="text-xl font-bold text-[#18181B]">
                            CareerPlace
                        </p>
                        <p className="text-xs text-[#71717A]">
                            Masuk sebagai {username}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleLogout}
                        disabled={loggingOut}
                        className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                    >
                        {loggingOut ? "Keluar..." : "Keluar"}
                    </button>
                </div>
            </header>

            <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
                {/* Ban Warning Card */}
                <section className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-6 shadow-sm">
                    <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-[#C81E1E]">
                            <svg
                                className="h-5 w-5"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={2}
                                aria-hidden="true"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M12 9v2m0 4h.01M10.29 3.86l-7.5 13A1 1 0 003.65 18.5h16.7a1 1 0 00.86-1.5l-7.5-13a1 1 0 00-1.72 0z"
                                />
                            </svg>
                        </div>
                        <div className="space-y-2">
                            <h1 className="text-lg font-bold text-red-900">
                                Akun Kamu Sedang Diblokir (Banned)
                            </h1>
                            <p className="text-sm text-red-800">
                                Akses akunmu ke fitur CareerPlace telah dibatasi. Kamu saat ini tidak dapat melihat lowongan kerja, membuat lowongan, maupun mengirim lamaran.
                            </p>
                            {banReason && (
                                <div className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-white/80 p-3 text-xs text-red-900">
                                    <span className="font-semibold">
                                        Alasan pemblokiran:
                                    </span>{" "}
                                    {banReason}
                                    {bannedAt && (
                                        <span className="mt-1 block text-[#C81E1E]">
                                            Tanggal: {formatShortDate(bannedAt)}
                                        </span>
                                    )}
                                </div>
                            )}
                            <p className="text-xs text-[#C81E1E]">
                                Jika kamu merasa ini adalah kekeliruan, silakan hubungi Customer Service dengan mengajukan banding melalui formulir di bawah ini.
                            </p>
                        </div>
                    </div>
                </section>

                {/* Customer Service / Ban Appeal Form */}
                <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                    <h2 className="text-base font-semibold text-[#18181B]">
                        Hubungi Customer Service & Ajukan Banding
                    </h2>
                    <p className="mt-1 text-xs text-[#71717A]">
                        Jelaskan situasimu dengan jelas. Moderator akan meninjau pengajuan bandingmu dan dapat mengaktifkan kembali akunmu jika banding disetujui.
                    </p>

                    {hasPendingAppeal ? (
                        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                            Pengajuan bandingmu saat ini sedang dalam antrean peninjauan Customer Service / Moderator. Harap tunggu hingga ada keputusan.
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <label
                                        htmlFor="appeal-message"
                                        className="text-xs font-medium text-[#52525B]"
                                    >
                                        Penjelasan banding
                                    </label>
                                    <span className="text-[11px] text-[#71717A]">
                                        {message.length}/2000
                                    </span>
                                </div>
                                <textarea
                                    id="appeal-message"
                                    rows={4}
                                    maxLength={2000}
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    placeholder="Jelaskan mengapa kamu merasa pemblokiran akun ini perlu ditinjau kembali..."
                                    className="w-full rounded-lg border border-[#D6CFC9] px-3 py-2 text-sm text-[#18181B] focus:border-[#C81E1E] focus:outline-none"
                                />
                            </div>

                            {error && (
                                <p className="text-xs text-[#C81E1E]">{error}</p>
                            )}
                            {success && (
                                <p className="text-xs text-green-600">
                                    {success}
                                </p>
                            )}

                            <button
                                type="submit"
                                disabled={submitting}
                                className="rounded-lg bg-[#C81E1E] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                            >
                                {submitting
                                    ? "Mengirim Banding..."
                                    : "Ajukan Banding"}
                            </button>
                        </form>
                    )}
                </section>

                {/* Appeal History */}
                {appeals.length > 0 && (
                    <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                        <h2 className="mb-4 text-base font-semibold text-[#18181B]">
                            Riwayat Pengajuan Banding
                        </h2>
                        <div className="space-y-3">
                            {appeals.map((appeal) => {
                                const badge = getAppealBadge(appeal.status);
                                return (
                                    <article
                                        key={appeal.id}
                                        className="rounded-lg border border-[#E7E2DE] p-4"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span
                                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                                            >
                                                {badge.label}
                                            </span>
                                            <span className="text-xs text-[#71717A]">
                                                Diajukan{" "}
                                                {formatShortDate(
                                                    appeal.createdAt
                                                )}
                                            </span>
                                        </div>
                                        <p className="mt-2 whitespace-pre-line text-sm text-[#52525B]">
                                            {appeal.message}
                                        </p>
                                        {appeal.moderatorNote && (
                                            <div className="mt-3 rounded-lg bg-[#FAF9F7] p-3 text-xs text-[#52525B]">
                                                <span className="font-semibold text-[#18181B]">
                                                    Catatan Moderator:
                                                </span>{" "}
                                                {appeal.moderatorNote}
                                            </div>
                                        )}
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                )}
            </main>
        </div>
    );
}
