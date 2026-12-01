import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { invalidateUserProfileCache } from "@/app/lib/supabase/profile";
import { formatShortDate } from "@/app/lib/format";
import {
    USERNAME_CHANGE_COOLDOWN_MS,
    getUsernameChangeCooldown,
    validateUsernameInput,
} from "@/app/lib/validation/profile";

function isMissingColumnError(
    error: { code?: string; message?: string } | null
): boolean {
    if (!error) return false;
    return (
        error.code === "42703" ||
        error.code === "PGRST204" ||
        Boolean(error.message?.includes("username_changed_at"))
    );
}

export async function PATCH(request: Request) {
    const body = await request.json().catch(() => null);
    const validation = validateUsernameInput(body?.username);
    if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const nextUsername = validation.username;

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { data: currentProfile, error: readError } = await supabase
        .from("profiles")
        .select("username, username_changed_at")
        .eq("id", auth.user.id)
        .maybeSingle();

    if (readError) {
        if (isMissingColumnError(readError)) {
            return NextResponse.json(
                {
                    error: "Kolom username_changed_at belum tersedia di database. Jalankan query SQL migrasi terlebih dahulu.",
                },
                { status: 503 }
            );
        }
        console.warn("[profile/username] read failed:", readError.message);
        return NextResponse.json(
            { error: "Gagal memuat data profil saat ini." },
            { status: 500 }
        );
    }

    if (
        typeof currentProfile?.username === "string" &&
        currentProfile.username.trim() === nextUsername
    ) {
        return NextResponse.json(
            { error: "Username baru harus berbeda dari username saat ini." },
            { status: 400 }
        );
    }

    const cooldown = getUsernameChangeCooldown(
        currentProfile?.username_changed_at
    );
    if (!cooldown.canChange) {
        const nextDateLabel = formatShortDate(cooldown.nextAllowedAt);
        return NextResponse.json(
            {
                error: `Username hanya dapat diubah sekali setiap 2 minggu. Kamu dapat mengubahnya lagi pada ${nextDateLabel} (${cooldown.remainingDays} hari lagi).`,
                nextAllowedAt: cooldown.nextAllowedAt,
                remainingDays: cooldown.remainingDays,
            },
            { status: 429 }
        );
    }

    const cutoffIso = new Date(
        Date.now() - USERNAME_CHANGE_COOLDOWN_MS
    ).toISOString();

    // Update only `username`; the DB trigger sets `username_changed_at := now()`
    // so authenticated users do not even need UPDATE privilege on `username_changed_at`.
    const { data: updatedRows, error: updateError } = await supabase
        .from("profiles")
        .update({ username: nextUsername })
        .eq("id", auth.user.id)
        .or(`username_changed_at.is.null,username_changed_at.lte.${cutoffIso}`)
        .select("username, username_changed_at");

    if (updateError) {
        if (updateError.code === "23505") {
            return NextResponse.json(
                {
                    error: "Username sudah dipakai pengguna lain, silakan pilih username lain.",
                },
                { status: 409 }
            );
        }
        if (
            updateError.code === "P0001" &&
            updateError.message.toLowerCase().includes("2 weeks")
        ) {
            return NextResponse.json(
                {
                    error: "Username hanya dapat diubah sekali setiap 2 minggu.",
                },
                { status: 429 }
            );
        }
        if (updateError.code === "23514") {
            console.warn(
                "[profile/username] 23514 check constraint:",
                updateError.message
            );
            return NextResponse.json(
                { error: "Format username tidak valid." },
                { status: 400 }
            );
        }
        if (updateError.code === "42501") {
            console.warn(
                "[profile/username] 42501 permission/RLS denied:",
                updateError.message
            );
            return NextResponse.json(
                { error: "Kamu tidak memiliki izin untuk mengubah username." },
                { status: 403 }
            );
        }
        console.warn(
            "[profile/username] update failed:",
            updateError.code,
            updateError.message
        );
        return NextResponse.json(
            { error: "Gagal mengubah username. Silakan coba lagi." },
            { status: 500 }
        );
    }

    if (!updatedRows || updatedRows.length === 0) {
        return NextResponse.json(
            {
                error: "Username baru saja diubah dan hanya dapat diganti sekali setiap 2 minggu.",
            },
            { status: 429 }
        );
    }

    // Best-effort sync of auth user_metadata so JWT metadata stays up to date
    await supabase.auth
        .updateUser({ data: { username: nextUsername } })
        .catch(() => {});

    invalidateUserProfileCache(auth.user.id);

    return NextResponse.json({
        ok: true,
        username: updatedRows[0].username,
        usernameChangedAt: updatedRows[0].username_changed_at,
    });
}
