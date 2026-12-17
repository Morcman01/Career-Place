import { NextResponse } from "next/server";
import {
    AdminClientConfigError,
    createAdminClient,
} from "@/app/lib/supabase/admin";
import {
    getMidtransConfig,
    mapMidtransStatus,
    resolveNextPaymentStatus,
    verifyMidtransSignature,
} from "@/app/lib/payments/midtrans";
import {
    isMissingPaymentTableError,
    type RawJobPaymentRow,
} from "@/app/lib/payments/server";

type MidtransWebhookPayload = {
    order_id?: unknown;
    status_code?: unknown;
    gross_amount?: unknown;
    signature_key?: unknown;
    transaction_status?: unknown;
    fraud_status?: unknown;
    payment_type?: unknown;
    transaction_id?: unknown;
};

export async function POST(request: Request) {
    const body = (await request.json().catch(() => null)) as
        | MidtransWebhookPayload
        | null;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json(
            { error: "Payload notifikasi tidak valid." },
            { status: 400 }
        );
    }

    const orderId =
        typeof body.order_id === "string" ? body.order_id.trim() : "";
    const statusCode =
        typeof body.status_code === "string" ? body.status_code.trim() : "";
    const grossAmount =
        typeof body.gross_amount === "string"
            ? body.gross_amount.trim()
            : typeof body.gross_amount === "number"
              ? String(body.gross_amount)
              : "";
    const signatureKey =
        typeof body.signature_key === "string"
            ? body.signature_key.trim()
            : "";
    const transactionStatus =
        typeof body.transaction_status === "string"
            ? body.transaction_status.trim()
            : "";
    const fraudStatus =
        typeof body.fraud_status === "string"
            ? body.fraud_status.trim()
            : null;
    const paymentType =
        typeof body.payment_type === "string"
            ? body.payment_type.trim()
            : null;
    const transactionId =
        typeof body.transaction_id === "string"
            ? body.transaction_id.trim()
            : null;

    if (
        !orderId ||
        !statusCode ||
        !grossAmount ||
        !signatureKey ||
        !transactionStatus
    ) {
        return NextResponse.json(
            { error: "Parameter notifikasi Midtrans tidak lengkap." },
            { status: 400 }
        );
    }

    const config = getMidtransConfig();
    if (!config.signatureSecretKey && !config.serverKey) {
        return NextResponse.json(
            { error: "Konfigurasi Midtrans belum diatur di server." },
            { status: 503 }
        );
    }

    const signatureValid = verifyMidtransSignature({
        orderId,
        statusCode,
        grossAmount,
        signatureKey,
    });

    if (!signatureValid) {
        return NextResponse.json(
            { error: "Signature notifikasi tidak valid." },
            { status: 403 }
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

    const { data: payment, error: lookupError } = await adminSupabase
        .from("job_payments")
        .select(
            "id, application_id, order_id, amount, status, paid_at, payment_type, midtrans_transaction_id, midtrans_transaction_status"
        )
        .eq("order_id", orderId)
        .maybeSingle();

    if (lookupError) {
        if (isMissingPaymentTableError(lookupError)) {
            return NextResponse.json(
                { error: "Tabel pembayaran belum tersedia." },
                { status: 503 }
            );
        }
        console.warn("[payments/webhook] lookup failed:", lookupError.message);
        return NextResponse.json(
            { error: "Gagal memproses notifikasi pembayaran." },
            { status: 500 }
        );
    }

    if (!payment) {
        return NextResponse.json(
            { error: "Transaksi pembayaran tidak ditemukan." },
            { status: 404 }
        );
    }

    const parsedGrossAmount = Number(grossAmount);
    if (
        !Number.isFinite(parsedGrossAmount) ||
        parsedGrossAmount !== payment.amount
    ) {
        console.warn("[payments/webhook] amount mismatch:", {
            orderId,
            expected: payment.amount,
            received: grossAmount,
        });
        return NextResponse.json(
            { error: "Nominal pembayaran tidak sesuai." },
            { status: 400 }
        );
    }

    const currentStatus = payment.status as RawJobPaymentRow["status"];
    const incomingStatus = mapMidtransStatus(transactionStatus, fraudStatus);
    const nextStatus = resolveNextPaymentStatus(currentStatus, incomingStatus);

    // Abaikan notifikasi terlambat yang mencoba menurunkan status paid/refunded.
    if (nextStatus !== incomingStatus) {
        return NextResponse.json({
            ok: true,
            orderId,
            status: currentStatus,
        });
    }

    const paidAt =
        nextStatus === "paid"
            ? payment.paid_at ?? new Date().toISOString()
            : payment.paid_at;

    const { error: updateError } = await adminSupabase
        .from("job_payments")
        .update({
            status: nextStatus,
            payment_type: paymentType ?? payment.payment_type,
            midtrans_transaction_id:
                transactionId ?? payment.midtrans_transaction_id,
            midtrans_transaction_status: transactionStatus,
            paid_at: paidAt,
        })
        .eq("id", payment.id);

    if (updateError) {
        if (updateError.code === "23505") {
            console.warn(
                "[payments/webhook] duplicate paid payment ignored:",
                orderId
            );
            return NextResponse.json(
                { error: "Lamaran ini sudah memiliki pembayaran lunas." },
                { status: 409 }
            );
        }

        console.warn("[payments/webhook] update failed:", updateError.message);
        return NextResponse.json(
            { error: "Gagal memperbarui status pembayaran." },
            { status: 500 }
        );
    }

    return NextResponse.json({
        ok: true,
        orderId,
        status: nextStatus,
    });
}
