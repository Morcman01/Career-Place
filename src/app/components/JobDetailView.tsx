"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";
import UserProfileMenu from "@/app/components/UserProfileMenu";
import ReportButton from "@/app/components/ReportButton";
import { getJobTypeLabel } from "@/app/lib/jobs/constants";
import {
    formatRelativeDate,
    formatSalaryRange,
    formatShortDate,
} from "@/app/lib/format";
import { getPublicProfileDisplayName } from "@/app/lib/dashboard/types";
import type {
    JobDetailData,
    MyJobApplicationSummary,
} from "@/app/lib/jobs/detail";

const DEFAULT_QUICK_MESSAGE = "Loker nya masih open nggak?";

type SentChatMessage = {
    id: string;
    text: string;
    sentAt: string;
};

type JobDetailViewProps = {
    data: JobDetailData | null;
    errorMessage: string;
    viewerFallback?: {
        username: string;
        avatarUrl: string | null;
    };
};

function getAppStatusLabel(status: string): { label: string; className: string } {
    if (status === "accepted") {
        return {
            label: "Diterima",
            className: "bg-emerald-100 text-emerald-700",
        };
    }
    if (status === "rejected") {
        return {
            label: "Ditolak",
            className: "bg-red-100 text-red-700",
        };
    }
    return {
        label: "Menunggu Konfirmasi",
        className: "bg-amber-100 text-amber-800",
    };
}

