import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { checkUserProfileCompleted } from "@/app/lib/supabase/profile";
import { isUserBanned } from "@/app/lib/auth/require-admin";
import {
    detectCvFileType,
    isContentLengthTooLarge,
    isValidUuid,
} from "@/app/lib/validation/common";

const MAX_CV_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_CV_BYTES + 1024 * 1024;
const MAX_APPLICATION_ATTEMPTS = 2;

const REAPPLY_ERRORS: Record<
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
    PROFILE_INCOMPLETE: {
        status: 403,
        message: "Lengkapi profil terlebih dahulu.",
    },
    APPLICATION_NOT_FOUND: {
        status: 404,
        message: "Lamaran sebelumnya tidak ditemukan.",
    },
    APPLICATION_NOT_WITHDRAWN: {
        status: 409,
        message: "Lamaran sebelumnya belum dibatalkan.",
    },
    APPLICATION_LIMIT_REACHED: {
        status: 409,
        message: "Kesempatan melamar lowongan ini telah habis.",
    },
    JOB_NOT_AVAILABLE: {
        status: 409,
        message: "Lowongan sudah tidak tersedia.",
    },
    MESSAGE_TOO_LONG: {
        status: 400,
        message: "Catatan maksimal 1000 karakter.",
    },
    INVALID_CV_PATH: {
        status: 400,
        message: "Lokasi file CV tidak valid.",
    },
};

