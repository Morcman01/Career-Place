"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    formatRupiah,
    formatSalaryRange,
    formatShortDate,
} from "@/app/lib/format";
import { getJobTypeLabel } from "@/app/lib/jobs/constants";
import type {
    JobPaymentItem,
    PaymentsListResponse,
    SyncPaymentResponse,
} from "@/app/lib/payments/types";
import {
    buildPaymentsByApplication,
    getPaymentMethodLabel,
    getPaymentStatusBadge,
} from "@/app/lib/payments/ui";

type ApplicationStatus =
    | "pending"
    | "accepted"
    | "rejected"
    | "withdrawn";

type ApplicationItem = {
    id: string;
    jobId: string;
    status: ApplicationStatus;
    message: string | null;
    createdAt: string;
    updatedAt: string;
    acceptedAt: string | null;
    withdrawnAt: string | null;
    attemptCount: number;
    maxAttempts: number;
    remainingAttempts: number;
    canWithdraw: boolean;
    canReapply: boolean;
    isFinalAttempt: boolean;
    job: {
        id: string;
        title: string;
        city: string | null;
        province: string | null;
        status: string;
        job_type: string | null;
        salary_min: number | null;
        salary_max: number | null;
        salary_period: string | null;
        is_urgent: boolean;
    } | null;
};

const STATUS_FILTERS = [
    { value: "all", label: "Semua" },
    { value: "pending", label: "Menunggu" },
    { value: "accepted", label: "Diterima" },
    { value: "rejected", label: "Ditolak" },
    { value: "withdrawn", label: "Dibatalkan" },
] as const;

type StatusFilter =
    (typeof STATUS_FILTERS)[number]["value"];

const STATUS_BADGES: Record<
    ApplicationStatus,
    { label: string; className: string }
> = {
    pending: {
        label: "Menunggu",
        className: "bg-amber-100 text-amber-800",
    },
    accepted: {
        label: "Diterima",
        className: "bg-emerald-100 text-emerald-700",
    },
    rejected: {
        label: "Ditolak",
        className: "bg-red-100 text-[#C81E1E]",
    },
    withdrawn: {
        label: "Dibatalkan",
        className: "bg-gray-200 text-[#52525B]",
    },
};

// =====================================================
// CUSTOM MODAL PEMBATALAN LAMARAN
// =====================================================

type WithdrawModalProps = {
    application: ApplicationItem;
    isSubmitting: boolean;
    onClose: () => void;
    onConfirm: () => Promise<void>;
};

