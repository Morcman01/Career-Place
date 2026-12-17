import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { invalidateUserProfileCache } from "@/app/lib/supabase/profile";
import { validateBioInput } from "@/app/lib/validation/profile";

export async function PATCH(request: Request) {
    const body = await request.json().catch(() => null);
    const rawBio =
        body && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>).bio
            : undefined;

    const validation = validateBioInput(rawBio);
    if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { data, error } = await supabase
        .from("profiles")
        .update({
            bio: validation.bio ? validation.bio : null,
        })
        .eq("id", auth.user.id)
        .select("id, bio");

    if (error) {
        if (error.code === "42703" || error.code === "PGRST204") {
            return NextResponse.json(
                {
                    error: "Fitur biodata belum aktif di database. Jalankan migration user_bio terlebih dahulu.",
                },
                { status: 503 }
            );
        }
        console.warn("[profile/bio] PATCH failed:", error.message);
        return NextResponse.json(
            { error: "Gagal menyimpan biodata." },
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

    return NextResponse.json({
        ok: true,
        bio: data[0]?.bio ?? "",
    });
}