export async function POST(request: Request) {
    // =================================================
    // 1. Validasi ukuran request
    // =================================================

    if (isContentLengthTooLarge(request, MAX_REQUEST_BYTES)) {
        return NextResponse.json(
            {
                error: "Ukuran request terlalu besar (maksimal 5 MB untuk CV).",
            },
            { status: 413 }
        );
    }

    // =================================================
    // 2. Autentikasi dan status akun
    // =================================================

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);

    if (auth.response) return auth.response;

    if (await isUserBanned(supabase, auth.user.id)) {
        return NextResponse.json(
            {
                error: "Akunmu sedang diblokir dan tidak dapat melamar pekerjaan.",
            },
            { status: 403 }
        );
    }

    // =================================================
    // 3. Pemeriksaan kelengkapan profil
    // =================================================

    const profileStatus = await checkUserProfileCompleted(
        supabase,
        auth.user.id
    );

    if (profileStatus === "error") {
        return NextResponse.json(
            {
                error: "Gagal memverifikasi status profil. Silakan coba lagi.",
            },
            { status: 503 }
        );
    }

    if (profileStatus === "incomplete") {
        return NextResponse.json(
            {
                error: "Lengkapi profil kamu terlebih dahulu sebelum melamar pekerjaan.",
                code: "PROFILE_INCOMPLETE",
            },
            { status: 403 }
        );
    }

    // =================================================
    // 4. Membaca data lamaran
    // =================================================

    const form = await request.formData().catch(() => null);

    if (!form) {
        return NextResponse.json(
            { error: "Data lamaran tidak terbaca." },
            { status: 400 }
        );
    }

    const jobId = form.get("job_id");
    const messageRaw = form.get("message");
    const cv = form.get("cv");
    const reapplyRaw = form.get("reapply");

    if (!isValidUuid(jobId)) {
        return NextResponse.json(
            { error: "Loker tidak valid." },
            { status: 400 }
        );
    }

    if (
        reapplyRaw !== null &&
        reapplyRaw !== "true" &&
        reapplyRaw !== "false"
    ) {
        return NextResponse.json(
            { error: "Aksi lamaran tidak valid." },
            { status: 400 }
        );
    }

    const isReapply = reapplyRaw === "true";

    const message =
        typeof messageRaw === "string"
            ? messageRaw.trim()
            : "";

    if (message.length > 1000) {
        return NextResponse.json(
            { error: "Catatan maksimal 1000 karakter." },
            { status: 400 }
        );
    }

    // =================================================
    // 5. Pemeriksaan file CV
    // =================================================

    const hasCv = cv instanceof File && cv.size > 0;

    let cvBytes: Uint8Array | null = null;

    let cvDetected: ReturnType<typeof detectCvFileType> =
        null;

    if (hasCv) {
        if (cv.size > MAX_CV_BYTES) {
            return NextResponse.json(
                { error: "Ukuran CV maksimal 5 MB." },
                { status: 400 }
            );
        }

        cvBytes = new Uint8Array(await cv.arrayBuffer());

        cvDetected = detectCvFileType(cvBytes, cv.type);

        if (!cvDetected) {
            return NextResponse.json(
                {
                    error: "CV harus berupa file PDF atau Word (.doc/.docx) yang valid.",
                },
                { status: 400 }
            );
        }
    }

    // =================================================
    // 6. Pemeriksaan lowongan
    // =================================================

    const { data: job, error: jobError } = await supabase
        .from("job_listings")
        .select("id, employer_id, status")
        .eq("id", jobId)
        .maybeSingle();

    if (jobError) {
        console.warn(
            "[applications] job lookup failed:",
            jobError.message
        );

        return NextResponse.json(
            { error: "Gagal memeriksa lowongan." },
            { status: 500 }
        );
    }

    if (!job || job.status !== "open") {
        return NextResponse.json(
            {
                error: "Loker tidak ditemukan atau sudah ditutup.",
            },
            { status: 404 }
        );
    }

    if (job.employer_id === auth.user.id) {
        return NextResponse.json(
            {
                error: "Kamu tidak bisa melamar loker milikmu sendiri.",
            },
            { status: 403 }
        );
    }

    // =================================================
    // 7. Pemeriksaan riwayat lamaran
    // =================================================

    const { data: existing, error: existingError } =
        await supabase
            .from("applications")
            .select("id, status, attempt_count")
            .eq("job_id", jobId)
            .eq("applicant_id", auth.user.id)
            .maybeSingle();

    if (existingError) {
        console.warn(
            "[applications] application lookup failed:",
            existingError.message
        );

        return NextResponse.json(
            { error: "Gagal memeriksa riwayat lamaran." },
            { status: 500 }
        );
    }

    if (existing) {
        // Lamaran yang masih aktif atau sudah final
        // tidak boleh dikirim ulang.

        if (existing.status !== "withdrawn") {
            return NextResponse.json(
                {
                    error: "Kamu sudah melamar loker ini.",
                    code: "APPLICATION_ALREADY_EXISTS",
                },
                { status: 409 }
            );
        }

        // Maksimal dua percobaan.

        if (
            existing.attempt_count >=
            MAX_APPLICATION_ATTEMPTS
        ) {
            return NextResponse.json(
                {
                    error: "Kamu sudah menggunakan seluruh kesempatan melamar lowongan ini.",
                    code: "APPLICATION_LIMIT_REACHED",
                },
                { status: 409 }
            );
        }

        // Melamar ulang harus merupakan aksi yang
        // disengaja, bukan pengiriman request lama.

        if (!isReapply) {
            return NextResponse.json(
                {
                    error: "Lamaran sebelumnya telah dibatalkan. Gunakan opsi lamar kembali.",
                    code: "REAPPLY_REQUIRED",
                    canReapply: true,
                    remainingAttempts:
                        MAX_APPLICATION_ATTEMPTS -
                        existing.attempt_count,
                },
                { status: 409 }
            );
        }
    } else if (isReapply) {
        return NextResponse.json(
            {
                error: "Tidak ada lamaran sebelumnya untuk diajukan kembali.",
                code: "APPLICATION_NOT_FOUND",
            },
            { status: 404 }
        );
    }

    // =================================================
    // 8. Upload CV
    // =================================================

    let cvPath: string | null = null;

    if (hasCv && cvBytes && cvDetected) {
        cvPath =
            `${auth.user.id}/${jobId}-` +
            `${Date.now()}-${crypto.randomUUID()}.${cvDetected.ext}`;

        const { error: uploadError } =
            await supabase.storage
                .from("cv-uploads")
                .upload(cvPath, cvBytes, {
                    contentType: cvDetected.mime,
                    upsert: false,
                });

        if (uploadError) {
            console.warn(
                "[applications] CV upload failed:",
                uploadError.message
            );

            return NextResponse.json(
                {
                    error: "Gagal mengunggah file CV. Silakan coba lagi.",
                },
                { status: 400 }
            );
        }
    }

    // Membersihkan CV baru jika database secara
    // pasti menolak penyimpanan lamaran.

    async function cleanupUploadedCv() {
        if (!cvPath) return;

        try {
            const { error } = await supabase.storage
                .from("cv-uploads")
                .remove([cvPath]);

            if (error) {
                console.warn(
                    "[applications] CV cleanup failed:",
                    error.message
                );
            }
        } catch {
            console.warn(
                "[applications] CV cleanup request failed"
            );
        }
    }

    // =================================================
    // 9. Melamar kembali
    // =================================================

    if (existing && isReapply) {
        const { data, error } = await supabase.rpc(
            "reapply_to_job",
            {
                p_job_id: jobId,
                p_message: message || null,
                p_cv_url: cvPath,
            }
        );

        if (error) {
            const knownError =
                error.code === "P0001"
                    ? REAPPLY_ERRORS[error.message]
                    : undefined;

            if (knownError) {
                await cleanupUploadedCv();

                return NextResponse.json(
                    {
                        error: knownError.message,
                        code: error.message,
                    },
                    { status: knownError.status }
                );
            }

            console.warn(
                "[applications] reapply failed:",
                error.message
            );

            return NextResponse.json(
                {
                    error: "Gagal mengajukan lamaran kembali. Silakan periksa status lamaranmu.",
                },
                { status: 500 }
            );
        }

        return NextResponse.json(
            {
                ...data,
                reapplied: true,
            },
            { status: 200 }
        );
    }

    // =================================================
    // 10. Melamar pertama kali
    // =================================================

    const { error: insertError } = await supabase
        .from("applications")
        .insert({
            job_id: jobId,
            applicant_id: auth.user.id,
            message: message || null,
            cv_url: cvPath,
        });

    if (insertError) {
        if (insertError.code === "23505") {
            await cleanupUploadedCv();

            return NextResponse.json(
                {
                    error: "Kamu sudah melamar loker ini.",
                    code: "APPLICATION_ALREADY_EXISTS",
                },
                { status: 409 }
            );
        }

        if (insertError.code === "42501") {
            await cleanupUploadedCv();

            return NextResponse.json(
                {
                    error: "Lamaran ditolak. Loker mungkin sudah ditutup.",
                },
                { status: 403 }
            );
        }

        if (
            insertError.code === "23503" ||
            insertError.code === "23514" ||
            insertError.code === "23502"
        ) {
            await cleanupUploadedCv();
        }

        console.warn(
            "[applications] insert failed:",
            insertError.message
        );

        return NextResponse.json(
            {
                error: "Gagal mengirim lamaran. Silakan periksa status lamaranmu.",
            },
            { status: 500 }
        );
    }

    // =================================================
    // 11. Lamaran berhasil dikirim
    // =================================================

    return NextResponse.json(
        {
            ok: true,
            reapplied: false,
            status: "pending",
            attemptCount: 1,
            remainingAttempts: 1,
        },
        { status: 201 }
    );
}