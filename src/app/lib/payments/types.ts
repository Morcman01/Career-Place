import type { PublicProfileSummary } from "@/app/lib/dashboard/types";

export const PAYMENT_STATUSES = [
    "pending",
    "paid",
    "failed",
    "expired",
    "cancelled",
    "refunded",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export type PaymentRoleFilter = "all" | "employer" | "worker";

export const PAYMENT_MIN_AMOUNT = 10_000;
export const PAYMENT_MAX_AMOUNT = 100_000_000;
export const PAYMENT_NOTE_MAX_LENGTH = 300;

export type JobPaymentItem = {
    id: string;
    applicationId: string;
    jobId: string;
    jobTitle: string;
    employerId: string;
    employer: PublicProfileSummary | null;
    workerId: string;
    worker: PublicProfileSummary | null;
    orderId: string;
    amount: number;
    note: string | null;
    status: PaymentStatus;
    snapToken: string | null;
    snapRedirectUrl: string | null;
    paymentType: string | null;
    midtransTransactionId: string | null;
    midtransTransactionStatus: string | null;
    paidAt: string | null;
    createdAt: string;
    updatedAt: string;
};

export type PaymentsListResponse = {
    payments: JobPaymentItem[];
    clientKey: string | null;
    snapScriptUrl: string;
    isProduction: boolean;
    migrationWarning?: string;
};

export type CreatePaymentRequest = {
    applicationId: string;
    amount: number;
    note?: string | null;
};

export type CreatePaymentResponse = {
    payment: JobPaymentItem;
    snapToken: string;
    redirectUrl: string;
    clientKey: string;
    snapScriptUrl: string;
    reused?: boolean;
};

export type SyncPaymentRequest = {
    orderId: string;
};

export type SyncPaymentResponse = {
    payment: JobPaymentItem;
    synced: boolean;
};
