"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";
import ReviewModal, {
    StarDisplay,
    type ReviewModalTarget,
} from "@/app/components/ReviewModal";
import { getJobTypeLabel } from "@/app/lib/jobs/constants";
import { formatSalaryRange, formatShortDate } from "@/app/lib/format";
import {
    getPublicProfileDisplayName,
    type MyJobListingItem,
} from "@/app/lib/dashboard/types";

function getJobStatusBadge(status: string) {
    if (status === "closed") {
        return {
            label: "Tertutup",
            className: "bg-gray-200 text-[#18181B]",
        };
    }
    if (status === "open") {
        return {
            label: "Terbuka",
            className: "bg-emerald-100 text-emerald-700",
        };
    }
    return {
        label: status,
        className: "bg-[#F4F2EE] text-[#52525B]",
    };
}

function getAppStatusBadge(status: string) {
    if (status === "accepted") {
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

    if (status === "withdrawn") {
        return {
            label: "Dibatalkan",
            className: "bg-gray-200 text-[#52525B]",
        };
    }

    if (status === "pending") {
        return {
            label: "Menunggu",
            className: "bg-amber-100 text-amber-800",
        };
    }

    return {
        label: status,
        className: "bg-gray-100 text-[#52525B]",
    };
}

export default function MyJobsSection() {
    const router = useRouter();
    const [reloadCounter, setReloadCounter] = useState(0);
    const [loadedKey, setLoadedKey] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [jobs, setJobs] = useState<MyJobListingItem[]>([]);
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [reviewTarget, setReviewTarget] = useState<ReviewModalTarget | null>(
        null
    );

    const loading = loadedKey !== reloadCounter;

    useEffect(() => {
        const controller = new AbortController();
        fetch("/api/my-jobs", { signal: controller.signal })
            .then(async (res) => {
                if (res.status === 401) {
                    router.replace("/login");
                    return;
                }
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    setError(data.error ?? "Gagal memuat daftar lokermu.");
                    setLoadedKey(reloadCounter);
                    return;
                }
                setError("");
                setJobs(Array.isArray(data.jobs) ? data.jobs : []);
                setLoadedKey(reloadCounter);
            })
            .catch((err) => {
                if (err instanceof DOMException && err.name === "AbortError") {
                    return;
                }
                setError("Terjadi kesalahan jaringan saat memuat lokermu.");
                setLoadedKey(reloadCounter);
            });

        return () => controller.abort();
    }, [reloadCounter, router]);

    async function handleToggleJobStatus(
        jobId: string,
        nextStatus: "open" | "closed"
    ) {
        setActionError("");
        setBusyKey(`job:${jobId}`);
        try {
            const res = await fetch(`/api/my-jobs/${jobId}/status`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: nextStatus }),
            });
            if (res.status === 401) {
                router.replace("/login");
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setActionError(data.error ?? "Gagal mengubah status lowongan.");
                setBusyKey(null);
                return;
            }

            setJobs((prev) =>
                prev.map((j) =>
                    j.id === jobId ? { ...j, status: data.status } : j
                )
            );
            setBusyKey(null);
        } catch {
            setActionError("Terjadi kesalahan jaringan.");
            setBusyKey(null);
        }
    }

    async function handleApplicationDecision(
    jobId: string,
    applicationId: string,
    status: "accepted" | "rejected",
    expectedAttempt: number,
    closeJob = true
    ) {
        setActionError("");
        setBusyKey(`app:${applicationId}`);
        try {
            const res = await fetch(
                `/api/my-jobs/${jobId}/applications/${applicationId}`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        status,
                        closeJob,
                        expectedAttempt,
                    }),
                }
            );
            if (res.status === 401) {
                router.replace("/login");
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setActionError(
                    data.error ?? "Gagal memperbarui lamaran."
                );

                if (res.status === 409) {
                    setReloadCounter((prev) => prev + 1);
                }

                setBusyKey(null);
                return;
            }

            setJobs((prev) =>
                prev.map((job) => {
                    if (job.id !== jobId) return job;
                    const updatedApplicants = job.applicants.map((app) =>
                        app.applicationId === applicationId
                            ? {
                                  ...app,
                                  status: data.applicationStatus,
                                  acceptedAt: data.acceptedAt ?? app.acceptedAt,
                              }
                            : app
                    );
                    const acceptedCount = updatedApplicants.filter(
                        (a) => a.status === "accepted"
                    ).length;
                    return {
                        ...job,
                        status: data.jobStatus ?? job.status,
                        acceptedCount,
                        applicants: updatedApplicants,
                    };
                })
            );
            setBusyKey(null);
        } catch {
            setActionError("Terjadi kesalahan jaringan.");
            setBusyKey(null);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-[#18181B]">
                        Loker-Ku
                    </h2>
                    <p className="mt-0.5 text-sm text-[#52525B]">
                        Pantau lowongan yang kamu buat, status saat ini, dan kelola daftar pelamar.
                    </p>
                </div>
                <Link
                    href="/jobs/create"
                    className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616]"
                >
                    Buat Lowongan
                </Link>
            </div>

            {actionError && (
                <div className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-3.5 text-xs text-[#C81E1E]">
                    {actionError}
                </div>
            )}

            {loading ? (
                <div className="space-y-4">
                    <div className="h-56 animate-pulse rounded-xl border border-[#E7E2DE] bg-white" />
                    <div className="h-56 animate-pulse rounded-xl border border-[#E7E2DE] bg-white" />
                </div>
            ) : error ? (
                <div className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-6 text-center">
                    <p className="text-sm text-[#C81E1E]">{error}</p>
                    <button
                        type="button"
                        onClick={() => setReloadCounter((prev) => prev + 1)}
                        className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-1.5 text-sm font-medium text-[#C81E1E] hover:bg-red-100"
                    >
                        Coba Lagi
                    </button>
                </div>
            ) : jobs.length === 0 ? (
                <div className="rounded-xl border border-[#E7E2DE] bg-white p-10 text-center">
                    <p className="font-medium text-[#18181B]">
                        Kamu belum membuat lowongan kerja
                    </p>
                    <p className="mt-1 text-sm text-[#71717A]">
                        Buat lowongan pertamamu untuk mulai menerima pelamar.
                    </p>
                    <Link
                        href="/jobs/create"
                        className="mt-4 inline-block rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616]"
                    >
                        Buat Lowongan Sekarang
                    </Link>
                </div>
            ) : (
                <div className="space-y-5">
                    {jobs.map((job) => {
                        const statusBadge = getJobStatusBadge(job.status);
                        const isJobBusy = busyKey === `job:${job.id}`;
                        const canAcceptWithoutClosing =
                            job.workersNeeded > 1 &&
                            job.acceptedCount + 1 < job.workersNeeded;

                        return (
                            <article
                                key={job.id}
                                className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm"
                            >
                                {/* Job Header */}
                                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E2DE] pb-4">
                                    <div className="space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="text-lg font-semibold text-[#18181B]">
                                                {job.title}
                                            </h3>
                                            <span
                                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadge.className}`}
                                            >
                                                {statusBadge.label}
                                            </span>
                                            {job.isUrgent && (
                                                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-[#C81E1E]">
                                                    Urgent
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            {job.category && (
                                                <span className="rounded bg-[#FDF2F2] px-2 py-0.5 font-medium text-[#C81E1E]">
                                                    {job.category.name}
                                                </span>
                                            )}
                                            <span className="rounded bg-[#F4F2EE] px-2 py-0.5 font-medium text-[#52525B]">
                                                {getJobTypeLabel(job.jobType)}
                                            </span>
                                            <span className="text-[#71717A]">
                                                Dibuat {formatShortDate(job.createdAt)}
                                            </span>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        disabled={isJobBusy}
                                        onClick={() =>
                                            handleToggleJobStatus(
                                                job.id,
                                                job.status === "closed"
                                                    ? "open"
                                                    : "closed"
                                            )
                                        }
                                        className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                                    >
                                        {isJobBusy
                                            ? "Memproses..."
                                            : job.status === "closed"
                                              ? "Buka Kembali"
                                              : "Tutup Loker"}
                                    </button>
                                </div>

                                {/* Complete Job Details */}
                                <div className="mt-4 space-y-3">
                                    <p className="text-sm text-[#52525B] whitespace-pre-line">
                                        {job.description}
                                    </p>

                                    <dl className="grid grid-cols-1 gap-3 rounded-lg bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                                        <div>
                                            <dt className="font-medium text-[#71717A]">
                                                Gaji
                                            </dt>
                                            <dd className="mt-0.5 font-semibold text-[#18181B]">
                                                {formatSalaryRange(
                                                    job.salaryMin,
                                                    job.salaryMax,
                                                    job.salaryPeriod
                                                )}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-[#71717A]">
                                                Lokasi
                                            </dt>
                                            <dd className="mt-0.5 text-[#18181B]">
                                                {job.city}, {job.province}
                                                {job.address
                                                    ? ` — ${job.address}`
                                                    : ""}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-[#71717A]">
                                                Kebutuhan Pekerja
                                            </dt>
                                            <dd className="mt-0.5 text-[#18181B]">
                                                {job.acceptedCount} /{" "}
                                                {job.workersNeeded} diterima
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-[#71717A]">
                                                Tanggal Mulai
                                            </dt>
                                            <dd className="mt-0.5 text-[#18181B]">
                                                {formatShortDate(job.startDate)}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-[#71717A]">
                                                Berlaku Hingga
                                            </dt>
                                            <dd className="mt-0.5 text-[#18181B]">
                                                {formatShortDate(job.expiresAt)}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-[#71717A]">
                                                Status Saat Ini
                                            </dt>
                                            <dd className="mt-0.5 font-medium text-[#18181B]">
                                                {statusBadge.label}
                                            </dd>
                                        </div>
                                    </dl>
                                </div>

                                {/* Applicants List */}
                                <div className="mt-5 border-t border-[#E7E2DE] pt-4">
                                    <div className="mb-3 flex items-center justify-between">
                                        <h4 className="text-sm font-semibold text-[#18181B]">
                                            Daftar Pelamar ({job.applicants.length})
                                        </h4>
                                    </div>

                                    {job.applicants.length === 0 ? (
                                        <p className="rounded-lg border border-dashed border-[#E7E2DE] bg-[#FAF9F7] p-4 text-center text-xs text-[#71717A]">
                                            Belum ada pelamar untuk lowongan ini.
                                        </p>
                                    ) : (
                                        <div className="space-y-3">
                                            {job.applicants.map((app) => {
                                                const applicantName =
                                                    getPublicProfileDisplayName(
                                                        app.applicant
                                                    );
                                                const appBadge =
                                                    getAppStatusBadge(app.status);
                                                const isAppBusy =
                                                    busyKey ===
                                                    `app:${app.applicationId}`;

                                                return (
                                                    <div
                                                        key={app.applicationId}
                                                        className="rounded-lg border border-[#E7E2DE] p-3.5"
                                                    >
                                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                                            <div className="flex items-start gap-3">
                                                                <UserAvatar
                                                                    name={
                                                                        applicantName
                                                                    }
                                                                    avatarUrl={
                                                                        app
                                                                            .applicant
                                                                            ?.avatar_url ??
                                                                        null
                                                                    }
                                                                    size="sm"
                                                                />
                                                                <div>
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <p className="text-sm font-semibold text-[#18181B]">
                                                                            {
                                                                                applicantName
                                                                            }
                                                                        </p>
                                                                        {app
                                                                            .applicant
                                                                            ?.username && (
                                                                            <span className="text-xs text-[#71717A]">
                                                                                @
                                                                                {
                                                                                    app
                                                                                        .applicant
                                                                                        .username
                                                                                }
                                                                            </span>
                                                                        )}
                                                                        <span
                                                                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${appBadge.className}`}
                                                                        >
                                                                            {
                                                                                appBadge.label
                                                                            }
                                                                        </span>
                                                                    </div>
                                                                    <p className="mt-0.5 text-xs text-[#71717A]">
                                                                        {app
                                                                            .applicant
                                                                            ?.city
                                                                            ? `${app.applicant.city} • `
                                                                            : ""}
                                                                        Melamar{" "}
                                                                        {formatShortDate(
                                                                            app.createdAt
                                                                        )}
                                                                        {app.acceptedAt
                                                                            ? ` • Diterima ${formatShortDate(app.acceptedAt)}`
                                                                            : ""}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            <div className="flex flex-wrap items-center gap-2">
                                                                {app.cvDownloadUrl && (
                                                                    <a
                                                                        href={
                                                                            app.cvDownloadUrl
                                                                        }
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="rounded-lg border border-[#D6CFC9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                                                    >
                                                                        Lihat CV
                                                                    </a>
                                                                )}

                                                                {app.status ===
                                                                    "pending" && (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            disabled={
                                                                                isAppBusy
                                                                            }
                                                                            onClick={() =>
                                                                                handleApplicationDecision(
                                                                                    job.id,
                                                                                    app.applicationId,
                                                                                    "accepted",
                                                                                    app.attemptCount,
                                                                                    true
                                                                                )
                                                                            }
                                                                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                                                                        >
                                                                            {isAppBusy
                                                                                ? "Memproses..."
                                                                                : "Terima & Tutup Loker"}
                                                                        </button>
                                                                        {canAcceptWithoutClosing && (
                                                                            <button
                                                                                type="button"
                                                                                disabled={
                                                                                    isAppBusy
                                                                                }
                                                                                onClick={() =>
                                                                                    handleApplicationDecision(
                                                                                        job.id,
                                                                                        app.applicationId,
                                                                                        "accepted",
                                                                                        app.attemptCount,
                                                                                        false
                                                                                    )
                                                                                }
                                                                                className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                                                                            >
                                                                                Terima Saja
                                                                            </button>
                                                                        )}
                                                                        <button
                                                                            type="button"
                                                                            disabled={
                                                                                isAppBusy
                                                                            }
                                                                            onClick={() =>
                                                                                handleApplicationDecision(
                                                                                    job.id,
                                                                                    app.applicationId,
                                                                                    "rejected",
                                                                                    app.attemptCount,
                                                                                    false
                                                                                )
                                                                            }
                                                                            className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-white px-2.5 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FDF2F2] disabled:opacity-60"
                                                                        >
                                                                            Tolak
                                                                        </button>
                                                                    </>
                                                                )}

                                                                {app.status ===
                                                                    "accepted" &&
                                                                    (app.myReview ? (
                                                                        <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                                                                            <span>
                                                                                Sudah dinilai:
                                                                            </span>
                                                                            <StarDisplay
                                                                                rating={
                                                                                    app
                                                                                        .myReview
                                                                                        .rating
                                                                                }
                                                                            />
                                                                        </div>
                                                                    ) : (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setReviewTarget(
                                                                                    {
                                                                                        applicationId:
                                                                                            app.applicationId,
                                                                                        jobTitle:
                                                                                            job.title,
                                                                                        targetName:
                                                                                            applicantName,
                                                                                        revieweeRole:
                                                                                            "worker",
                                                                                    }
                                                                                )
                                                                            }
                                                                            className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FCE8E8]"
                                                                        >
                                                                            Beri Rating Pekerja
                                                                        </button>
                                                                    ))}
                                                            </div>
                                                        </div>

                                                        {app.message && (
                                                            <p className="mt-2.5 rounded-md bg-[#FAF9F7] px-3 py-2 text-xs text-[#52525B]">
                                                                &ldquo;{app.message}&rdquo;
                                                            </p>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            <ReviewModal
                target={reviewTarget}
                onClose={() => setReviewTarget(null)}
                onSubmitted={({ applicationId, review }) => {
                    setJobs((prev) =>
                        prev.map((job) => ({
                            ...job,
                            applicants: job.applicants.map((app) =>
                                app.applicationId === applicationId
                                    ? { ...app, myReview: review }
                                    : app
                            ),
                        }))
                    );
                }}
            />
        </div>
    );
}
