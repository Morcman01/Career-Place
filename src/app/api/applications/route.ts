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
const MAX_REQUEST_BYTES = MAX_CV_BYTES + 1024 * 1024; // 5 MB file + multipart overhead

export async function POST(request: Request) {
    if (isContentLengthTooLarge(request, MAX_REQUEST_BYTES)) {
        return NextResponse.json(
            { error: "Ukuran request terlalu besar (maksimal 5 MB untuk CV)." },
            { status: 413 }
        );
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    if (await isUserBanned(supabase, auth.user.id)) {
        return NextResponse.json(
            { error: "Akunmu sedang diblokir dan tidak dapat melamar pekerjaan." },
            { status: 403 }
        );
    }

    const profileStatus = await checkUserProfileCompleted(
        supabase,
        auth.user.id
    );
    if (profileStatus === "error") {
        return NextResponse.json(
            { error: "Gagal memverifikasi status profil. Silakan coba lagi." },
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

    if (!isValidUuid(jobId)) {
        return NextResponse.json(
            { error: "Loker tidak valid." },
            { status: 400 }
        );
    }

    const message = typeof messageRaw === "string" ? messageRaw.trim() : "";
    if (message.length > 1000) {
        return NextResponse.json(
            { error: "Catatan maksimal 1000 karakter." },
            { status: 400 }
        );
    }

    const hasCv = cv instanceof File && cv.size > 0;
    let cvBytes: Uint8Array | null = null;
    let cvDetected: ReturnType<typeof detectCvFileType> = null;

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

    // Loker harus ada dan masih terbuka
    const { data: job } = await supabase
        .from("job_listings")
        .select("id, employer_id, status")
        .eq("id", jobId)
        .maybeSingle();

    if (!job || job.status !== "open") {
        return NextResponse.json(
            { error: "Loker tidak ditemukan atau sudah ditutup." },
            { status: 404 }
        );
    }
    if (job.employer_id === auth.user.id) {
        return NextResponse.json(
            { error: "Kamu tidak bisa melamar loker milikmu sendiri." },
            { status: 403 }
        );
    }

    // Cek lamaran ganda sebelum mengunggah file
    const { data: existing } = await supabase
        .from("applications")
        .select("id")
        .eq("job_id", jobId)
        .eq("applicant_id", auth.user.id)
        .maybeSingle();

    if (existing) {
        return NextResponse.json(
            { error: "Kamu sudah melamar loker ini." },
            { status: 409 }
        );
    }

    // Unggah CV (kalau ada) ke folder atas nama user
    let cvPath: string | null = null;
    if (hasCv && cvBytes && cvDetected) {
        cvPath = `${auth.user.id}/${jobId}-${Date.now()}.${cvDetected.ext}`;
        const { error: uploadError } = await supabase.storage
            .from("cv-uploads")
            .upload(cvPath, cvBytes, {
                contentType: cvDetected.mime,
                upsert: false,
            });

        if (uploadError) {
            console.warn("[applications] CV upload failed:", uploadError.message);
            return NextResponse.json(
                { error: "Gagal mengunggah file CV. Silakan coba lagi." },
                { status: 400 }
            );
        }
    }

    const { error: insertError } = await supabase
        .from("applications")
        .insert({
            job_id: jobId,
            applicant_id: auth.user.id,
            message: message || null,
            cv_url: cvPath,
        });

    if (insertError) {
        // Roll back newly uploaded CV so we never leave orphaned files in storage
        if (cvPath) {
            await supabase.storage
                .from("cv-uploads")
                .remove([cvPath])
                .catch(() => {});
        }

        if (insertError.code === "23505") {
            return NextResponse.json(
                { error: "Kamu sudah melamar loker ini." },
                { status: 409 }
            );
        }
        if (insertError.code === "42501") {
            return NextResponse.json(
                { error: "Lamaran ditolak. Loker mungkin sudah ditutup." },
                { status: 403 }
            );
        }
        console.warn("[applications] insert failed:", insertError.message);
        return NextResponse.json(
            { error: "Gagal mengirim lamaran. Silakan coba lagi." },
            { status: 500 }
        );
    }

    return NextResponse.json({ ok: true }, { status: 201 });
}
