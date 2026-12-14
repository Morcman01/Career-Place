"use client";

import {
    useRef,
    useState,
    useTransition,
    type FormEvent,
} from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import BrandLogo from "@/app/components/BrandLogo";
import UserAvatar from "@/app/components/UserAvatar";
import UserProfileMenu from "@/app/components/UserProfileMenu";
import ReportButton from "@/app/components/ReportButton";
import { getJobTypeLabel } from "@/app/lib/jobs/constants";
import {
    formatRelativeDate,
    formatSalaryRange,
    formatShortDate,
} from "@/app/lib/format";
import { formatDistanceKm } from "@/app/components/job-format";
import { getPublicProfileDisplayName } from "@/app/lib/dashboard/types";
import type { JobDetailData } from "@/app/lib/jobs/detail";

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

function getAppStatusLabel(status: string): {
    label: string;
    className: string;
} {
    if (status === "accepted") {
        return {
            label: "Diterima",
            className: "border border-emerald-200 bg-emerald-50 text-emerald-700",
        };
    }

    if (status === "rejected") {
        return {
            label: "Ditolak",
            className:
                "border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] text-[#C81E1E]",
        };
    }

    if (status === "withdrawn") {
        return {
            label: "Dibatalkan",
            className:
                "border border-gray-200 bg-gray-100 text-gray-600",
        };
    }

    return {
        label: "Menunggu Konfirmasi",
        className:
            "border border-[#E7E2DE] bg-[#F4F2EE] text-[#52525B]",
    };
}

