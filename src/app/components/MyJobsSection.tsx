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
            className: "bg-gray-200 text-gray-800",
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
        className: "bg-gray-100 text-gray-700",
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
            className: "bg-red-100 text-red-700",
        };
    }
    return {
        label: "Menunggu",
        className: "bg-amber-100 text-amber-800",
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
                    body: JSON.stringify({ status, closeJob }),
                }
            );
            if (res.status === 401) {
                router.replace("/login");
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setActionError(data.error ?? "Gagal memperbarui lamaran.");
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
                    <h2 className="text-xl font-bold text-gray-900">
                        Loker-Ku
                    </h2>
                    <p className="mt-0.5 text-sm text-gray-600">
                        Pantau lowongan yang kamu buat, status saat ini, dan kelola daftar pelamar.
                    </p>
                </div>
                <Link
                    href="/jobs/create"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                    Buat Lowongan
                </Link>
            </div>

            {actionError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
                    {actionError}
                </div>
            )}

            {loading ? (
                <div className="space-y-4">
                    <div className="h-56 animate-pulse rounded-xl border border-gray-200 bg-white" />
                    <div className="h-56 animate-pulse rounded-xl border border-gray-200 bg-white" />
                </div>
            ) : error ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
                    <p className="text-sm text-red-700">{error}</p>
                    <button
                        type="button"
                        onClick={() => setReloadCounter((prev) => prev + 1)}
                        className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100"
                    >
                        Coba Lagi
                    </button>
                </div>
            ) : jobs.length === 0 ? (
                <div className="rounded-xl border border-gray-200 bg-white p-10 text-center">
                    <p className="font-medium text-gray-900">
                        Kamu belum membuat lowongan kerja
                    </p>
                    <p className="mt-1 text-sm text-gray-500">
                        Buat lowongan pertamamu untuk mulai menerima pelamar.
                    </p>
                    <Link
                        href="/jobs/create"
                        className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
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
                                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
                            >
                                {/* Job Header */}
                                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
                                    <div className="space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="text-lg font-semibold text-gray-900">
                                                {job.title}
                                            </h3>
                                            <span
                                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadge.className}`}
                                            >
                                                {statusBadge.label}
                                            </span>
                                            {job.isUrgent && (
                                                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                                                    Urgent
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            {job.category && (
                                                <span className="rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
                                                    {job.category.name}
                                                </span>
                                            )}
                                            <span className="rounded bg-gray-100 px-2 py-0.5 font-medium text-gray-700">
                                                {getJobTypeLabel(job.jobType)}
                                            </span>
                                            <span className="text-gray-500">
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
                                        className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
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
                                    <p className="text-sm text-gray-700 whitespace-pre-line">
                                        {job.description}
                                    </p>

                                    <dl className="grid grid-cols-1 gap-3 rounded-lg bg-gray-50 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                                        <div>
                                            <dt className="font-medium text-gray-500">
                                                Gaji
                                            </dt>
                                            <dd className="mt-0.5 font-semibold text-gray-900">
                                                {formatSalaryRange(
                                                    job.salaryMin,
                                                    job.salaryMax,
                                                    job.salaryPeriod
                                                )}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-gray-500">
                                                Lokasi
                                            </dt>
                                            <dd className="mt-0.5 text-gray-900">
                                                {job.city}, {job.province}
                                                {job.address
                                                    ? ` — ${job.address}`
                                                    : ""}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-gray-500">
                                                Kebutuhan Pekerja
                                            </dt>
                                            <dd className="mt-0.5 text-gray-900">
                                                {job.acceptedCount} /{" "}
                                                {job.workersNeeded} diterima
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-gray-500">
                                                Tanggal Mulai
                                            </dt>
                                            <dd className="mt-0.5 text-gray-900">
                                                {formatShortDate(job.startDate)}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-gray-500">
                                                Berlaku Hingga
                                            </dt>
                                            <dd className="mt-0.5 text-gray-900">
                                                {formatShortDate(job.expiresAt)}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-gray-500">
                                                Status Saat Ini
                                            </dt>
                                            <dd className="mt-0.5 font-medium text-gray-900">
                                                {statusBadge.label}
                                            </dd>
                                        </div>
                                    </dl>
                                </div>

                                {/* Applicants List */}
                                <div className="mt-5 border-t border-gray-100 pt-4">
                                    <div className="mb-3 flex items-center justify-between">
                                        <h4 className="text-sm font-semibold text-gray-900">
                                            Daftar Pelamar ({job.applicants.length})
                                        </h4>
                                    </div>

                                    {job.applicants.length === 0 ? (
                                        <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 p-4 text-center text-xs text-gray-500">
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
                                                        className="rounded-lg border border-gray-200 p-3.5"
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
                                                                        <p className="text-sm font-semibold text-gray-900">
                                                                            {
                                                                                applicantName
                                                                            }
                                                                        </p>
                                                                        {app
                                                                            .applicant
                                                                            ?.username && (
                                                                            <span className="text-xs text-gray-500">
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
                                                                    <p className="mt-0.5 text-xs text-gray-500">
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
                                                                        className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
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
                                                                                    false
                                                                                )
                                                                            }
                                                                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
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
                                                                            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                                                                        >
                                                                            Beri Rating Pekerja
                                                                        </button>
                                                                    ))}
                                                            </div>
                                                        </div>

                                                        {app.message && (
                                                            <p className="mt-2.5 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700">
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