function WithdrawModal({
    application,
    isSubmitting,
    onClose,
    onConfirm,
}: WithdrawModalProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const cancelButtonRef = useRef<HTMLButtonElement>(null);
    const submittingRef = useRef(false);

    const [countdown, setCountdown] = useState(3);

    const isFinalAttempt = application.isFinalAttempt;

    const job = application.job;

    const location = [job?.city, job?.province]
        .filter(Boolean)
        .join(", ");

    // Membuka modal dan menjalankan countdown 3 detik.

    useEffect(() => {
        const dialog = dialogRef.current;

        if (!dialog) return;

        dialog.showModal();

        cancelButtonRef.current?.focus();

        const deadline = performance.now() + 3000;

        const timer = window.setInterval(() => {
            const remaining = Math.max(
                0,
                Math.ceil(
                    (deadline - performance.now()) / 1000
                )
            );

            setCountdown(remaining);

            if (remaining === 0) {
                window.clearInterval(timer);
            }
        }, 100);

        return () => {
            window.clearInterval(timer);

            if (dialog.open) {
                dialog.close();
            }
        };
    }, []);

    function handleClose() {
        if (isSubmitting || submittingRef.current) {
            return;
        }

        onClose();
    }

    async function handleConfirm() {
        if (
            countdown > 0 ||
            isSubmitting ||
            submittingRef.current
        ) {
            return;
        }

        submittingRef.current = true;

        try {
            await onConfirm();
        } finally {
            submittingRef.current = false;
        }
    }

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="withdraw-modal-title"
            aria-describedby="withdraw-modal-description"
            aria-modal="true"
            onCancel={(event) => {
                event.preventDefault();
                handleClose();
            }}
            className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-[#E7E2DE] bg-white p-0 text-[#18181B] shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
        >
            <div className="p-6 sm:p-7">

                {/* Ikon peringatan */}

                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FDE8E8] text-[#C81E1E]">
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="32"
                        height="32"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                        <line
                            x1="12"
                            y1="9"
                            x2="12"
                            y2="13"
                        />
                        <line
                            x1="12"
                            y1="17"
                            x2="12.01"
                            y2="17"
                        />
                    </svg>
                </div>

                {/* Judul modal */}

                <h2
                    id="withdraw-modal-title"
                    className="mt-4 text-center text-xl font-bold text-[#18181B]"
                >
                    Batalkan Lamaran?
                </h2>

                <p
                    id="withdraw-modal-description"
                    className="mt-2 text-center text-sm leading-relaxed text-[#71717A]"
                >
                    Apakah kamu yakin ingin membatalkan
                    lamaran untuk pekerjaan berikut?
                </p>

                {/* Informasi lowongan */}

                <div className="mt-5 rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-4">
                    <h3 className="font-semibold text-[#18181B]">
                        {job?.title ??
                            "Lowongan tidak tersedia"}
                    </h3>

                    {location && (
                        <p className="mt-1 text-xs text-[#71717A]">
                            {location}
                        </p>
                    )}

                    {job?.job_type && (
                        <p className="mt-1 text-xs text-[#71717A]">
                            {getJobTypeLabel(job.job_type)}
                        </p>
                    )}

                    <div className="mt-3 flex items-center justify-between border-t border-[#E7E2DE] pt-3 text-xs text-[#52525B]">
                        <span>Percobaan melamar</span>

                        <span className="font-semibold">
                            {application.attemptCount}
                            {" / "}
                            {application.maxAttempts}
                        </span>
                    </div>
                </div>

                {/* Peringatan sesuai percobaan */}

                <div
                    className={`mt-4 rounded-xl border p-4 ${
                        isFinalAttempt
                            ? "border-red-200 bg-[#FDF2F2] text-[#C81E1E]"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                    }`}
                >
                    <p className="text-sm font-semibold">
                        {isFinalAttempt
                            ? "Peringatan: Pembatalan Permanen"
                            : "Perhatian!"}
                    </p>

                    <p className="mt-1.5 text-xs leading-relaxed">
                        {isFinalAttempt
                            ? "Ini adalah kesempatan melamar terakhir. Jika kamu membatalkan lamaran ini, kamu tidak akan dapat melamar kembali pada lowongan yang sama."
                            : "Jika kamu membatalkan lamaran ini, kamu hanya memiliki satu kesempatan untuk melamar kembali pada lowongan yang sama, selama lowongan masih tersedia."}
                    </p>
                </div>

                {/* Countdown */}

                <div className="mt-5 min-h-10">
                    <p
                        aria-live="polite"
                        className="text-center text-xs text-[#71717A]"
                    >
                        {isSubmitting
                            ? "Sedang membatalkan lamaran..."
                            : countdown > 0
                              ? `Baca peringatan terlebih dahulu (${countdown} detik).`
                              : "Pastikan keputusanmu sudah benar."}
                    </p>

                    <div
                        className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E7E2DE]"
                        aria-hidden="true"
                    >
                        <div
                            className="h-full rounded-full bg-[#C81E1E] transition-all duration-700 ease-linear"
                            style={{
                                width: `${
                                    ((3 - countdown) / 3) * 100
                                }%`,
                            }}
                        />
                    </div>
                </div>

                {/* Tombol aksi */}

                <div className="mt-4 flex gap-3">
                    <button
                        ref={cancelButtonRef}
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleClose}
                        className="flex-1 rounded-xl border border-[#D6CFC9] bg-white px-4 py-3 text-sm font-medium text-[#52525B] transition-colors hover:bg-[#FAF9F7] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        Kembali
                    </button>

                    <button
                        type="button"
                        disabled={
                            countdown > 0 || isSubmitting
                        }
                        onClick={() => {
                            void handleConfirm();
                        }}
                        className={`flex-[1.8] rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
                            countdown > 0 || isSubmitting
                                ? "cursor-not-allowed bg-gray-200 text-gray-500"
                                : "bg-[#C81E1E] text-white hover:bg-[#A31616]"
                        }`}
                    >
                        {isSubmitting
                            ? "Memproses..."
                            : countdown > 0
                              ? `Batalkan Lamaran (${countdown}s)`
                              : "Ya, Batalkan Lamaran"}
                    </button>
                </div>
            </div>
        </dialog>
    );
}

