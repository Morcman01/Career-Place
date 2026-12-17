import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { invalidateUserProfileCache } from "@/app/lib/supabase/profile";
import { validateOnboardingProfileInput } from "@/app/lib/validation/profile";
import {
    getSkillsCatalog,
    getUserSkills,
    replaceUserSkills,
} from "@/app/lib/skills/queries";

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const [catalogRes, userSkillsRes, bioRes] = await Promise.all([
        getSkillsCatalog(supabase),
        getUserSkills(supabase, auth.user.id),
        supabase
            .from("profiles")
            .select("bio")
            .eq("id", auth.user.id)
            .maybeSingle(),
    ]);

    const googleName =
        auth.user.user_metadata?.full_name ??
        auth.user.user_metadata?.name ??
        "";

    return NextResponse.json({
        fullName: typeof googleName === "string" ? googleName.trim() : "",
        bio:
            !bioRes.error && typeof bioRes.data?.bio === "string"
                ? bioRes.data.bio
                : "",
        skillsCatalog: catalogRes.skills,
        selectedSkillIds: userSkillsRes.skills.map((s) => s.id),
    });
}

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const validation = validateOnboardingProfileInput(
        body && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : null
    );

    if (!validation.ok) {
        return NextResponse.json(
            { fieldErrors: validation.fieldErrors },
            { status: 400 }
        );
    }

    const { fullName, birthDate, gender, province, city, phone, bio, skillIds } =
        validation.data;

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const profileUpdatePayload: Record<string, string | null> = {
        full_name: fullName,
        birth_date: birthDate,
        gender,
        province,
        city,
        phone,
    };
    if (bio !== undefined) {
        profileUpdatePayload.bio = bio ? bio : null;
    }

    let { data, error } = await supabase
        .from("profiles")
        .update(profileUpdatePayload)
        .eq("id", auth.user.id)
        .select("id");

    // If bio column migration is not yet applied and bio is empty, retry without bio
    if (
        error &&
        (error.code === "42703" || error.code === "PGRST204") &&
        "bio" in profileUpdatePayload &&
        !bio
    ) {
        delete profileUpdatePayload.bio;
        const retryRes = await supabase
            .from("profiles")
            .update(profileUpdatePayload)
            .eq("id", auth.user.id)
            .select("id");
        data = retryRes.data;
        error = retryRes.error;
    }

    if (error) {
        if (error.code === "42703" || error.code === "PGRST204") {
            return NextResponse.json(
                {
                    error: "Fitur biodata belum aktif di database. Jalankan migration user_bio terlebih dahulu.",
                    fieldErrors: {
                        bio: "Kolom biodata belum tersedia di database.",
                    },
                },
                { status: 503 }
            );
        }
        console.warn("[profile/onboarding] POST failed:", error.message);
        return NextResponse.json(
            { error: "Gagal menyimpan data profil." },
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

    if (skillIds !== undefined) {
        const skillsResult = await replaceUserSkills(supabase, skillIds);
        if (!skillsResult.ok) {
            // Optional 0 skills should not block onboarding if migration is not yet applied
            if (!(skillIds.length === 0 && skillsResult.status === 503)) {
                return NextResponse.json(
                    {
                        error: skillsResult.error,
                        fieldErrors: { skillIds: skillsResult.error },
                    },
                    { status: skillsResult.status }
                );
            }
        }
    }

    invalidateUserProfileCache(auth.user.id);

    return NextResponse.json({ ok: true });
}
