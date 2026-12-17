import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import {
    getDisplayName,
    requireAuthenticatedUser,
} from "@/app/lib/supabase/auth";
import {
    getUserProfileDetails,
    invalidateUserProfileCache,
} from "@/app/lib/supabase/profile";
import { validateOnboardingProfileInput } from "@/app/lib/validation/profile";

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { profile, error } = await getUserProfileDetails(supabase, auth.user);
    if (error || !profile) {
        return NextResponse.json(
            { error: error ?? "Gagal memuat profil pengguna." },
            { status: 500 }
        );
    }

    return NextResponse.json({
        id: auth.user.id,
        email: auth.user.email,
        name: getDisplayName(auth.user, profile.fullName),
        profile,
    });
}

export async function PATCH(request: Request) {
    const body = await request.json().catch(() => null);
    const validation = validateOnboardingProfileInput(
        body && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : null
    );

    if (!validation.ok) {
        return NextResponse.json(
            {
                error: "Data profil tidak valid.",
                fieldErrors: validation.fieldErrors,
            },
            { status: 400 }
        );
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { fullName, birthDate, gender, province, city, phone, bio } =
        validation.data;

    const updatePayload: Record<string, string | null> = {
        full_name: fullName,
        birth_date: birthDate,
        gender,
        province,
        city,
        phone,
    };
    if (bio !== undefined) {
        updatePayload.bio = bio ? bio : null;
    }

    const { data, error } = await supabase
        .from("profiles")
        .update(updatePayload)
        .eq("id", auth.user.id)
        .select("id");

    if (error) {
        console.warn("[profile/me] PATCH failed:", error.message);
        return NextResponse.json(
            { error: "Gagal menyimpan perubahan profil." },
            { status: 500 }
        );
    }

    if (!data || data.length === 0) {
        return NextResponse.json(
            {
                error: "Data tidak tersimpan. Kemungkinan aturan akses di database belum mengizinkan.",
            },
            { status: 403 }
        );
    }

    invalidateUserProfileCache(auth.user.id);

    const updated = await getUserProfileDetails(supabase, auth.user);
    if (updated.error || !updated.profile) {
        return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true, profile: updated.profile });
}