// =====================================================
// HALAMAN LAMARAN SAYA
// =====================================================

export default function MyApplicationsSection() {
    const router = useRouter();

    const [applications, setApplications] = useState<
        ApplicationItem[]
    >([]);

    const [filter, setFilter] =
        useState<StatusFilter>("all");

    const [reloadCounter, setReloadCounter] = useState(0);
    const [loadedKey, setLoadedKey] = useState("");
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [success, setSuccess] = useState("");
    const [busyId, setBusyId] = useState<string | null>(null);
    const [payments, setPayments] = useState<JobPaymentItem[]>([]);
    const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);

    // Lamaran yang sedang dikonfirmasi.

    const [withdrawTarget, setWithdrawTarget] =
        useState<ApplicationItem | null>(null);

    const requestKey = `${filter}:${reloadCounter}`;
    const loading = loadedKey !== requestKey;
    const paymentsByApp = useMemo(
        () => buildPaymentsByApplication(payments),
        [payments]
    );

    // =================================================
    // 1. Mengambil daftar lamaran
    // =================================================

    useEffect(() => {
        const controller = new AbortController();

        const url =
            filter === "all"
                ? "/api/my-applications"
                : `/api/my-applications?status=${filter}`;

        fetch(url, {
            signal: controller.signal,
            cache: "no-store",
        })
            .then(async (res) => {
                if (res.status === 401) {
                    router.replace("/login");
                    return;
                }

                const data = await res.json().catch(() => ({}));

                if (controller.signal.aborted) return;

                if (!res.ok) {
                    setError(
                        data.error ??
                            "Gagal memuat daftar lamaran."
                    );

                    setLoadedKey(requestKey);
                    return;
                }

                setApplications(
                    Array.isArray(data.applications)
                        ? data.applications
                        : []
                );

                setError("");
                setLoadedKey(requestKey);
            })
            .catch(() => {
                if (controller.signal.aborted) return;

                setError(
                    "Terjadi kesalahan jaringan saat memuat lamaran."
                );

                setLoadedKey(requestKey);
            });

        return () => controller.abort();
    }, [filter, requestKey, router]);

    useEffect(() => {
        const controller = new AbortController();

        fetch("/api/payments?role=worker", {
            signal: controller.signal,
            cache: "no-store",
        })
            .then(async (res) => {
                if (!res.ok) return;

                const data = (await res
                    .json()
                    .catch(() => null)) as PaymentsListResponse | null;

                if (!data || controller.signal.aborted) return;

                setPayments(
                    Array.isArray(data.payments) ? data.payments : []
                );
            })
            .catch(() => {
                // Abaikan agar daftar lamaran tetap tampil normal
            });

        return () => controller.abort();
    }, [reloadCounter]);

    async function handleSyncPayment(orderId: string) {
        if (syncingOrderId) return;

        setSyncingOrderId(orderId);
        setActionError("");
        setSuccess("");

        try {
            const res = await fetch("/api/payments/sync", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ orderId }),
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = (await res.json().catch(() => ({}))) as Partial<
                SyncPaymentResponse
            > & { error?: string };

            if (!res.ok || !data.payment) {
                setActionError(
                    data.error ?? "Gagal memperbarui status pembayaran."
                );
                return;
            }

            const updated = data.payment;
            setPayments((prev) => {
                const exists = prev.some((item) => item.id === updated.id);
                if (!exists) return [updated, ...prev];
                return prev.map((item) =>
                    item.id === updated.id ? updated : item
                );
            });

            if (updated.status === "paid") {
                setSuccess(
                    `Status pembayaran diperbarui: upah ${formatRupiah(updated.amount)} sudah lunas.`
                );
            } else if (
                updated.status === "failed" ||
                updated.status === "expired"
            ) {
                const statusBadge = getPaymentStatusBadge(updated.status);
                setActionError(
                    `Status pembayaran diperbarui: ${statusBadge.label}.`
                );
            } else if (!data.synced) {
                setSuccess(
                    "Pembayaran masih menunggu penyelesaian dari pemberi kerja."
                );
            } else {
                const statusBadge = getPaymentStatusBadge(updated.status);
                setSuccess(
                    `Status pembayaran diperbarui: ${statusBadge.label}.`
                );
            }
        } catch {
            setActionError(
                "Terjadi kesalahan jaringan saat memperbarui status pembayaran."
            );
        } finally {
            setSyncingOrderId(null);
        }
    }

    // =================================================
    // 2. Membuka modal pembatalan
    // =================================================

    function openWithdrawModal(
        application: ApplicationItem
    ) {
        if (busyId || !application.canWithdraw) return;

        setWithdrawTarget(application);
    }

    function closeWithdrawModal() {
        if (busyId) return;

        setWithdrawTarget(null);
    }

    // =================================================
    // 3. Membatalkan lamaran setelah dikonfirmasi
    // =================================================

    async function handleWithdraw(
        application: ApplicationItem
    ) {
        if (busyId || !application.canWithdraw) return;

        setBusyId(application.id);
        setActionError("");
        setSuccess("");

        try {
            const res = await fetch(
                `/api/my-applications/${application.id}`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        action: "withdraw",
                        expectedAttempt: application.attemptCount,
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
                    data.error ?? "Gagal membatalkan lamaran."
                );

                if (res.status === 409) {
                    setReloadCounter((prev) => prev + 1);
                }

                return;
            }

            setSuccess(
                data.canReapply
                    ? "Lamaran berhasil dibatalkan. Kamu masih memiliki satu kesempatan melamar kembali, jika lowongan masih tersedia."
                    : "Lamaran berhasil dibatalkan. Kesempatan melamar lowongan ini telah habis."
            );

            setReloadCounter((prev) => prev + 1);
        } catch {
            setActionError(
                "Terjadi kesalahan jaringan. Periksa kembali status lamaranmu."
            );

            setReloadCounter((prev) => prev + 1);
        } finally {
            setBusyId(null);
            setWithdrawTarget(null);
        }
    }

    // =================================================
    // 4. Tampilan halaman
    // =================================================

    return (
        <div className="space-y-6">

            {/* Header */}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-[#18181B]">
                        Lamaran Saya
                    </h2>

                    <p className="mt-0.5 text-sm text-[#52525B]">
                        Pantau dan kelola seluruh lamaran pekerjaanmu.
                    </p>
                </div>

                <button
                    type="button"
                    disabled={loading || busyId !== null}
                    onClick={() =>
                        setReloadCounter((prev) => prev + 1)
                    }
                    className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                >
                    Muat Ulang
                </button>
            </div>

            {/* Filter */}

            <div className="flex flex-wrap gap-2">
                {STATUS_FILTERS.map((item) => (
                    <button
                        key={item.value}
                        type="button"
                        aria-pressed={filter === item.value}
                        onClick={() => {
                            setFilter(item.value);
                            setActionError("");
                            setSuccess("");
                        }}
                        className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                            filter === item.value
                                ? "bg-[#C81E1E] text-white"
                                : "border border-[#E7E2DE] bg-white text-[#52525B] hover:bg-[#FAF9F7]"
                        }`}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            {/* Notifikasi */}

            {actionError && (
                <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-[#FDF2F2] p-3.5 text-sm text-[#C81E1E]"
                >
                    {actionError}
                </div>
            )}

            {success && (
                <div
                    role="status"
                    className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700"
                >
                    {success}
                </div>
            )}

            {/* Loading */}

            {loading ? (
                <div className="space-y-4">
                    {[1, 2, 3].map((item) => (
                        <div
                            key={item}
                            className="h-40 animate-pulse rounded-xl border border-[#E7E2DE] bg-white"
                        />
                    ))}
                </div>
            ) : error ? (

                /* Error */

                <div className="rounded-xl border border-red-200 bg-[#FDF2F2] p-6 text-center">
                    <p className="text-sm text-[#C81E1E]">
                        {error}
                    </p>

                    <button
                        type="button"
                        onClick={() =>
                            setReloadCounter((prev) => prev + 1)
                        }
                        className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm text-[#C81E1E]"
                    >
                        Coba Lagi
                    </button>
                </div>
            ) : applications.length === 0 ? (

                /* Empty state */

                <div className="rounded-xl border border-[#E7E2DE] bg-white p-10 text-center">
                    <p className="font-semibold text-[#18181B]">
                        Belum ada lamaran
                    </p>

                    <p className="mt-2 text-sm text-[#71717A]">
                        Tidak ada lamaran pada kategori ini.
                    </p>
                </div>
            ) : (

                /* Daftar lamaran */

                <div className="space-y-4">
                    {applications.map((application) => {
                        const job = application.job;

                        const badge =
                            STATUS_BADGES[application.status];

                        const isBusy =
                            busyId === application.id;

                        const payment =
                            paymentsByApp[application.id] ?? null;

                        const paymentBadge = getPaymentStatusBadge(
                            payment?.status
                        );

                        const paymentMethodLabel = getPaymentMethodLabel(
                            payment?.paymentType
                        );

                        const isSyncingThisPayment =
                            payment !== null &&
                            syncingOrderId === payment.orderId;

                        return (
                            <article
                                key={application.id}
                                className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm"
                            >
                                {/* Informasi lowongan */}

                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <h3 className="text-lg font-semibold text-[#18181B]">
                                            {job?.title ??
                                                "Lowongan tidak tersedia"}
                                        </h3>

                                        {job && (
                                            <p className="mt-1 text-sm text-[#71717A]">
                                                {[
                                                    job.city,
                                                    job.province,
                                                ]
                                                    .filter(Boolean)
                                                    .join(", ")}
                                            </p>
                                        )}
                                    </div>

                                    <span
                                        className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}
                                    >
                                        {badge.label}
                                    </span>
                                </div>

                                {job && (
                                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                                        {job.job_type && (
                                            <span className="rounded bg-[#F4F2EE] px-2.5 py-1 text-[#52525B]">
                                                {getJobTypeLabel(
                                                    job.job_type
                                                )}
                                            </span>
                                        )}

                                        <span className="rounded bg-[#FDF2F2] px-2.5 py-1 font-medium text-[#C81E1E]">
                                            {formatSalaryRange(
                                                job.salary_min,
                                                job.salary_max,
                                                job.salary_period
                                            )}
                                        </span>
                                    </div>
                                )}

                                {/* Detail lamaran */}

                                <div className="mt-4 grid gap-2 rounded-lg bg-[#FAF9F7] p-3.5 text-xs text-[#52525B] sm:grid-cols-2">
                                    <p>
                                        Melamar pertama kali:{" "}
                                        <strong>
                                            {formatShortDate(
                                                application.createdAt
                                            )}
                                        </strong>
                                    </p>

                                    <p>
                                        Percobaan melamar:{" "}
                                        <strong>
                                            {application.attemptCount}
                                            {" / "}
                                            {application.maxAttempts}
                                        </strong>
                                    </p>

                                    {application.acceptedAt && (
                                        <p>
                                            Diterima:{" "}
                                            <strong>
                                                {formatShortDate(
                                                    application.acceptedAt
                                                )}
                                            </strong>
                                        </p>
                                    )}

                                    {application.withdrawnAt && (
                                        <p>
                                            Pembatalan terakhir:{" "}
                                            <strong>
                                                {formatShortDate(
                                                    application.withdrawnAt
                                                )}
                                            </strong>
                                        </p>
                                    )}
                                </div>

                                {application.message && (
                                    <p className="mt-3 rounded-lg border border-[#E7E2DE] p-3 text-sm text-[#52525B]">
                                        {application.message}
                                    </p>
                                )}

                                {application.status === "accepted" && (
                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E2DE] bg-[#FAF8F6] px-3.5 py-3">
                                        <div className="space-y-1">
                                            <p className="text-[11px] font-medium text-[#71717A]">
                                                Pembayaran Upah
                                            </p>
                                            <div className="flex flex-wrap items-center gap-2">
                                                {payment?.status === "paid" ? (
                                                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                                        Upah Lunas ·{" "}
                                                        {formatRupiah(
                                                            payment.amount
                                                        )}
                                                    </span>
                                                ) : (
                                                    <span
                                                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${paymentBadge.className}`}
                                                    >
                                                        {paymentBadge.label}
                                                    </span>
                                                )}

                                                {payment &&
                                                    payment.status !==
                                                        "paid" && (
                                                        <span className="text-xs font-semibold text-[#18181B]">
                                                            {formatRupiah(
                                                                payment.amount
                                                            )}
                                                        </span>
                                                    )}
                                            </div>

                                            {payment?.status === "paid" ? (
                                                <p className="text-xs text-[#52525B]">
                                                    {[
                                                        paymentMethodLabel,
                                                        formatShortDate(
                                                            payment.paidAt ??
                                                                payment.updatedAt
                                                        ),
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" · ")}
                                                    {payment.note
                                                        ? ` — ${payment.note}`
                                                        : ""}
                                                </p>
                                            ) : payment?.note ? (
                                                <p className="text-xs text-[#71717A]">
                                                    {payment.note}
                                                </p>
                                            ) : !payment ? (
                                                <p className="text-xs text-[#71717A]">
                                                    Menunggu pemberi kerja
                                                    memproses pembayaran upah.
                                                </p>
                                            ) : null}
                                        </div>

                                        {payment?.status === "pending" && (
                                            <button
                                                type="button"
                                                disabled={
                                                    syncingOrderId !== null
                                                }
                                                onClick={() => {
                                                    void handleSyncPayment(
                                                        payment.orderId
                                                    );
                                                }}
                                                className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                                            >
                                                {isSyncingThisPayment
                                                    ? "Memeriksa..."
                                                    : "Perbarui Status"}
                                            </button>
                                        )}
                                    </div>
                                )}

                                {/* Peringatan kesempatan terakhir */}

                                {application.status === "pending" &&
                                    application.isFinalAttempt && (
                                        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                                            Ini adalah kesempatan melamar terakhir.
                                            Jika dibatalkan, kamu tidak dapat
                                            melamar lowongan ini lagi.
                                        </div>
                                    )}

                                {/* Informasi lamaran dibatalkan */}

                                {application.status === "withdrawn" && (
                                    <div
                                        className={`mt-3 rounded-lg p-3 text-xs ${
                                            application.remainingAttempts > 0
                                                ? "bg-[#FAF9F7] text-[#52525B]"
                                                : "bg-[#FDF2F2] text-[#C81E1E]"
                                        }`}
                                    >
                                        {application.remainingAttempts === 0
                                            ? "Kesempatan melamar lowongan ini telah habis."
                                            : application.canReapply
                                              ? "Kamu masih memiliki satu kesempatan melamar kembali."
                                              : "Kamu masih memiliki satu kesempatan, tetapi lowongan sedang tidak tersedia."}
                                    </div>
                                )}

                                {/* Tombol aksi */}

                                <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-[#E7E2DE] pt-4">
                                    {job && (
                                        <Link
                                            href={`/jobs/${application.jobId}`}
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                        >
                                            Lihat Lowongan
                                        </Link>
                                    )}

                                    {application.canWithdraw && (
                                        <button
                                            type="button"
                                            disabled={busyId !== null}
                                            onClick={() =>
                                                openWithdrawModal(
                                                    application
                                                )
                                            }
                                            className="rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-medium text-[#C81E1E] hover:bg-[#FDF2F2] disabled:opacity-60"
                                        >
                                            {isBusy
                                                ? "Memproses..."
                                                : "Batalkan Lamaran"}
                                        </button>
                                    )}

                                    {application.canReapply && (
                                        <Link
                                            href={`/jobs/${application.jobId}`}
                                            className="rounded-lg bg-[#C81E1E] px-4 py-2 text-xs font-medium text-white hover:bg-[#A31616]"
                                        >
                                            Lamar Kembali
                                        </Link>
                                    )}

                                    {application.status === "withdrawn" &&
                                        application.remainingAttempts === 0 && (
                                            <button
                                                type="button"
                                                disabled
                                                className="cursor-not-allowed rounded-lg bg-gray-100 px-4 py-2 text-xs font-medium text-gray-500"
                                            >
                                                Kesempatan Habis
                                            </button>
                                        )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {/* Custom modal konfirmasi pembatalan */}

            {withdrawTarget && (
                <WithdrawModal
                    key={withdrawTarget.id}
                    application={withdrawTarget}
                    isSubmitting={busyId !== null}
                    onClose={closeWithdrawModal}
                    onConfirm={() =>
                        handleWithdraw(withdrawTarget)
                    }
                />
            )}
        </div>
    );
}