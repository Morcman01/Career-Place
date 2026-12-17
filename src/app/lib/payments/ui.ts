import type { JobPaymentItem, PaymentStatus } from "@/app/lib/payments/types";

const PAYMENT_METHOD_LABELS: Record<string, string> = {
    qris: "QRIS",
    gopay: "GoPay",
    shopeepay: "ShopeePay",
    bank_transfer: "Transfer Bank",
    echannel: "Mandiri Bill",
    permata: "Permata VA",
    bca_klikpay: "BCA KlikPay",
    cimb_clicks: "CIMB Clicks",
    danamon_online: "Danamon Online",
    cstore: "Minimarket",
    credit_card: "Kartu Kredit",
    akulaku: "Akulaku",
    kredivo: "Kredivo",
};

export function getPaymentStatusBadge(
    status: PaymentStatus | null | undefined
): { label: string; className: string } {
    switch (status) {
        case "paid":
            return {
                label: "Upah Lunas",
                className: "bg-emerald-100 text-emerald-700",
            };
        case "pending":
            return {
                label: "Menunggu Pembayaran",
                className: "bg-amber-100 text-amber-800",
            };
        case "expired":
            return {
                label: "Kedaluwarsa",
                className: "bg-red-100 text-[#C81E1E]",
            };
        case "failed":
            return {
                label: "Gagal",
                className: "bg-red-100 text-[#C81E1E]",
            };
        case "cancelled":
            return {
                label: "Dibatalkan",
                className: "bg-gray-200 text-[#52525B]",
            };
        case "refunded":
            return {
                label: "Dikembalikan",
                className: "bg-gray-200 text-[#52525B]",
            };
        default:
            return {
                label: "Belum Dibayar",
                className: "bg-[#F4F2EE] text-[#52525B]",
            };
    }
}

export function getPaymentMethodLabel(
    paymentType: string | null | undefined
): string | null {
    if (!paymentType) return null;
    const key = paymentType.trim().toLowerCase();
    if (!key) return null;
    if (PAYMENT_METHOD_LABELS[key]) {
        return PAYMENT_METHOD_LABELS[key];
    }
    return key
        .split("_")
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
}

function getStatusPriority(status: PaymentStatus): number {
    if (status === "paid") return 3;
    if (status === "pending") return 2;
    return 1;
}

export function buildPaymentsByApplication(
    payments: JobPaymentItem[]
): Record<string, JobPaymentItem> {
    const map: Record<string, JobPaymentItem> = {};

    for (const payment of payments) {
        const current = map[payment.applicationId];
        if (!current) {
            map[payment.applicationId] = payment;
            continue;
        }

        const currentPriority = getStatusPriority(current.status);
        const incomingPriority = getStatusPriority(payment.status);

        if (incomingPriority > currentPriority) {
            map[payment.applicationId] = payment;
        }
    }

    return map;
}

const MAX_RUPIAH_DIGITS = 10;

export function formatDigitsToRupiahInput(raw: string): string {
    const digits = raw.replace(/\D/g, "").slice(0, MAX_RUPIAH_DIGITS);
    if (!digits) return "";
    const normalized = digits.replace(/^0+(?=\d)/, "");
    return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function parseRupiahInput(raw: string): number {
    const digits = raw.replace(/\D/g, "");
    if (!digits) return 0;
    const parsed = Number.parseInt(digits, 10);
    return Number.isSafeInteger(parsed) ? parsed : NaN;
}