export default function JobDetailView({
    data,
    errorMessage,
    viewerFallback,
}: JobDetailViewProps) {
    const router = useRouter();
    const cvInputRef = useRef<HTMLInputElement>(null);

    const [applicantCount, setApplicantCount] = useState(
        data?.job.applicant_count ?? 0
    );
    const [myApplication, setMyApplication] =
        useState<MyJobApplicationSummary | null>(data?.myApplication ?? null);

    // Apply form state
    const [applyMessage, setApplyMessage] = useState("");
    const [cvFile, setCvFile] = useState<File | null>(null);
    const [applying, setApplying] = useState(false);
    const [applyError, setApplyError] = useState("");
    const [applySuccess, setApplySuccess] = useState("");

    const [quickMessage, setQuickMessage] = useState("");
    const [sentMessages, setSentMessages] = useState<SentChatMessage[]>([]);
    const [chatConversationId, setChatConversationId] = useState("");
    const [sendingChat, setSendingChat] = useState(false);
    const [openingChat, setOpeningChat] = useState(false);
    const [chatError, setChatError] = useState("");

    const navUsername =
        data?.currentUser.username ?? viewerFallback?.username ?? "Profil";
    const navAvatarUrl =
        data?.currentUser.avatarUrl ?? viewerFallback?.avatarUrl ?? null;

    async function handleApplySubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (!data || applying) return;

        setApplyError("");
        setApplySuccess("");

        if (applyMessage.trim().length > 1000) {
            setApplyError("Catatan lamaran maksimal 1000 karakter.");
            return;
        }
        if (cvFile && cvFile.size > 5 * 1024 * 1024) {
            setApplyError("Ukuran file CV maksimal 5 MB.");
            return;
        }

        setApplying(true);
        try {
            const formData = new FormData();
            formData.append("job_id", data.job.id);
            if (applyMessage.trim()) {
                formData.append("message", applyMessage.trim());
            }
            if (cvFile) {
                formData.append("cv", cvFile);
            }

            const res = await fetch("/api/applications", {
                method: "POST",
                body: formData,
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const resData = await res.json().catch(() => ({}));
            if (res.status === 403 && resData.code === "PROFILE_INCOMPLETE") {
                router.push("/onboarding");
                return;
            }

            if (!res.ok) {
                setApplyError(
                    resData.error ?? "Gagal mengirim lamaran. Silakan coba lagi."
                );
                setApplying(false);
                return;
            }

            setMyApplication({
                id: "submitted",
                status: "pending",
                createdAt: new Date().toISOString(),
            });
            setApplicantCount((prev) => prev + 1);
            setApplyMessage("");
            setCvFile(null);
            if (cvInputRef.current) cvInputRef.current.value = "";
            setApplySuccess("Lamaran berhasil dikirim!");
            setApplying(false);
            router.refresh();
        } catch {
            setApplyError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setApplying(false);
        }
    }

    async function handleOpenChat() {
        if (!data || openingChat) return;
        setOpeningChat(true);
        setChatError("");
        try {
            const res = await fetch("/api/chats", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ job_id: data.job.id }),
            });
            if (res.status === 401) {
                router.replace("/login");
                return;
            }
            const resData = await res.json().catch(() => ({}));
            if (!res.ok || !resData.conversationId) {
                setChatError(resData.error ?? "Gagal membuka ruang chat.");
                setOpeningChat(false);
                return;
            }
            router.push(`/messages?c=${resData.conversationId}`);
        } catch {
            setChatError("Terjadi kesalahan jaringan saat membuka chat.");
            setOpeningChat(false);
        }
    }

    async function handleQuickMessageSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (!data || sendingChat) return;

        const textToSend = quickMessage.trim() || DEFAULT_QUICK_MESSAGE;
        setSendingChat(true);
        setChatError("");

        try {
            const res = await fetch("/api/chats", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    job_id: data.job.id,
                    message: textToSend,
                }),
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const resData = await res.json().catch(() => ({}));
            if (!res.ok || !resData.conversationId) {
                setChatError(resData.error ?? "Gagal mengirim pesan.");
                setSendingChat(false);
                return;
            }

            const createdAt = resData.message?.createdAt
                ? new Date(resData.message.createdAt)
                : new Date();
            const nowTime = new Intl.DateTimeFormat("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
            }).format(createdAt);

            setChatConversationId(resData.conversationId);
            setSentMessages((prev) => [
                ...prev,
                {
                    id: resData.message?.id ?? `${prev.length + 1}`,
                    text: textToSend,
                    sentAt: nowTime,
                },
            ]);
            setQuickMessage("");
        } catch {
            setChatError("Terjadi kesalahan jaringan saat mengirim pesan.");
        } finally {
            setSendingChat(false);
        }
    }

    if (!data) {
        return (
            <div className="min-h-screen bg-gray-50">
                <header className="border-b border-gray-200 bg-white">
                    <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
                        <Link
                            href="/"
                            className="text-xl font-bold text-gray-900 hover:text-blue-600"
                        >
                            CareerPlace
                        </Link>
                        <UserProfileMenu
                            username={navUsername}
                            avatarUrl={navAvatarUrl}
                        />
                    </div>
                </header>
                <main className="mx-auto max-w-3xl px-4 py-12">
                    <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
                        <p className="text-sm font-medium text-red-700">
                            {errorMessage || "Lowongan kerja tidak ditemukan."}
                        </p>
                        <Link
                            href="/"
                            className="mt-4 inline-block rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
                        >
                            Kembali ke Beranda
                        </Link>
                    </div>
                </main>
            </div>
        );
    }

    const { job, isOwner } = data;
    const employerName = getPublicProfileDisplayName(job.employer);
    const isClosed = job.status !== "open";

    return (
        <div className="min-h-screen bg-gray-50">
            <header className="border-b border-gray-200 bg-white">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
                    <div className="flex items-center gap-3">
                        <Link
                            href="/"
                            className="text-xl font-bold text-gray-900 hover:text-blue-600"
                        >
                            CareerPlace
                        </Link>
                        <span className="text-gray-300">/</span>
                        <span className="text-sm font-medium text-gray-600">
                            Detail Lowongan
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <Link
                            href="/"
                            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                        >
                            Kembali ke Beranda
                        </Link>
                        <UserProfileMenu
                            username={navUsername}
                            avatarUrl={navAvatarUrl}
                            isStaff={data.isStaff}
                        />
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-6xl px-4 py-6">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
                    {/* Left Column: Complete Job Information + Apply */}
                    <div className="space-y-6 lg:col-span-2">
                        {data.moderationStatus === "pending_review" && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                                Lowongan ini sedang dalam antrean peninjauan moderator dan belum tampil di daftar publik.
                            </div>
                        )}
                        {data.isStaff &&
                            (data.moderationStatus === "shadowbanned" ||
                                data.moderationStatus === "removed") && (
                                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                                    Status moderasi (khusus staff):{" "}
                                    <strong className="uppercase">
                                        {data.moderationStatus}
                                    </strong>
                                </div>
                            )}

                        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span
                                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                                isClosed
                                                    ? "bg-gray-200 text-gray-800"
                                                    : "bg-emerald-100 text-emerald-700"
                                            }`}
                                        >
                                            {isClosed ? "Tertutup" : "Terbuka"}
                                        </span>
                                        {job.is_urgent && (
                                            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                                                Urgent
                                            </span>
                                        )}
                                        {job.distance_km !== null && (
                                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                                {job.distance_km} km darimu
                                            </span>
                                        )}
                                    </div>

                                    <h1 className="text-2xl font-bold text-gray-900">
                                        {job.title}
                                    </h1>

                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                        {job.category && (
                                            <span className="rounded-md bg-blue-50 px-2.5 py-1 font-medium text-blue-700">
                                                {job.category.name}
                                            </span>
                                        )}
                                        <span className="rounded-md bg-gray-100 px-2.5 py-1 font-medium text-gray-700">
                                            {getJobTypeLabel(job.job_type)}
                                        </span>
                                        <span className="text-gray-500">
                                            {job.city}, {job.province}
                                        </span>
                                    </div>
                                </div>

                                {/* Applicant Counter Pill + Report Job Button */}
                                <div className="flex flex-col items-end gap-2">
                                    <div className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
                                        <svg
                                            className="h-4 w-4"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            stroke="currentColor"
                                            strokeWidth={2}
                                            aria-hidden="true"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                                            />
                                        </svg>
                                        <span>{applicantCount} pelamar</span>
                                    </div>
                                    {!isOwner && (
                                        <ReportButton
                                            targetType="job"
                                            targetId={job.id}
                                            targetLabel={job.title}
                                        />
                                    )}
                                </div>
                            </div>

                            <div className="mt-5 border-t border-gray-100 pt-4">
                                <p className="text-xs font-medium text-gray-500">
                                    Perkiraan Gaji
                                </p>
                                <p className="mt-0.5 text-lg font-bold text-gray-900">
                                    {formatSalaryRange(
                                        job.salary_min,
                                        job.salary_max,
                                        job.salary_period
                                    )}
                                </p>
                            </div>

                            {/* Structured Info Grid */}
                            <dl className="mt-5 grid grid-cols-1 gap-4 rounded-xl bg-gray-50 p-4 text-sm sm:grid-cols-2">
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Lokasi
                                    </dt>
                                    <dd className="mt-0.5 font-medium text-gray-900">
                                        {job.city}, {job.province}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Alamat Lengkap
                                    </dt>
                                    <dd className="mt-0.5 text-gray-900">
                                        {job.address || "-"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Pekerja Dibutuhkan
                                    </dt>
                                    <dd className="mt-0.5 font-medium text-gray-900">
                                        {job.workers_needed} orang
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Jumlah Pelamar
                                    </dt>
                                    <dd className="mt-0.5 font-medium text-blue-700">
                                        {applicantCount} orang sudah melamar
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Tanggal Mulai
                                    </dt>
                                    <dd className="mt-0.5 text-gray-900">
                                        {formatShortDate(job.start_date)}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Berlaku Hingga
                                    </dt>
                                    <dd className="mt-0.5 text-gray-900">
                                        {formatShortDate(job.expires_at)}
                                    </dd>
                                </div>
                                <div className="sm:col-span-2">
                                    <dt className="text-xs font-medium text-gray-500">
                                        Dipublikasikan
                                    </dt>
                                    <dd
                                        className="mt-0.5 text-gray-700"
                                        suppressHydrationWarning
                                    >
                                        {formatShortDate(job.created_at)} (
                                        {formatRelativeDate(job.created_at)})
                                    </dd>
                                </div>
                            </dl>

                            {/* Complete Description */}
                            <div className="mt-6 border-t border-gray-100 pt-5">
                                <h2 className="text-base font-semibold text-gray-900">
                                    Deskripsi Pekerjaan
                                </h2>
                                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-gray-700">
                                    {job.description}
                                </p>
                            </div>
                        </section>

                        {/* Apply Section */}
                        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
                            <h2 className="text-base font-semibold text-gray-900">
                                Lamar Lowongan Ini
                            </h2>

                            {isOwner ? (
                                <p className="mt-2 text-sm text-gray-600">
                                    Ini adalah lowongan yang kamu buat. Kamu dapat melihat dan mengelola semua pelamar melalui menu{" "}
                                    <Link
                                        href="/"
                                        className="font-medium text-blue-600 hover:underline"
                                    >
                                        Loker-Ku di Beranda
                                    </Link>
                                    .
                                </p>
                            ) : myApplication ? (
                                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                                    <div>
                                        <p className="text-sm font-semibold text-emerald-900">
                                            Kamu sudah melamar lowongan ini
                                        </p>
                                        <p className="mt-0.5 text-xs text-emerald-700">
                                            Dikirim pada{" "}
                                            {formatShortDate(
                                                myApplication.createdAt
                                            )}
                                        </p>
                                    </div>
                                    <span
                                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                            getAppStatusLabel(
                                                myApplication.status
                                            ).className
                                        }`}
                                    >
                                        {
                                            getAppStatusLabel(
                                                myApplication.status
                                            ).label
                                        }
                                    </span>
                                </div>
                            ) : isClosed ? (
                                <p className="mt-2 text-sm text-gray-600">
                                    Lowongan ini sudah berstatus{" "}
                                    <span className="font-semibold">
                                        Tertutup
                                    </span>{" "}
                                    dan tidak lagi menerima lamaran baru.
                                </p>
                            ) : (
                                <form
                                    onSubmit={handleApplySubmit}
                                    className="mt-4 space-y-4"
                                >
                                    <div className="space-y-1">
                                        <label
                                            htmlFor="apply-message"
                                            className="text-xs font-medium text-gray-700"
                                        >
                                            Catatan untuk pemberi kerja (opsional)
                                        </label>
                                        <textarea
                                            id="apply-message"
                                            rows={3}
                                            maxLength={1000}
                                            value={applyMessage}
                                            onChange={(e) =>
                                                setApplyMessage(e.target.value)
                                            }
                                            placeholder="Perkenalkan dirimu dan pengalaman singkat yang relevan..."
                                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
                                        />
                                    </div>

                                    <div className="space-y-1">
                                        <label
                                            htmlFor="apply-cv"
                                            className="text-xs font-medium text-gray-700"
                                        >
                                            Lampirkan CV (opsional, PDF/DOC/DOCX maks. 5 MB)
                                        </label>
                                        <input
                                            ref={cvInputRef}
                                            id="apply-cv"
                                            type="file"
                                            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                            onChange={(e) =>
                                                setCvFile(
                                                    e.target.files?.[0] ?? null
                                                )
                                            }
                                            className="block w-full text-xs text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-blue-700 hover:file:bg-blue-100"
                                        />
                                    </div>

                                    {applyError && (
                                        <p className="text-xs text-red-600">
                                            {applyError}
                                        </p>
                                    )}
                                    {applySuccess && (
                                        <p className="text-xs text-green-600">
                                            {applySuccess}
                                        </p>
                                    )}

                                    <button
                                        type="submit"
                                        disabled={applying}
                                        className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                                    >
                                        {applying
                                            ? "Mengirim Lamaran..."
                                            : "Kirim Lamaran"}
                                    </button>
                                </form>
                            )}
                        </section>
                    </div>

                    {/* Right Column: Employer Profile Overview + Quick Message UI */}
                    <aside className="space-y-6">
                        {/* Employer Profile Overview */}
                        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                                Pembuat Lowongan
                            </h2>

                            <div className="mt-4 flex items-center gap-3.5">
                                <Link
                                    href={`/users/${job.employer_id}`}
                                    className="shrink-0"
                                >
                                    <UserAvatar
                                        name={employerName}
                                        avatarUrl={job.employer?.avatar_url ?? null}
                                        size="lg"
                                    />
                                </Link>
                                <div className="min-w-0 flex-1">
                                    <Link
                                        href={`/users/${job.employer_id}`}
                                        className="block truncate text-base font-bold text-gray-900 hover:text-blue-600"
                                    >
                                        {employerName}
                                    </Link>
                                    {job.employer?.username && (
                                        <p className="truncate text-xs text-gray-500">
                                            @{job.employer.username}
                                        </p>
                                    )}
                                    {job.employer?.city && (
                                        <p className="mt-1 text-xs text-gray-500">
                                            {job.employer.city}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                                <Link
                                    href={`/users/${job.employer_id}`}
                                    className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                >
                                    Lihat Profil
                                </Link>
                                {!isOwner && (
                                    <button
                                        type="button"
                                        onClick={() => void handleOpenChat()}
                                        disabled={openingChat}
                                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                                    >
                                        {openingChat
                                            ? "Membuka..."
                                            : "Chat Pembuat Lowongan"}
                                    </button>
                                )}
                                {!isOwner && (
                                    <ReportButton
                                        targetType="profile"
                                        targetId={job.employer_id}
                                        targetLabel={
                                            job.employer?.username
                                                ? `@${job.employer.username}`
                                                : employerName
                                        }
                                    />
                                )}
                            </div>
                        </section>

                        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-sm font-semibold text-gray-900">
                                    Kirim Pesan Cepat
                                </h2>
                                {chatConversationId && (
                                    <Link
                                        href={`/messages?c=${chatConversationId}`}
                                        className="text-xs font-medium text-blue-600 hover:underline"
                                    >
                                        Buka Ruang Chat
                                    </Link>
                                )}
                            </div>
                            <p className="mt-1 text-xs text-gray-500">
                                Tanya langsung ke {employerName} seputar lowongan ini.
                            </p>

                            {isOwner ? (
                                <div className="mt-4 space-y-3">
                                    <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 p-3 text-xs text-gray-500">
                                        Kamu adalah pembuat lowongan ini.
                                    </p>
                                    <Link
                                        href="/messages"
                                        className="block w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-center text-sm font-medium text-gray-700 hover:bg-gray-50"
                                    >
                                        Lihat Pesan Masuk
                                    </Link>
                                </div>
                            ) : (
                                <div className="mt-4 space-y-3">
                                    {chatError && (
                                        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                                            {chatError}
                                        </p>
                                    )}

                                    {sentMessages.length > 0 && (
                                        <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-gray-100 bg-gray-50 p-3">
                                            {sentMessages.map((msg) => (
                                                <div
                                                    key={msg.id}
                                                    className="flex flex-col items-end"
                                                >
                                                    <div className="max-w-[90%] rounded-xl rounded-br-sm bg-blue-600 px-3 py-2 text-xs text-white shadow-sm">
                                                        {msg.text}
                                                    </div>
                                                    <span className="mt-0.5 text-[10px] text-gray-400">
                                                        {msg.sentAt} • Terkirim
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setQuickMessage(
                                                    DEFAULT_QUICK_MESSAGE
                                                )
                                            }
                                            className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
                                        >
                                            &ldquo;{DEFAULT_QUICK_MESSAGE}&rdquo;
                                        </button>
                                    </div>

                                    <form
                                        onSubmit={handleQuickMessageSubmit}
                                        className="space-y-2.5"
                                    >
                                        <textarea
                                            rows={2}
                                            maxLength={1000}
                                            value={quickMessage}
                                            disabled={sendingChat}
                                            onChange={(e) =>
                                                setQuickMessage(e.target.value)
                                            }
                                            placeholder={DEFAULT_QUICK_MESSAGE}
                                            aria-label="Tulis pesan untuk pembuat lowongan"
                                            className="w-full resize-none rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none disabled:bg-gray-100"
                                        />
                                        <button
                                            type="submit"
                                            disabled={sendingChat}
                                            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                                        >
                                            <svg
                                                className="h-4 w-4"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                                strokeWidth={2}
                                                aria-hidden="true"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                                                />
                                            </svg>
                                            <span>
                                                {sendingChat
                                                    ? "Mengirim..."
                                                    : "Kirim Pesan"}
                                            </span>
                                        </button>
                                    </form>
                                </div>
                            )}
                        </section>
                    </aside>
                </div>
            </main>
        </div>
    );
}
