import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";

const DECISION_ERRORS: Record<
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
    JOB_NOT_FOUND: {
        status: 404,
        message: "Lowongan tidak ditemukan atau bukan milikmu.",
    },
    APPLICATION_NOT_FOUND: {
        status: 404,
        message: "Lamaran tidak ditemukan.",
    },
    APPLICATION_CHANGED: {
        status: 409,
        message:
            "Pelamar telah memperbarui lamarannya. Muat ulang halaman terlebih dahulu.",
    },
    APPLICATION_WITHDRAWN: {
        status: 409,
        message: "Lamaran ini telah dibatalkan oleh pelamar.",
    },
    APPLICATION_NOT_PENDING: {
        status: 409,
        message: "Lamaran ini sudah diproses sebelumnya.",
    },
    INVALID_APPLICATION_STATUS: {
        status: 400,
        message: "Status lamaran tidak valid.",
    },
    INVALID_APPLICATION_ATTEMPT: {
        status: 400,
        message: "Data percobaan lamaran tidak valid.",
    },
    EMPLOYER_PROFILE_UNAVAILABLE: {
        status: 403,
        message: "Profil akunmu belum tersedia atau tidak dapat diverifikasi.",
    },
    JOB_MODERATION_RESTRICTED: {
        status: 409,
        message: "Lowongan sedang dibatasi oleh sistem moderasi. Kamu belum dapat menerima pekerja.",
    },
    APPLICANT_UNAVAILABLE: {
        status: 409,
        message: "Pelamar ini sedang tidak dapat diterima. Silakan periksa kembali status lamaran.",
    },
    JOB_CAPACITY_REACHED: {
        status: 409,
        message: "Kapasitas pekerja untuk lowongan ini sudah terpenuhi.",
    },
};

export async function PATCH(
    request: Request,
    context: {
        params: Promise<{
            jobId: string;
            applicationId: string;
        }>;
    }
) {
    // =================================================
    // 1. Validasi parameter
    // =================================================

    const { jobId, applicationId } = await context.params;

    if (!isValidUuid(jobId) || !isValidUuid(applicationId)) {
        return NextResponse.json(
            {
                error: "Parameter lowongan atau lamaran tidak valid.",
            },
            { status: 400 }
        );
    }

    // =================================================
    // 2. Validasi request
    // =================================================

    const body = await request.json().catch(() => null);

    const nextStatus = body?.status;
    const expectedAttempt = body?.expectedAttempt;
    const closeJob = body?.closeJob !== false;

    if (
        nextStatus !== "accepted" &&
        nextStatus !== "rejected"
    ) {
        return NextResponse.json(
            {
                error: "Status lamaran harus 'accepted' atau 'rejected'.",
                code: "INVALID_APPLICATION_STATUS",
            },
            { status: 400 }
        );
    }

    if (expectedAttempt !== 1 && expectedAttempt !== 2) {
        return NextResponse.json(
            {
                error: "Data percobaan lamaran tidak valid. Muat ulang halaman.",
                code: "INVALID_APPLICATION_ATTEMPT",
            },
            { status: 400 }
        );
    }

    if (
        body?.closeJob !== undefined &&
        typeof body.closeJob !== "boolean"
    ) {
        return NextResponse.json(
            {
                error: "Parameter closeJob tidak valid.",
            },
            { status: 400 }
        );
    }

    // =================================================
    // 3. Autentikasi pengguna
    // =================================================

    const supabase = await createClient();

    const auth = await requireAuthenticatedUser(supabase);

    if (auth.response) return auth.response;

    // =================================================
    // 4. Pemeriksaan status akun
    // =================================================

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
            {
                error: "Akunmu sedang diblokir.",
            },
            { status: 403 }
        );
    }

    // =================================================
    // 5. Jalankan transaksi penerimaan pelamar
    // =================================================

    const { data, error } = await supabase.rpc(
        "decide_job_application",
        {
            p_job_id: jobId,
            p_application_id: applicationId,
            p_expected_attempt: expectedAttempt,
            p_next_status: nextStatus,
            p_close_job: closeJob,
        }
    );

    // =================================================
    // 6. Penanganan error
    // =================================================

    if (error) {
        const knownError =
            error.code === "P0001"
                ? DECISION_ERRORS[error.message]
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

        if (error.code === "42501") {
            return NextResponse.json(
                {
                    error: "Kamu tidak memiliki izin untuk memproses lamaran ini.",
                },
                { status: 403 }
            );
        }

        console.warn(
            "[my-jobs] application decision failed:",
            error.message
        );

        return NextResponse.json(
            {
                error: "Gagal memproses lamaran. Periksa kembali status lamaran.",
            },
            { status: 500 }
        );
    }

    // =================================================
    // 7. Respons transaksi
    // =================================================

    if (!data || data.ok !== true) {
        return NextResponse.json(
            {
                error: "Respons database tidak valid. Muat ulang halaman.",
            },
            { status: 500 }
        );
    }

    return NextResponse.json(data, { status: 200 });
}