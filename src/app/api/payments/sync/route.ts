import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import {
    AdminClientConfigError,
    createAdminClient,
} from "@/app/lib/supabase/admin";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import {
    getMidtransTransactionStatus,
    mapMidtransStatus,
    MidtransApiError,
    MidtransConfigError,
    resolveNextPaymentStatus,
} from "@/app/lib/payments/midtrans";
import {
    hydrateJobPayments,
    isMissingPaymentTableError,
    JOB_PAYMENT_SELECT_COLUMNS,
    type RawJobPaymentRow,
} from "@/app/lib/payments/server";
import type { SyncPaymentResponse } from "@/app/lib/payments/types";

const ORDER_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

export async function POST(request: Request) {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const accountFailure = await getAccountAccessFailure(supabase, auth.user.id);

    if (accountFailure?.status === 503) {
        return NextResponse.json(
            {
                error: accountFailure.error,
                code: "ACCOUNT_STATUS_UNAVAILABLE",
            },
            { status: 503 }
        );
    }

    if (accountFailure) {
        return NextResponse.json(
            { error: "Akunmu sedang diblokir." },
            { status: 403 }
        );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json(
            { error: "Format permintaan tidak valid." },
            { status: 400 }
        );
    }

    const orderId =
        typeof body.orderId === "string" ? body.orderId.trim() : "";

    if (!ORDER_ID_RE.test(orderId)) {
        return NextResponse.json(
            { error: "Order ID pembayaran tidak valid." },
            { status: 400 }
        );
    }

    let adminSupabase;
    try {
        adminSupabase = createAdminClient();
    } catch (err) {
        if (err instanceof AdminClientConfigError) {
            return NextResponse.json({ error: err.message }, { status: 503 });
        }
        throw err;
    }

    const { data: existing, error: lookupError } = await adminSupabase
        .from("job_payments")
        .select(JOB_PAYMENT_SELECT_COLUMNS)
        .eq("order_id", orderId)
        .maybeSingle();

    if (lookupError) {
        if (isMissingPaymentTableError(lookupError)) {
            return NextResponse.json(
                {
                    error: "Tabel pembayaran (job_payments) belum dibuat di database.",
                },
                { status: 503 }
            );
        }

        console.warn("[payments/sync] lookup failed:", lookupError.message);
        return NextResponse.json(
            { error: "Gagal mengambil data pembayaran." },
            { status: 500 }
        );
    }

    if (!existing) {
        return NextResponse.json(
            { error: "Transaksi pembayaran tidak ditemukan." },
            { status: 404 }
        );
    }

    const payment = existing as RawJobPaymentRow;

    if (
        payment.employer_id !== auth.user.id &&
        payment.worker_id !== auth.user.id
    ) {
        return NextResponse.json(
            { error: "Kamu tidak memiliki akses ke transaksi pembayaran ini." },
            { status: 403 }
        );
    }

    let midtransStatus;
    try {
        midtransStatus = await getMidtransTransactionStatus(payment.order_id);
    } catch (err) {
        if (err instanceof MidtransConfigError) {
            return NextResponse.json({ error: err.message }, { status: 503 });
        }
        if (err instanceof MidtransApiError) {
            console.warn("[payments/sync] midtrans error:", err.message);
            return NextResponse.json(
                { error: "Gagal memeriksa status pembayaran ke Midtrans." },
                { status: 502 }
            );
        }
        console.warn("[payments/sync] unexpected midtrans error:", err);
        return NextResponse.json(
            { error: "Terjadi kendala saat menghubungi Midtrans." },
            { status: 502 }
        );
    }

    if (!midtransStatus) {
        const [hydrated] = await hydrateJobPayments(supabase, [payment]);
        const response: SyncPaymentResponse = {
            payment: hydrated,
            synced: false,
        };
        return NextResponse.json(response);
    }

    if (midtransStatus.gross_amount !== undefined) {
        const parsedGross = Number(midtransStatus.gross_amount);
        if (
            !Number.isFinite(parsedGross) ||
            parsedGross !== payment.amount
        ) {
            return NextResponse.json(
                { error: "Nominal dari Midtrans tidak sesuai dengan transaksi." },
                { status: 409 }
            );
        }
    }

    const incomingStatus = mapMidtransStatus(
        midtransStatus.transaction_status,
        midtransStatus.fraud_status
    );
    const nextStatus = resolveNextPaymentStatus(payment.status, incomingStatus);

    if (nextStatus !== incomingStatus) {
        const [hydrated] = await hydrateJobPayments(supabase, [payment]);
        const response: SyncPaymentResponse = {
            payment: hydrated,
            synced: true,
        };
        return NextResponse.json(response);
    }

    const paidAt =
        nextStatus === "paid"
            ? payment.paid_at ?? new Date().toISOString()
            : payment.paid_at;

    const { data: updated, error: updateError } = await adminSupabase
        .from("job_payments")
        .update({
            status: nextStatus,
            payment_type:
                midtransStatus.payment_type ?? payment.payment_type,
            midtrans_transaction_id:
                midtransStatus.transaction_id ??
                payment.midtrans_transaction_id,
            midtrans_transaction_status:
                midtransStatus.transaction_status ??
                payment.midtrans_transaction_status,
            paid_at: paidAt,
        })
        .eq("id", payment.id)
        .select(JOB_PAYMENT_SELECT_COLUMNS)
        .single();

    if (updateError || !updated) {
        if (updateError?.code === "23505") {
            return NextResponse.json(
                { error: "Lamaran ini sudah memiliki pembayaran lunas." },
                { status: 409 }
            );
        }

        console.warn("[payments/sync] update failed:", updateError?.message);
        return NextResponse.json(
            { error: "Gagal memperbarui status pembayaran." },
            { status: 500 }
        );
    }

    const [hydrated] = await hydrateJobPayments(supabase, [
        updated as RawJobPaymentRow,
    ]);

    const response: SyncPaymentResponse = {
        payment: hydrated,
        synced: true,
    };

    return NextResponse.json(response);
}
