"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/app/lib/format";
import { loadMidtransSnap } from "@/app/lib/payments/snap-loader";
import {
    PAYMENT_MAX_AMOUNT,
    PAYMENT_MIN_AMOUNT,
    PAYMENT_NOTE_MAX_LENGTH,
    type CreatePaymentResponse,
    type JobPaymentItem,
    type SyncPaymentResponse,
} from "@/app/lib/payments/types";
import {
    formatDigitsToRupiahInput,
    parseRupiahInput,
} from "@/app/lib/payments/ui";

export type PaymentModalTarget = {
    applicationId: string;
    jobTitle: string;
    workerName: string;
    defaultAmount: number;
    existingPending?: JobPaymentItem | null;
};

type PaymentModalProps = {
    target: PaymentModalTarget | null;
    onClose: () => void;
    onPaymentUpdated: (payment?: JobPaymentItem) => void;
};

type FallbackPaymentState = {
    orderId: string;
    redirectUrl: string;
};

export default function PaymentModal({
    target,
    onClose,
    onPaymentUpdated,
}: PaymentModalProps) {
    if (!target) return null;

    return (
        <PaymentModalContent
            key={`${target.applicationId}:${target.existingPending?.orderId ?? "new"}`}
            target={target}
            onClose={onClose}
            onPaymentUpdated={onPaymentUpdated}
        />
    );
}

