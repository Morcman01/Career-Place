import type { SupabaseClient } from "@supabase/supabase-js";
import type { PublicProfileSummary } from "@/app/lib/dashboard/types";
import type { JobPaymentItem, PaymentStatus } from "@/app/lib/payments/types";

export const JOB_PAYMENT_SELECT_COLUMNS =
    "id, application_id, job_id, employer_id, worker_id, order_id, amount, note, status, snap_token, snap_redirect_url, payment_type, midtrans_transaction_id, midtrans_transaction_status, paid_at, created_at, updated_at";

export type RawJobPaymentRow = {
    id: string;
    application_id: string;
    job_id: string;
    employer_id: string;
    worker_id: string;
    order_id: string;
    amount: number;
    note: string | null;
    status: PaymentStatus;
    snap_token: string | null;
    snap_redirect_url: string | null;
    payment_type: string | null;
    midtrans_transaction_id: string | null;
    midtrans_transaction_status: string | null;
    paid_at: string | null;
    created_at: string;
    updated_at: string;
};

export function isMissingPaymentTableError(
    error: { code?: string; message?: string } | null
): boolean {
    if (!error) return false;
    return error.code === "42P01" || error.code === "PGRST205";
}

export async function hydrateJobPayments(
    supabase: SupabaseClient,
    rows: RawJobPaymentRow[]
): Promise<JobPaymentItem[]> {
    if (rows.length === 0) return [];

    const jobIds = [...new Set(rows.map((r) => r.job_id))];
    const profileIds = [
        ...new Set(rows.flatMap((r) => [r.employer_id, r.worker_id])),
    ];

    const [jobsRes, profilesRes] = await Promise.all([
        jobIds.length > 0
            ? supabase
                  .from("job_listings")
                  .select("id, title")
                  .in("id", jobIds)
            : Promise.resolve({ data: [], error: null }),
        profileIds.length > 0
            ? supabase
                  .from("public_profiles")
                  .select("id, username, full_name, avatar_url, city")
                  .in("id", profileIds)
            : Promise.resolve({ data: [], error: null }),
    ]);

    const jobTitleMap = new Map<string, string>(
        ((jobsRes.data ?? []) as { id: string; title: string }[]).map((j) => [
            j.id,
            j.title,
        ])
    );

    const profileMap = new Map<string, PublicProfileSummary>(
        ((profilesRes.data ?? []) as PublicProfileSummary[]).map((p) => [
            p.id,
            p,
        ])
    );

    return rows.map((row) => ({
        id: row.id,
        applicationId: row.application_id,
        jobId: row.job_id,
        jobTitle: jobTitleMap.get(row.job_id) ?? "Lowongan Kerja",
        employerId: row.employer_id,
        employer: profileMap.get(row.employer_id) ?? null,
        workerId: row.worker_id,
        worker: profileMap.get(row.worker_id) ?? null,
        orderId: row.order_id,
        amount: row.amount,
        note: row.note ?? null,
        status: row.status,
        snapToken: row.snap_token ?? null,
        snapRedirectUrl: row.snap_redirect_url ?? null,
        paymentType: row.payment_type ?? null,
        midtransTransactionId: row.midtrans_transaction_id ?? null,
        midtransTransactionStatus: row.midtrans_transaction_status ?? null,
        paidAt: row.paid_at ?? null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    }));
}