export default function JobDetailView({
    data,
    errorMessage,
    viewerFallback,
}: JobDetailViewProps) {
    const router = useRouter();
    const cvInputRef = useRef<HTMLInputElement>(null);

const [refreshing, startRefresh] = useTransition();

const applicantCount = data?.job.applicant_count ?? 0;
const myApplication = data?.myApplication ?? null;

const isReapply =
    myApplication?.status === "withdrawn" &&
    myApplication.attemptCount === 1;

const canApply = Boolean(
    data &&
    !data.isOwner &&
    data.canAcceptApplications &&
    (!myApplication || isReapply)
);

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

    async function handleApplySubmit(
        ev: FormEvent<HTMLFormElement>
    ) {
        ev.preventDefault();

        if (!data || applying || refreshing || !canApply) {
            return;
        }

        setApplyError("");
        setApplySuccess("");

        if (applyMessage.trim().length > 1000) {
            setApplyError(
                "Catatan lamaran maksimal 1000 karakter."
            );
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

            // Bedakan lamaran pertama dan lamaran ulang
            formData.append(
                "reapply",
                isReapply ? "true" : "false"
            );

            if (applyMessage.trim()) {
                formData.append(
                    "message",
                    applyMessage.trim()
                );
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

            if (
                res.status === 403 &&
                resData.code === "PROFILE_INCOMPLETE"
            ) {
                router.push("/onboarding");
                return;
            }

            if (!res.ok) {
                setApplyError(
                    resData.error ??
                        "Gagal mengirim lamaran. Silakan coba lagi."
                );

                if (res.status === 409) {
                    startRefresh(() => {
                        router.refresh();
                    });
                }

                return;
            }

            setApplyMessage("");
            setCvFile(null);

            if (cvInputRef.current) {
                cvInputRef.current.value = "";
            }

            setApplySuccess(
                isReapply
                    ? "Lamaran kembali berhasil dikirim! Ini adalah kesempatan melamar terakhirmu."
                    : "Lamaran berhasil dikirim!"
            );

            // Muat ulang data aktual dari database
            startRefresh(() => {
                router.refresh();
            });
        } catch {
            setApplyError(
                "Terjadi kesalahan jaringan. Periksa kembali status lamaranmu."
            );

            startRefresh(() => {
                router.refresh();
            });
        } finally {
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
            <div className="page-shell">
                <header className="site-header">
                    <div className="container nav-wrap">
                        <BrandLogo />
                        <div className="header-actions">
                            <Link href="/" className="back-link">
                                ← Kembali ke Loker
                            </Link>
                            <UserProfileMenu
                                username={navUsername}
                                avatarUrl={navAvatarUrl}
                            />
                        </div>
                    </div>
                </header>
                <main className="container section-stage">
                    <div className="empty-state">
                        <Image
                            src="/images/mascot-antena.jpg"
                            alt="Maskot Careerplace"
                            width={68}
                            height={68}
                            className="mascot-img"
                        />
                        <h2 className="empty-state-error">
                            {errorMessage || "Lowongan kerja tidak ditemukan."}
                        </h2>
                        <p>
                            Pastikan tautan lowongan masih aktif atau kembali ke
                            beranda untuk mencari loker lain.
                        </p>
                        <Link href="/" className="btn-primary">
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

    const kickerParts = [
        job.category?.name ?? "Lowongan",
        getJobTypeLabel(job.job_type),
        isClosed ? "Tertutup" : "Terbuka",
        job.is_urgent ? "Urgent" : null,
    ].filter(Boolean);

    const metaParts = [
        `${job.city}, ${job.province}`,
        job.distance_km !== null
            ? `${formatDistanceKm(job.distance_km)} darimu`
            : null,
        `${applicantCount} pelamar`,
    ].filter(Boolean);

    return (
        <div className="page-shell">
            <header className="site-header">
                <div className="container nav-wrap">
                    <BrandLogo />

                    <div className="header-actions">
                        <Link href="/" className="back-link">
                            ← Kembali ke Loker
                        </Link>
                        <UserProfileMenu
                            username={navUsername}
                            avatarUrl={navAvatarUrl}
                            isStaff={data.isStaff}
                        />
                    </div>
                </div>
            </header>

            <main className="container section-stage">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
                    <div className="space-y-6 lg:col-span-2">
                        {data.moderationStatus === "pending_review" && (
                            <div className="rounded-2xl border border-[#D6CFC9] bg-[#F4F2EE] p-4 text-xs font-medium text-[#52525B]">
                                Lowongan ini sedang dalam antrean peninjauan
                                moderator dan belum tampil di daftar publik.
                            </div>
                        )}
                        {data.isStaff &&
                            (data.moderationStatus === "shadowbanned" ||
                                data.moderationStatus === "removed") && (
                                <div className="rounded-2xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-4 text-xs text-[#C81E1E]">
                                    Status moderasi (khusus staff):{" "}
                                    <strong className="uppercase">
                                        {data.moderationStatus}
                                    </strong>
                                </div>
                            )}

                        <section className="rounded-2xl border border-[#E7E2DE] bg-white p-6 shadow-[0_2px_10px_rgba(24,24,27,0.03)] sm:p-7">
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="min-w-0 flex-1 space-y-2">
                                    <p className="text-xs font-bold text-[#C81E1E]">
                                        {kickerParts.join(" · ")}
                                    </p>

                                    <h1 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-[#18181B]">
                                        {job.title}
                                    </h1>

                                    <p className="text-sm text-[#71717A]">
                                        {metaParts.join(" · ")}
                                    </p>
                                </div>

                                {!isOwner && (
                                    <ReportButton
                                        targetType="job"
                                        targetId={job.id}
                                        targetLabel={job.title}
                                    />
                                )}
                            </div>

                            <div className="mt-5 border-t border-[#E7E2DE] pt-4">
                                <p className="text-xs font-semibold text-[#71717A]">
                                    Perkiraan Upah
                                </p>
                                <p className="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-[#C81E1E]">
                                    {formatSalaryRange(
                                        job.salary_min,
                                        job.salary_max,
                                        job.salary_period
                                    )}
                                </p>
                            </div>

                            <dl className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-4 text-sm sm:grid-cols-2">
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Lokasi
                                    </dt>
                                    <dd className="mt-0.5 font-semibold text-[#18181B]">
                                        {job.city}, {job.province}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Alamat Lengkap
                                    </dt>
                                    <dd className="mt-0.5 text-[#18181B]">
                                        {job.address || "-"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Pekerja Dibutuhkan
                                    </dt>
                                    <dd className="mt-0.5 font-semibold text-[#18181B]">
                                        Butuh {job.workers_needed} orang
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Jumlah Pelamar
                                    </dt>
                                    <dd className="mt-0.5 font-semibold text-[#C81E1E]">
                                        {applicantCount} orang sudah melamar
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Tanggal Mulai
                                    </dt>
                                    <dd className="mt-0.5 text-[#18181B]">
                                        {formatShortDate(job.start_date)}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Berlaku Hingga
                                    </dt>
                                    <dd className="mt-0.5 text-[#18181B]">
                                        {formatShortDate(job.expires_at)}
                                    </dd>
                                </div>
                                <div className="sm:col-span-2">
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Dipublikasikan
                                    </dt>
                                    <dd
                                        className="mt-0.5 text-[#52525B]"
                                        suppressHydrationWarning
                                    >
                                        {formatShortDate(job.created_at)} (
                                        {formatRelativeDate(job.created_at)})
                                    </dd>
                                </div>
                            </dl>

                            <div className="mt-6 border-t border-[#E7E2DE] pt-5">
                                <h2 className="font-serif text-lg font-semibold text-[#18181B]">
                                    Deskripsi Pekerjaan
                                </h2>
                                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#52525B]">
                                    {job.description}
                                </p>
                            </div>

                            <div className="modal-mascot-guide mt-6 mb-0">
                                <Image
                                    src="/images/mascot-antena.jpg"
                                    alt="Si Antena Careerplace"
                                    width={54}
                                    height={54}
                                    className="mascot-img"
                                />
                                <div className="mascot-bubble">
                                    <strong className="mascot-bubble-title">
                                        Tips Si Antena
                                    </strong>
                                    <span>
                                        {job.is_urgent
                                            ? `Posisi ini bertanda Urgent dan butuh ${job.workers_needed} orang. Segera kirim lamaran atau sapa ${employerName} sebelum slot penuh.`
                                            : `Lowongan ini butuh ${job.workers_needed} orang di ${job.city}. Kamu bisa melamar langsung atau tanya detail shift lewat pesan cepat di samping.`}
                                    </span>
                                </div>
                            </div>
                        </section>

                        <section className="rounded-2xl border border-[#E7E2DE] bg-white p-6 shadow-[0_2px_10px_rgba(24,24,27,0.03)] sm:p-7">
                            <h2 className="font-serif text-xl font-semibold text-[#18181B]">
                                Lamar Lowongan Ini
                            </h2>

                                                                {applyError && (
                                        <p className="form-error" role="alert">
                                            {applyError}
                                        </p>
                                    )}
                                    {applySuccess && (
                                        <p className="form-info">
                                            {applySuccess}
                                        </p>
                                    )}


                            {isOwner ? (
                                <p className="mt-2 text-sm text-[#52525B]">
                                    Ini adalah lowongan yang kamu buat. Kelola
                                    daftar pelamar melalui tab{" "}
                                    <Link
                                        href="/"
                                        className="font-semibold text-[#C81E1E] underline underline-offset-2 hover:text-[#A31616]"
                                    >
                                        Loker-Ku di Beranda
                                    </Link>
                                    .
                                </p>
                            ) : myApplication && !isReapply ? (
                                    <div className="mt-4 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-4">
                                            <div>
                                                <p className="text-sm font-bold text-[#18181B]">
                                                    {myApplication.status === "withdrawn"
                                                        ? "Kesempatan melamar telah habis"
                                                        : "Kamu sudah melamar lowongan ini"}
                                                </p>

                                                <p className="mt-0.5 text-xs text-[#71717A]">
                                                    Melamar pertama kali pada{" "}
                                                    {formatShortDate(
                                                        myApplication.createdAt
                                                    )}
                                                </p>

                                                <p className="mt-1 text-xs text-[#71717A]">
                                                    Percobaan melamar:{" "}
                                                    {myApplication.attemptCount}/2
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

                                        {myApplication.status === "pending" &&
                                            myApplication.attemptCount === 2 && (
                                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                                                    Ini adalah kesempatan melamar terakhir.
                                                    Jika dibatalkan, kamu tidak dapat
                                                    melamar lowongan ini lagi.
                                                </div>
                                            )}

                                        {myApplication.status === "withdrawn" &&
                                            myApplication.attemptCount >= 2 && (
                                                <div className="rounded-lg border border-red-200 bg-[#FDF2F2] p-3 text-xs text-[#C81E1E]">
                                                    Kamu telah menggunakan kedua kesempatan
                                                    melamar lowongan ini. Kamu tidak dapat
                                                    melamar kembali.
                                                </div>
                                            )}
                                    </div>
                                ) : !data.canAcceptApplications ? (
                                    <p className="mt-2 text-sm text-[#52525B]">
                                        {isReapply
                                            ? "Lamaran sebelumnya telah dibatalkan, tetapi lowongan ini sedang tidak tersedia untuk dilamar kembali."
                                            : "Lowongan ini sedang tidak menerima lamaran baru."}
                                    </p>
                                ) : (
                                <form
                                    onSubmit={handleApplySubmit}
                                    className="mt-4 space-y-4"
                                >

                                    {isReapply && (
                                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                                            <p className="text-sm font-semibold text-amber-800">
                                                Kesempatan Melamar Terakhir
                                            </p>

                                            <p className="mt-1 text-xs leading-relaxed text-amber-700">
                                                Kamu sebelumnya telah membatalkan lamaran
                                                untuk lowongan ini. Kamu masih mempunyai
                                                satu kesempatan melamar kembali.
                                                Jika lamaran berikutnya dibatalkan,
                                                kamu tidak dapat melamar lowongan ini lagi.
                                            </p>

                                            <p className="mt-2 text-xs text-amber-700">
                                                Catatan dan CV yang baru akan menggantikan
                                                data lamaran sebelumnya.
                                            </p>
                                        </div>
                                    )}

                                    <div className="field-group">
                                        <label htmlFor="apply-message">
                                            Catatan untuk pemberi kerja
                                            (opsional)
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
                                            className="field-input"
                                        />
                                    </div>

                                    <div className="field-group">
                                        <label htmlFor="apply-cv">
                                            Lampirkan CV (opsional, PDF/DOC/DOCX
                                            maks. 5 MB)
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
                                            className="block w-full text-xs text-[#52525B] file:mr-3 file:rounded-lg file:border file:border-[rgba(200,30,30,0.28)] file:bg-[#FDF2F2] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#C81E1E] hover:file:bg-[#FCE8E8]"
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={applying || refreshing || !canApply}
                                        className="btn-primary"
                                    >
                                        {applying || refreshing
                                            ? "Memproses Lamaran..."
                                            : isReapply
                                            ? "Lamar Kembali"
                                            : "Kirim Lamaran"}
                                    </button>
                                </form>
                            )}
                        </section>
                    </div>

                    <aside className="space-y-6">
                        <section className="rounded-2xl border border-[#E7E2DE] bg-white p-5 shadow-[0_2px_10px_rgba(24,24,27,0.03)]">
                            <h2 className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
                                Pembuat Lowongan
                            </h2>

                            <div className="mt-4 flex items-center gap-3.5">
                                <Link
                                    href={`/users/${job.employer_id}`}
                                    className="shrink-0"
                                >
                                    <UserAvatar
                                        name={employerName}
                                        avatarUrl={
                                            job.employer?.avatar_url ?? null
                                        }
                                        size="lg"
                                    />
                                </Link>
                                <div className="min-w-0 flex-1">
                                    <Link
                                        href={`/users/${job.employer_id}`}
                                        className="block truncate text-base font-bold text-[#18181B] transition hover:text-[#C81E1E]"
                                    >
                                        {employerName}
                                    </Link>
                                    {job.employer?.username && (
                                        <p className="truncate text-xs text-[#71717A]">
                                            @{job.employer.username}
                                        </p>
                                    )}
                                    {job.employer?.city && (
                                        <p className="mt-1 text-xs text-[#52525B]">
                                            {job.employer.city}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E7E2DE] pt-3.5">
                                <Link
                                    href={`/users/${job.employer_id}`}
                                    className="btn-secondary text-xs"
                                >
                                    Lihat Profil
                                </Link>
                                {!isOwner && (
                                    <button
                                        type="button"
                                        onClick={() => void handleOpenChat()}
                                        disabled={openingChat}
                                        className="btn-primary text-xs"
                                    >
                                        {openingChat
                                            ? "Membuka..."
                                            : "Chat Pemilik"}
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

                        <section className="rounded-2xl border border-[#E7E2DE] bg-white p-5 shadow-[0_2px_10px_rgba(24,24,27,0.03)]">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="font-serif text-base font-semibold text-[#18181B]">
                                    Kirim Pesan Cepat
                                </h2>
                                {chatConversationId && (
                                    <Link
                                        href={`/messages?c=${chatConversationId}`}
                                        className="text-xs font-semibold text-[#C81E1E] underline underline-offset-2 hover:text-[#A31616]"
                                    >
                                        Buka Ruang Chat
                                    </Link>
                                )}
                            </div>
                            <p className="mt-1 text-xs text-[#71717A]">
                                Tanya langsung ke {employerName} seputar
                                lowongan ini.
                            </p>

                            {isOwner ? (
                                <div className="mt-4 space-y-3">
                                    <p className="rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-3 text-xs text-[#52525B]">
                                        Kamu adalah pembuat lowongan ini.
                                    </p>
                                    <Link
                                        href="/messages"
                                        className="btn-secondary w-full"
                                    >
                                        Lihat Pesan Masuk
                                    </Link>
                                </div>
                            ) : (
                                <div className="mt-4 space-y-3">
                                    {chatError && (
                                        <p className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-2 text-xs font-medium text-[#C81E1E]">
                                            {chatError}
                                        </p>
                                    )}

                                    {sentMessages.length > 0 && (
                                        <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-3">
                                            {sentMessages.map((msg) => (
                                                <div
                                                    key={msg.id}
                                                    className="flex flex-col items-end"
                                                >
                                                    <div className="max-w-[90%] rounded-2xl rounded-br-sm bg-[#C81E1E] px-3 py-2 text-xs text-white">
                                                        {msg.text}
                                                    </div>
                                                    <span className="mt-0.5 text-[10px] text-[#71717A]">
                                                        {msg.sentAt} · Terkirim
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
                                            className="rounded-full border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-1 text-xs font-semibold text-[#C81E1E] transition hover:bg-[#FCE8E8]"
                                        >
                                            &ldquo;{DEFAULT_QUICK_MESSAGE}
                                            &rdquo;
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
                                            className="field-input resize-none"
                                        />
                                        <button
                                            type="submit"
                                            disabled={sendingChat}
                                            className="btn-primary btn-block"
                                        >
                                            {sendingChat
                                                ? "Mengirim..."
                                                : "Kirim Pesan"}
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