function PaymentModalContent({
    target,
    onClose,
    onPaymentUpdated,
}: {
    target: PaymentModalTarget;
    onClose: () => void;
    onPaymentUpdated: (payment?: JobPaymentItem) => void;
}) {
    const router = useRouter();

    const rawInitial =
        target.existingPending?.amount ??
        (target.defaultAmount >= PAYMENT_MIN_AMOUNT
            ? target.defaultAmount
            : 100_000);
    const initialAmount = Math.min(
        Math.max(Math.round(rawInitial), PAYMENT_MIN_AMOUNT),
        PAYMENT_MAX_AMOUNT
    );

    const [amountText, setAmountText] = useState(() =>
        formatDigitsToRupiahInput(String(initialAmount))
    );
    const [note, setNote] = useState(target.existingPending?.note ?? "");
    const [phase, setPhase] = useState<"idle" | "creating" | "snap" | "syncing">(
        "idle"
    );
    const [error, setError] = useState("");
    const [fallbackPayment, setFallbackPayment] =
        useState<FallbackPaymentState | null>(null);
    const submittingRef = useRef(false);

    const isBusy = phase !== "idle";

    useEffect(() => {
        function handleKeyDown(ev: KeyboardEvent) {
            if (ev.key === "Escape" && !isBusy) {
                onClose();
            }
        }
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isBusy, onClose]);

    async function syncPaymentStatus(orderId: string): Promise<JobPaymentItem | undefined> {
        try {
            const res = await fetch("/api/payments/sync", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ orderId }),
            });
            if (res.status === 401) {
                router.replace("/login");
                return undefined;
            }
            if (!res.ok) return undefined;
            const data = (await res.json().catch(() => null)) as SyncPaymentResponse | null;
            return data?.payment;
        } catch {
            return undefined;
        }
    }

    async function finalizeAfterSnap(orderId: string, closeModal: boolean) {
        setPhase("syncing");
        const synced = await syncPaymentStatus(orderId);
        onPaymentUpdated(synced);
        submittingRef.current = false;
        setPhase("idle");
        if (closeModal) {
            onClose();
        }
    }

    async function handleFallbackSync() {
        if (!fallbackPayment || isBusy) return;
        setError("");
        setPhase("syncing");
        const synced = await syncPaymentStatus(fallbackPayment.orderId);
        onPaymentUpdated(synced);
        setPhase("idle");
        if (synced?.status === "paid") {
            onClose();
        } else {
            setError(
                "Status pembayaran sudah diperiksa. Jika pembayaran belum selesai, kamu bisa melanjutkan lewat tautan di bawah."
            );
        }
    }

    async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (isBusy || submittingRef.current) return;

        const parsedAmount = parseRupiahInput(amountText);
        if (
            !Number.isInteger(parsedAmount) ||
            parsedAmount < PAYMENT_MIN_AMOUNT ||
            parsedAmount > PAYMENT_MAX_AMOUNT
        ) {
            setError(
                `Nominal upah harus antara ${formatRupiah(PAYMENT_MIN_AMOUNT)} sampai ${formatRupiah(PAYMENT_MAX_AMOUNT)}.`
            );
            return;
        }

        const trimmedNote = note.trim();
        if (trimmedNote.length > PAYMENT_NOTE_MAX_LENGTH) {
            setError(
                `Catatan pembayaran maksimal ${PAYMENT_NOTE_MAX_LENGTH} karakter.`
            );
            return;
        }

        submittingRef.current = true;
        setError("");
        setFallbackPayment(null);
        setPhase("creating");

        let created: CreatePaymentResponse;
        try {
            const res = await fetch("/api/payments/create", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    applicationId: target.applicationId,
                    amount: parsedAmount,
                    note: trimmedNote || null,
                }),
            });

            if (res.status === 401) {
                submittingRef.current = false;
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (data.code === "ALREADY_PAID") {
                    onPaymentUpdated();
                }
                setError(
                    data.error ?? "Gagal memulai transaksi pembayaran."
                );
                submittingRef.current = false;
                setPhase("idle");
                return;
            }

            created = data as CreatePaymentResponse;
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            submittingRef.current = false;
            setPhase("idle");
            return;
        }

        onPaymentUpdated(created.payment);
        setPhase("snap");

        try {
            const snap = await loadMidtransSnap(
                created.snapScriptUrl,
                created.clientKey
            );

            snap.pay(created.snapToken, {
                onSuccess: () => {
                    void finalizeAfterSnap(created.payment.orderId, true);
                },
                onPending: () => {
                    void finalizeAfterSnap(created.payment.orderId, true);
                },
                onError: () => {
                    setError(
                        "Pembayaran tidak dapat diproses. Silakan coba lagi atau lanjutkan melalui halaman pembayaran langsung."
                    );
                    if (created.redirectUrl) {
                        setFallbackPayment({
                            orderId: created.payment.orderId,
                            redirectUrl: created.redirectUrl,
                        });
                    }
                    void finalizeAfterSnap(created.payment.orderId, false);
                },
                onClose: () => {
                    void finalizeAfterSnap(created.payment.orderId, true);
                },
            });
        } catch {
            submittingRef.current = false;
            setPhase("idle");
            if (created.redirectUrl) {
                setFallbackPayment({
                    orderId: created.payment.orderId,
                    redirectUrl: created.redirectUrl,
                });
                const opened = window.open(
                    created.redirectUrl,
                    "_blank",
                    "noopener,noreferrer"
                );
                setError(
                    opened
                        ? "Jendela popup Midtrans dialihkan ke tab baru. Setelah selesai membayar, klik Cek Status Pembayaran."
                        : "Popup Midtrans diblokir browser. Klik tombol di bawah untuk membuka halaman pembayaran Midtrans."
                );
            } else {
                setError(
                    "Gagal membuka jendela pembayaran Midtrans. Silakan coba lagi."
                );
            }
        }
    }

    const parsedPreview = parseRupiahInput(amountText);
    const isAmountOutOfRange =
        amountText.length > 0 &&
        (!Number.isInteger(parsedPreview) ||
            parsedPreview < PAYMENT_MIN_AMOUNT ||
            parsedPreview > PAYMENT_MAX_AMOUNT);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-modal-title"
            onClick={(ev) => {
                if (ev.target === ev.currentTarget && !isBusy) {
                    onClose();
                }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
            <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-xl">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3
                            id="payment-modal-title"
                            className="font-serif text-lg font-bold text-[#18181B]"
                        >
                            Bayar Upah Pekerja
                        </h3>
                        <p className="mt-1 text-xs text-[#71717A]">
                            Untuk{" "}
                            <span className="font-medium text-[#18181B]">
                                {target.workerName}
                            </span>
                        </p>
                        <p className="mt-0.5 text-xs text-[#71717A]">
                            Pekerjaan: {target.jobTitle}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isBusy}
                        className="text-xs text-[#71717A] hover:text-[#52525B] disabled:opacity-50"
                    >
                        Tutup
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                    <div className="space-y-1.5">
                        <label
                            htmlFor="payment-amount"
                            className="block text-xs font-medium text-[#52525B]"
                        >
                            Nominal Upah
                        </label>
                        <div className="flex items-center rounded-lg border border-[#D6CFC9] bg-white px-3 py-2 focus-within:border-[#C81E1E]">
                            <span className="mr-2 text-sm font-semibold text-[#52525B]">
                                Rp
                            </span>
                            <input
                                id="payment-amount"
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                disabled={isBusy}
                                value={amountText}
                                onChange={(e) => {
                                    setAmountText(
                                        formatDigitsToRupiahInput(e.target.value)
                                    );
                                    if (error) setError("");
                                }}
                                placeholder="100.000"
                                className="w-full bg-transparent text-sm font-semibold text-[#18181B] focus:outline-none disabled:opacity-60"
                            />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#71717A]">
                            <span>
                                {formatRupiah(PAYMENT_MIN_AMOUNT)} –{" "}
                                {formatRupiah(PAYMENT_MAX_AMOUNT)}
                            </span>
                            {Number.isInteger(parsedPreview) &&
                                parsedPreview > 0 && (
                                    <span
                                        className={
                                            isAmountOutOfRange
                                                ? "font-medium text-[#C81E1E]"
                                                : "font-medium text-[#52525B]"
                                        }
                                    >
                                        {formatRupiah(parsedPreview)}
                                    </span>
                                )}
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label
                                htmlFor="payment-note"
                                className="block text-xs font-medium text-[#52525B]"
                            >
                                Catatan Pembayaran (opsional)
                            </label>
                            <span className="text-[11px] text-[#71717A]">
                                {note.length}/{PAYMENT_NOTE_MAX_LENGTH}
                            </span>
                        </div>
                        <textarea
                            id="payment-note"
                            rows={2}
                            maxLength={PAYMENT_NOTE_MAX_LENGTH}
                            disabled={isBusy}
                            value={note}
                            onChange={(e) => {
                                setNote(e.target.value);
                                if (error) setError("");
                            }}
                            placeholder="Misal: Upah shift harian tanggal 18 Des"
                            className="w-full rounded-lg border border-[#D6CFC9] px-3 py-2 text-sm text-[#18181B] focus:border-[#C81E1E] focus:outline-none disabled:opacity-60"
                        />
                    </div>

                    <div className="rounded-lg border border-[#E7E2DE] bg-[#FAF8F6] px-3.5 py-2.5 text-xs leading-relaxed text-[#52525B]">
                        Pembayaran diproses melalui{" "}
                        <span className="font-semibold text-[#18181B]">
                            Midtrans
                        </span>
                        . Mendukung QRIS, Transfer Bank / Virtual Account, dan
                        E-Wallet.
                    </div>

                    {phase === "snap" && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                            Jendela pembayaran Midtrans sedang terbuka. Selesaikan
                            pembayaran di sana.
                        </div>
                    )}

                    {phase === "syncing" && (
                        <div className="rounded-lg border border-[#E7E2DE] bg-[#FAF8F6] px-3.5 py-2.5 text-xs text-[#52525B]">
                            Memperbarui status pembayaran...
                        </div>
                    )}

                    {error && (
                        <div
                            role="alert"
                            className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3.5 py-2.5 text-xs text-[#C81E1E]"
                        >
                            {error}
                        </div>
                    )}

                    {fallbackPayment && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E7E2DE] bg-[#FAF8F6] p-3">
                            <a
                                href={fallbackPayment.redirectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg bg-[#C81E1E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A31616]"
                            >
                                Buka Halaman Midtrans
                            </a>
                            <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                    void handleFallbackSync();
                                }}
                                className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                            >
                                Cek Status Pembayaran
                            </button>
                        </div>
                    )}

                    <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-3">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isBusy}
                            className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            disabled={isBusy}
                            className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                        >
                            {phase === "creating"
                                ? "Menyiapkan..."
                                : phase === "snap"
                                  ? "Menunggu Pembayaran..."
                                  : phase === "syncing"
                                    ? "Memeriksa Status..."
                                    : "Lanjut ke Pembayaran"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
