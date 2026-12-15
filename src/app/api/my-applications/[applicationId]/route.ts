import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";

const WITHDRAW_ERRORS: Record<
    string,
    { status: number; message: string }
> = {
    UNAUTHENTICATED: {
        status: 401,
        message: "Silakan login terlebih dahulu.",
    },
    USER_BANNED: {
        status: 403,
        message: "Akunmu sedang diblokir.",
    },
    APPLICATION_NOT_FOUND: {
        status: 404,
        message: "Lamaran tidak ditemukan.",
    },
    APPLICATION_NOT_PENDING: {
        status: 409,
        message: "Hanya lamaran berstatus pending yang dapat dibatalkan.",
    },
    APPLICATION_CHANGED: {
        status: 409,
        message: "Data lamaran telah berubah. Muat ulang halaman terlebih dahulu.",
    },
};

export async function PATCH(
    request: Request,
    context: {
        params: Promise<{ applicationId: string }>;
    }
) {
    const { applicationId } = await context.params;

    // 1. Validasi ID lamaran
    if (!isValidUuid(applicationId)) {
        return NextResponse.json(
            { error: "ID lamaran tidak valid." },
            { status: 400 }
        );
    }

    // 2. Autentikasi pengguna
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);

    if (auth.response) return auth.response;

    // 3. Pemeriksaan status akun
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

    // 4. Validasi request
    const body = await request.json().catch(() => null);

    if (body?.action !== "withdraw") {
        return NextResponse.json(
            { error: "Aksi tidak valid." },
            { status: 400 }
        );
    }

    const expectedAttempt = body?.expectedAttempt;

    if (expectedAttempt !== 1 && expectedAttempt !== 2) {
        return NextResponse.json(
            { error: "Percobaan lamaran tidak valid." },
            { status: 400 }
        );
    }

    // 5. Jalankan fungsi database
    const { data, error } = await supabase.rpc(
        "withdraw_application",
        {
            p_application_id: applicationId,
            p_expected_attempt: expectedAttempt,
        }
    );

    // 6. Tangani error database
    if (error) {
        const knownError =
            error.code === "P0001"
                ? WITHDRAW_ERRORS[error.message]
                : undefined;

        if (knownError) {
            return NextResponse.json(
                {
                    error: knownError.message,
                    code: error.message,
                },
                { status: knownError.status }
            );
        }

        console.warn(
            "[my-applications] withdraw failed:",
            error.message
        );

        return NextResponse.json(
            {
                error: "Gagal membatalkan lamaran. Silakan coba lagi.",
            },
            { status: 500 }
        );
    }

    // 7. Kembalikan hasil pembatalan
    return NextResponse.json(data, { status: 200 });
}