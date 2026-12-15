import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import {
    isContentLengthTooLarge,
    isPdfBytes,
} from "@/app/lib/validation/common";

const PROFILE_CV_BUCKET = "profile-cvs";
const MAX_CV_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_REQUEST_BYTES = MAX_CV_BYTES + 1024 * 1024;
const SIGNED_URL_EXPIRES_IN = 5 * 60; // 5 minutes

function sanitizePdfFilename(rawName: string): string {
    const base = rawName.split(/[\\/]/).pop()?.trim() || "CV.pdf";
    const cleaned = base.replace(/[^\w.\-\s()]/g, "_").slice(0, 120);
    return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

function isMissingColumnError(
    error: { code?: string; message?: string } | null
): boolean {
    if (!error) return false;
    return (
        error.code === "42703" ||
        error.code === "PGRST204" ||
        Boolean(error.message?.includes("cv_url"))
    );
}

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { data, error } = await supabase
        .from("profiles")
        .select("cv_url, cv_filename, cv_updated_at")
        .eq("id", auth.user.id)
        .maybeSingle();

    if (error) {
        if (isMissingColumnError(error)) {
            return NextResponse.json(
                {
                    error: "Kolom CV di database belum tersedia. Jalankan migrasi SQL terlebih dahulu.",
                },
                { status: 503 }
            );
        }
        console.warn("[profile/cv] GET failed:", error.message);
        return NextResponse.json(
            { error: "Gagal memuat data CV." },
            { status: 500 }
        );
    }

    if (!data?.cv_url) {
        return NextResponse.json({
            hasCv: false,
            filename: null,
            updatedAt: null,
            downloadUrl: null,
        });
    }

    const filename = data.cv_filename || "CV.pdf";
    const { data: signed } = await supabase.storage
        .from(PROFILE_CV_BUCKET)
        .createSignedUrl(data.cv_url, SIGNED_URL_EXPIRES_IN, {
            download: filename,
        });

    return NextResponse.json({
        hasCv: true,
        filename,
        updatedAt: data.cv_updated_at ?? null,
        downloadUrl: signed?.signedUrl ?? null,
    });
}

export async function POST(request: Request) {
    if (isContentLengthTooLarge(request, MAX_REQUEST_BYTES)) {
        return NextResponse.json(
            { error: "Ukuran file CV maksimal 5 MB." },
            { status: 413 }
        );
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const form = await request.formData().catch(() => null);
    if (!form) {
        return NextResponse.json(
            { error: "Data unggahan CV tidak terbaca." },
            { status: 400 }
        );
    }

    const file = form.get("cv");
    if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json(
            { error: "File CV (PDF) wajib dipilih." },
            { status: 400 }
        );
    }

    if (file.size > MAX_CV_BYTES) {
        return NextResponse.json(
            { error: "Ukuran file CV maksimal 5 MB." },
            { status: 400 }
        );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isPdfBytes(bytes)) {
        return NextResponse.json(
            { error: "File yang dipilih bukan dokumen PDF yang valid." },
            { status: 400 }
        );
    }

    const { data: currentProfile, error: readError } = await supabase
        .from("profiles")
        .select("cv_url")
        .eq("id", auth.user.id)
        .maybeSingle();

    if (readError) {
        if (isMissingColumnError(readError)) {
            return NextResponse.json(
                {
                    error: "Kolom CV di tabel profiles belum tersedia. Jalankan migrasi SQL terlebih dahulu.",
                },
                { status: 503 }
            );
        }
        console.warn("[profile/cv] read failed:", readError.message);
        return NextResponse.json(
            { error: "Gagal membaca data profil." },
            { status: 500 }
        );
    }

    const oldCvPath =
        typeof currentProfile?.cv_url === "string" &&
        currentProfile.cv_url.startsWith(`${auth.user.id}/`)
            ? currentProfile.cv_url
            : null;

    const objectPath = `${auth.user.id}/cv-${Date.now()}.pdf`;
    const filename = sanitizePdfFilename(file.name);

    const { error: uploadError } = await supabase.storage
        .from(PROFILE_CV_BUCKET)
        .upload(objectPath, bytes, {
            contentType: "application/pdf",
            upsert: false,
        });

    if (uploadError) {
        const isRlsDenied =
            uploadError.message.toLowerCase().includes("row-level security") ||
            uploadError.message.toLowerCase().includes("policy");
        console.warn("[profile/cv] upload failed:", uploadError.message);
        return NextResponse.json(
            {
                error: isRlsDenied
                    ? "Izin unggah CV di Supabase Storage (RLS) belum diaktifkan."
                    : "Gagal mengunggah CV. Silakan coba lagi.",
            },
            { status: isRlsDenied ? 403 : 400 }
        );
    }

    const nowIso = new Date().toISOString();
    const { data: updatedRows, error: updateError } = await supabase
        .from("profiles")
        .update({
            cv_url: objectPath,
            cv_filename: filename,
            cv_updated_at: nowIso,
        })
        .eq("id", auth.user.id)
        .select("id");

    if (updateError || !updatedRows || updatedRows.length === 0) {
        await supabase.storage
            .from(PROFILE_CV_BUCKET)
            .remove([objectPath])
            .catch(() => {});

        if (updateError) {
            console.warn("[profile/cv] DB update failed:", updateError.message);
        }
        return NextResponse.json(
            { error: "Gagal menyimpan data CV ke profil." },
            { status: updateError ? 500 : 403 }
        );
    }

    if (oldCvPath && oldCvPath !== objectPath) {
        await supabase.storage
            .from(PROFILE_CV_BUCKET)
            .remove([oldCvPath])
            .catch(() => {});
    }

    const { data: signed } = await supabase.storage
        .from(PROFILE_CV_BUCKET)
        .createSignedUrl(objectPath, SIGNED_URL_EXPIRES_IN, {
            download: filename,
        });

    return NextResponse.json({
        ok: true,
        cv: {
            hasCv: true,
            filename,
            updatedAt: nowIso,
            downloadUrl: signed?.signedUrl ?? null,
        },
    });
}

export async function DELETE() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { data: currentProfile, error: readError } = await supabase
        .from("profiles")
        .select("cv_url")
        .eq("id", auth.user.id)
        .maybeSingle();

    if (readError) {
        if (isMissingColumnError(readError)) {
            return NextResponse.json(
                {
                    error: "Kolom CV di tabel profiles belum tersedia. Jalankan migrasi SQL terlebih dahulu.",
                },
                { status: 503 }
            );
        }
        console.warn("[profile/cv] DELETE read failed:", readError.message);
        return NextResponse.json(
            { error: "Gagal menghapus CV." },
            { status: 500 }
        );
    }

    const oldCvPath =
        typeof currentProfile?.cv_url === "string" &&
        currentProfile.cv_url.startsWith(`${auth.user.id}/`)
            ? currentProfile.cv_url
            : null;

    const { error: updateError } = await supabase
        .from("profiles")
        .update({
            cv_url: null,
            cv_filename: null,
            cv_updated_at: null,
        })
        .eq("id", auth.user.id);

    if (updateError) {
        console.warn("[profile/cv] DELETE update failed:", updateError.message);
        return NextResponse.json(
            { error: "Gagal menghapus CV dari profil." },
            { status: 500 }
        );
    }

    if (oldCvPath) {
        await supabase.storage
            .from(PROFILE_CV_BUCKET)
            .remove([oldCvPath])
            .catch(() => {});
    }

    return NextResponse.json({
        ok: true,
        cv: {
            hasCv: false,
            filename: null,
            updatedAt: null,
            downloadUrl: null,
        },
    });
}
