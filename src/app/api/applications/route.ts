import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CV_BYTES = 5 * 1024 * 1024;
const CV_TYPES: Record<string, string> = {
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        "docx",
};

export async function POST(request: Request) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
        return NextResponse.json(
            { error: "Kamu belum login." },
            { status: 401 }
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

    if (typeof jobId !== "string" || !UUID_RE.test(jobId)) {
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
    if (hasCv) {
        if (!CV_TYPES[cv.type]) {
            return NextResponse.json(
                { error: "CV harus berformat PDF atau Word (.doc/.docx)." },
                { status: 400 }
            );
        }
        if (cv.size > MAX_CV_BYTES) {
            return NextResponse.json(
                { error: "Ukuran CV maksimal 5 MB." },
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
    if (job.employer_id === user.id) {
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
        .eq("applicant_id", user.id)
        .maybeSingle();

    if (existing) {
        return NextResponse.json(
            { error: "Kamu sudah melamar loker ini." },
            { status: 409 }
        );
    }

    // Unggah CV (kalau ada) ke folder atas nama user
    let cvPath: string | null = null;
    if (hasCv) {
        cvPath = `${user.id}/${jobId}-${Date.now()}.${CV_TYPES[cv.type]}`;
        const { error: uploadError } = await supabase.storage
            .from("cv-uploads")
            .upload(cvPath, cv, { contentType: cv.type, upsert: false });

        if (uploadError) {
            return NextResponse.json(
                { error: "Gagal mengunggah CV: " + uploadError.message },
                { status: 400 }
            );
        }
    }

    const { error: insertError } = await supabase
        .from("applications")
        .insert({
            job_id: jobId,
            applicant_id: user.id,
            message: message || null,
            cv_url: cvPath,
        });

    if (insertError) {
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
        return NextResponse.json(
            { error: insertError.message },
            { status: 400 }
        );
    }

    return NextResponse.json({ ok: true }, { status: 201 });
}