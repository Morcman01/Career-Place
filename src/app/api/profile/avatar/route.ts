import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { invalidateUserProfileCache } from "@/app/lib/supabase/profile";
import {
    AVATAR_ALLOWED_TYPES,
    AVATAR_BUCKET,
    AVATAR_MAX_BYTES,
} from "@/app/lib/images/avatar";
import {
    detectImageInfo,
    isContentLengthTooLarge,
} from "@/app/lib/validation/common";

const MAX_REQUEST_BYTES = AVATAR_MAX_BYTES + 1024 * 1024;
const MAX_IMAGE_DIMENSION = 4096;

function extractOwnedAvatarObjectPath(
    avatarUrl: string | null | undefined,
    userId: string
): string | null {
    if (!avatarUrl) return null;
    const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
    const idx = avatarUrl.indexOf(marker);
    if (idx === -1) return null;

    const rawPath = avatarUrl.slice(idx + marker.length).split("?")[0];
    let decodedPath: string;
    try {
        decodedPath = decodeURIComponent(rawPath);
    } catch {
        return null;
    }

    if (!decodedPath.startsWith(`${userId}/`)) {
        return null;
    }
    return decodedPath;
}

export async function POST(request: Request) {
    if (isContentLengthTooLarge(request, MAX_REQUEST_BYTES)) {
        return NextResponse.json(
            { error: "Ukuran foto profil maksimal 2 MB." },
            { status: 413 }
        );
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const form = await request.formData().catch(() => null);
    if (!form) {
        return NextResponse.json(
            { error: "Data unggahan tidak terbaca." },
            { status: 400 }
        );
    }

    const file = form.get("avatar");
    if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json(
            { error: "File foto profil wajib dipilih." },
            { status: 400 }
        );
    }

    if (file.size > AVATAR_MAX_BYTES) {
        return NextResponse.json(
            { error: "Ukuran foto profil maksimal 2 MB." },
            { status: 400 }
        );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const imageInfo = detectImageInfo(bytes);

    if (!imageInfo || !AVATAR_ALLOWED_TYPES[imageInfo.mime]) {
        return NextResponse.json(
            { error: "Format foto profil harus JPG, PNG, atau WebP yang valid." },
            { status: 400 }
        );
    }

    if (
        imageInfo.width < 1 ||
        imageInfo.height < 1 ||
        imageInfo.width > MAX_IMAGE_DIMENSION ||
        imageInfo.height > MAX_IMAGE_DIMENSION
    ) {
        return NextResponse.json(
            {
                error: `Dimensi foto profil maksimal ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} piksel.`,
            },
            { status: 400 }
        );
    }

    const ext = AVATAR_ALLOWED_TYPES[imageInfo.mime];
    const objectPath = `${auth.user.id}/avatar-${Date.now()}.${ext}`;

    // Read existing avatar_url so we can clean up old files in our bucket after updating
    const { data: currentProfile } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", auth.user.id)
        .maybeSingle();

    const oldObjectPath = extractOwnedAvatarObjectPath(
        currentProfile?.avatar_url,
        auth.user.id
    );

    const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(objectPath, bytes, {
            contentType: imageInfo.mime,
            cacheControl: "31536000",
            upsert: false,
        });

    if (uploadError) {
        const isRlsDenied =
            uploadError.message.toLowerCase().includes("row-level security") ||
            uploadError.message.toLowerCase().includes("policy");
        console.warn("[profile/avatar] upload failed:", uploadError.message);
        return NextResponse.json(
            {
                error: isRlsDenied
                    ? "Izin unggah foto profil di Supabase Storage (RLS) belum diaktifkan."
                    : "Gagal mengunggah foto profil. Silakan coba lagi.",
            },
            { status: isRlsDenied ? 403 : 400 }
        );
    }

    const {
        data: { publicUrl },
    } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(objectPath);

    const { data: updatedRows, error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl })
        .eq("id", auth.user.id)
        .select("id");

    if (updateError || !updatedRows || updatedRows.length === 0) {
        // Roll back newly uploaded object so we do not leave orphaned files
        await supabase.storage
            .from(AVATAR_BUCKET)
            .remove([objectPath])
            .catch(() => {});

        if (updateError) {
            console.warn(
                "[profile/avatar] DB update failed:",
                updateError.message
            );
        }
        return NextResponse.json(
            { error: "Gagal menyimpan URL foto profil ke database." },
            { status: updateError ? 500 : 403 }
        );
    }

    if (oldObjectPath && oldObjectPath !== objectPath) {
        await supabase.storage
            .from(AVATAR_BUCKET)
            .remove([oldObjectPath])
            .catch(() => {});
    }

    invalidateUserProfileCache(auth.user.id);

    return NextResponse.json({ ok: true, avatarUrl: publicUrl });
}
