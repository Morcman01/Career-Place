import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import {
    AdminClientConfigError,
    createAdminClient,
} from "@/app/lib/supabase/admin";
import {
    getDisplayName,
    requireAuthenticatedUser,
} from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";
import {
    createSnapTransaction,
    generatePaymentOrderId,
    getMidtransConfig,
    getMidtransTransactionStatus,
    mapMidtransStatus,
    MidtransApiError,
    MidtransConfigError,
} from "@/app/lib/payments/midtrans";
import {
    hydrateJobPayments,
    isMissingPaymentTableError,
    JOB_PAYMENT_SELECT_COLUMNS,
    type RawJobPaymentRow,
} from "@/app/lib/payments/server";
import {
    PAYMENT_MAX_AMOUNT,
    PAYMENT_MIN_AMOUNT,
    PAYMENT_NOTE_MAX_LENGTH,
    type CreatePaymentResponse,
} from "@/app/lib/payments/types";

const PENDING_REUSE_WINDOW_MS = 20 * 60 * 60 * 1000;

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
            { error: "Akunmu sedang diblokir dan tidak dapat membuat pembayaran." },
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

    const applicationId =
        typeof body.applicationId === "string"
            ? body.applicationId.trim()
            : "";

    if (!isValidUuid(applicationId)) {
        return NextResponse.json(
            { error: "ID lamaran tidak valid." },
            { status: 400 }
        );
    }

    const rawAmount = body?.amount;
    const amount =
        typeof rawAmount === "number"
            ? rawAmount
            : typeof rawAmount === "string" && /^\d+$/.test(rawAmount.trim())
              ? Number(rawAmount.trim())
              : NaN;

    if (
        !Number.isInteger(amount) ||
        amount < PAYMENT_MIN_AMOUNT ||
        amount > PAYMENT_MAX_AMOUNT
    ) {
        return NextResponse.json(
            {
                error: "Nominal pembayaran harus berupa bilangan bulat antara Rp 10.000 sampai Rp 100.000.000.",
            },
            { status: 400 }
        );
    }

    if (
        body?.note !== undefined &&
        body?.note !== null &&
        typeof body.note !== "string"
    ) {
        return NextResponse.json(
            { error: "Catatan pembayaran tidak valid." },
            { status: 400 }
        );
    }

    const trimmedNote =
        typeof body?.note === "string" ? body.note.trim() : "";
    if (trimmedNote.length > PAYMENT_NOTE_MAX_LENGTH) {
        return NextResponse.json(
            {
                error: `Catatan pembayaran maksimal ${PAYMENT_NOTE_MAX_LENGTH} karakter.`,
            },
            { status: 400 }
        );
    }
    const normalizedNote = trimmedNote || null;

    const midtrans = getMidtransConfig();
    if (!midtrans.serverKey || !midtrans.clientKey) {
        return NextResponse.json(
            { error: "Konfigurasi Midtrans belum lengkap di server." },
            { status: 503 }
        );
    }

    const { data: app, error: appError } = await supabase
        .from("applications")
        .select("id, job_id, applicant_id, status")
        .eq("id", applicationId)
        .maybeSingle();

    if (appError) {
        console.warn("[payments/create] app lookup failed:", appError.message);
        return NextResponse.json(
            { error: "Gagal memverifikasi data lamaran." },
            { status: 500 }
        );
    }

    if (!app) {
        return NextResponse.json(
            { error: "Data lamaran tidak ditemukan." },
            { status: 404 }
        );
    }

    if (app.status !== "accepted") {
        return NextResponse.json(
            {
                error: "Pembayaran hanya dapat dibuat untuk pelamar yang sudah diterima.",
            },
            { status: 409 }
        );
    }

    const { data: job, error: jobError } = await supabase
        .from("job_listings")
        .select("id, title, employer_id")
        .eq("id", app.job_id)
        .maybeSingle();

    if (jobError) {
        console.warn("[payments/create] job lookup failed:", jobError.message);
        return NextResponse.json(
            { error: "Gagal memverifikasi data lowongan." },
            { status: 500 }
        );
    }

    if (!job) {
        return NextResponse.json(
            { error: "Lowongan terkait tidak ditemukan." },
            { status: 404 }
        );
    }

    if (job.employer_id !== auth.user.id) {
        return NextResponse.json(
            {
                error: "Hanya pemberi kerja yang dapat membuat pembayaran untuk lamaran ini.",
            },
            { status: 403 }
        );
    }

    if (app.applicant_id === auth.user.id) {
        return NextResponse.json(
            { error: "Kamu tidak dapat membuat pembayaran untuk dirimu sendiri." },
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

    const { data: existingRows, error: existingError } = await adminSupabase
        .from("job_payments")
        .select(JOB_PAYMENT_SELECT_COLUMNS)
        .eq("application_id", applicationId)
        .order("created_at", { ascending: false })
        .limit(20);

    if (existingError) {
        if (isMissingPaymentTableError(existingError)) {
            return NextResponse.json(
                {
                    error: "Tabel pembayaran (job_payments) belum dibuat di database.",
                },
                { status: 503 }
            );
        }

        console.warn(
            "[payments/create] existing check failed:",
            existingError.message
        );
        return NextResponse.json(
            { error: "Gagal memeriksa riwayat pembayaran." },
            { status: 500 }
        );
    }

    const existingPayments = (existingRows ?? []) as RawJobPaymentRow[];

    if (existingPayments.some((p) => p.status === "paid")) {
        return NextResponse.json(
            {
                error: "Pembayaran untuk lamaran ini sudah lunas.",
                code: "ALREADY_PAID",
            },
            { status: 409 }
        );
    }

    const pendingPayments = existingPayments.filter(
        (p) => p.status === "pending"
    );
    const latestPending = pendingPayments[0];

    if (
        latestPending &&
        latestPending.amount === amount &&
        (latestPending.note ?? null) === normalizedNote &&
        latestPending.snap_token &&
        latestPending.snap_redirect_url
    ) {
        const createdMs = new Date(latestPending.created_at).getTime();
        if (
            Number.isFinite(createdMs) &&
            Date.now() - createdMs < PENDING_REUSE_WINDOW_MS
        ) {
            let canReusePending = true;

            try {
                const remoteStatus = await getMidtransTransactionStatus(
                    latestPending.order_id
                );
                if (remoteStatus) {
                    const mappedStatus = mapMidtransStatus(
                        remoteStatus.transaction_status,
                        remoteStatus.fraud_status
                    );
                    const parsedGross =
                        remoteStatus.gross_amount !== undefined
                            ? Number(remoteStatus.gross_amount)
                            : latestPending.amount;
                    const amountMatches =
                        Number.isFinite(parsedGross) &&
                        parsedGross === latestPending.amount;

                    if (mappedStatus === "paid" && amountMatches) {
                        await adminSupabase
                            .from("job_payments")
                            .update({
                                status: "paid",
                                payment_type:
                                    remoteStatus.payment_type ??
                                    latestPending.payment_type,
                                midtrans_transaction_id:
                                    remoteStatus.transaction_id ??
                                    latestPending.midtrans_transaction_id,
                                midtrans_transaction_status:
                                    remoteStatus.transaction_status ??
                                    latestPending.midtrans_transaction_status,
                                paid_at:
                                    latestPending.paid_at ??
                                    new Date().toISOString(),
                            })
                            .eq("id", latestPending.id);

                        return NextResponse.json(
                            {
                                error: "Pembayaran untuk lamaran ini sudah lunas.",
                                code: "ALREADY_PAID",
                            },
                            { status: 409 }
                        );
                    }

                    if (mappedStatus !== "pending") {
                        await adminSupabase
                            .from("job_payments")
                            .update({
                                status: mappedStatus,
                                payment_type:
                                    remoteStatus.payment_type ??
                                    latestPending.payment_type,
                                midtrans_transaction_id:
                                    remoteStatus.transaction_id ??
                                    latestPending.midtrans_transaction_id,
                                midtrans_transaction_status:
                                    remoteStatus.transaction_status ??
                                    latestPending.midtrans_transaction_status,
                            })
                            .eq("id", latestPending.id);
                        canReusePending = false;
                    }
                }
            } catch {
                // Jika pengecekan status sementara gagal, lanjut gunakan token pending yang masih aktif.
            }

            if (canReusePending) {
                const [hydrated] = await hydrateJobPayments(supabase, [
                    latestPending,
                ]);
                const reusedResponse: CreatePaymentResponse = {
                    payment: hydrated,
                    snapToken: latestPending.snap_token,
                    redirectUrl: latestPending.snap_redirect_url,
                    clientKey: midtrans.clientKey,
                    snapScriptUrl: midtrans.snapScriptUrl,
                    reused: true,
                };
                return NextResponse.json(reusedResponse, { status: 200 });
            }
        }
    }

    if (pendingPayments.length > 0) {
        const { error: cancelError } = await adminSupabase
            .from("job_payments")
            .update({ status: "cancelled" })
            .eq("application_id", applicationId)
            .eq("status", "pending");

        if (cancelError) {
            console.warn(
                "[payments/create] cancel stale pending failed:",
                cancelError.message
            );
        }
    }

    const { data: employerProfile } = await supabase
        .from("profiles")
        .select("full_name, username")
        .eq("id", auth.user.id)
        .maybeSingle();

    const customerName =
        getDisplayName(
            auth.user,
            employerProfile?.full_name,
            employerProfile?.username
        ) || "Pemberi Kerja";

    const orderId = generatePaymentOrderId();

    let snapResult;
    try {
        snapResult = await createSnapTransaction({
            orderId,
            amount,
            itemId: app.id,
            itemName: `Upah: ${job.title}`,
            customerName,
            customerEmail: auth.user.email ?? null,
        });
    } catch (err) {
        if (err instanceof MidtransConfigError) {
            return NextResponse.json({ error: err.message }, { status: 503 });
        }
        if (err instanceof MidtransApiError) {
            console.warn("[payments/create] midtrans error:", err.message);
            return NextResponse.json(
                { error: "Gagal membuat sesi pembayaran Midtrans. Silakan coba lagi." },
                { status: 502 }
            );
        }
        console.warn("[payments/create] unexpected midtrans error:", err);
        return NextResponse.json(
            { error: "Terjadi kendala saat menghubungi Midtrans." },
            { status: 502 }
        );
    }

    const { data: inserted, error: insertError } = await adminSupabase
        .from("job_payments")
        .insert({
            application_id: app.id,
            job_id: job.id,
            employer_id: auth.user.id,
            worker_id: app.applicant_id,
            order_id: orderId,
            amount,
            note: normalizedNote,
            status: "pending",
            snap_token: snapResult.token,
            snap_redirect_url: snapResult.redirectUrl,
        })
        .select(JOB_PAYMENT_SELECT_COLUMNS)
        .single();

    if (insertError || !inserted) {
        if (insertError?.code === "23505") {
            return NextResponse.json(
                {
                    error: "Pembayaran untuk lamaran ini sudah ada atau sudah lunas.",
                },
                { status: 409 }
            );
        }

        console.warn(
            "[payments/create] insert failed:",
            insertError?.message
        );
        return NextResponse.json(
            { error: "Gagal menyimpan data transaksi pembayaran." },
            { status: 500 }
        );
    }

    const [hydrated] = await hydrateJobPayments(supabase, [
        inserted as RawJobPaymentRow,
    ]);

    const response: CreatePaymentResponse = {
        payment: hydrated,
        snapToken: snapResult.token,
        redirectUrl: snapResult.redirectUrl,
        clientKey: midtrans.clientKey,
        snapScriptUrl: midtrans.snapScriptUrl,
        reused: false,
    };

    return NextResponse.json(response, { status: 201 });
}
