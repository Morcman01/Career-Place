import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";
import { getMidtransConfig } from "@/app/lib/payments/midtrans";
import {
    hydrateJobPayments,
    isMissingPaymentTableError,
    JOB_PAYMENT_SELECT_COLUMNS,
    type RawJobPaymentRow,
} from "@/app/lib/payments/server";
import type {
    PaymentRoleFilter,
    PaymentsListResponse,
} from "@/app/lib/payments/types";

const MAX_PAYMENTS_LIMIT = 100;

export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const roleParam = (searchParams.get("role")?.trim() || "all") as string;
    const applicationId = searchParams.get("applicationId")?.trim() || "";

    if (
        roleParam !== "all" &&
        roleParam !== "employer" &&
        roleParam !== "worker"
    ) {
        return NextResponse.json(
            { error: "Filter peran pembayaran tidak valid." },
            { status: 400 }
        );
    }

    if (applicationId && !isValidUuid(applicationId)) {
        return NextResponse.json(
            { error: "ID lamaran tidak valid." },
            { status: 400 }
        );
    }

    const role = roleParam as PaymentRoleFilter;
    const midtrans = getMidtransConfig();

    let query = supabase
        .from("job_payments")
        .select(JOB_PAYMENT_SELECT_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(MAX_PAYMENTS_LIMIT);

    if (role === "employer") {
        query = query.eq("employer_id", auth.user.id);
    } else if (role === "worker") {
        query = query.eq("worker_id", auth.user.id);
    } else {
        query = query.or(
            `employer_id.eq.${auth.user.id},worker_id.eq.${auth.user.id}`
        );
    }

    if (applicationId) {
        query = query.eq("application_id", applicationId);
    }

    const { data, error } = await query;

    if (error) {
        if (isMissingPaymentTableError(error)) {
            const response: PaymentsListResponse = {
                payments: [],
                clientKey: midtrans.clientKey || null,
                snapScriptUrl: midtrans.snapScriptUrl,
                isProduction: midtrans.isProduction,
                migrationWarning:
                    "Tabel pembayaran (job_payments) belum dibuat di database. Jalankan migrasi SQL di Supabase SQL Editor untuk mengaktifkan fitur pembayaran.",
            };
            return NextResponse.json(response);
        }

        console.warn("[payments] GET failed:", error.message);
        return NextResponse.json(
            { error: "Gagal memuat daftar pembayaran." },
            { status: 500 }
        );
    }

    const rows = (data ?? []) as RawJobPaymentRow[];
    const payments = await hydrateJobPayments(supabase, rows);

    const response: PaymentsListResponse = {
        payments,
        clientKey: midtrans.clientKey || null,
        snapScriptUrl: midtrans.snapScriptUrl,
        isProduction: midtrans.isProduction,
    };

    return NextResponse.json(response);
}
