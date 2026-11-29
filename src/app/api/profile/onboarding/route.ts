import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { invalidateUserProfileCache } from "@/app/lib/supabase/profile";
import { isValidIsoDate } from "@/app/lib/validation/job";

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const googleName =
        auth.user.user_metadata?.full_name ??
        auth.user.user_metadata?.name ??
        "";

    return NextResponse.json({
        fullName: typeof googleName === "string" ? googleName.trim() : "",
    });
}

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const fullName =
        typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const birthDate =
        typeof body?.birthDate === "string" ? body.birthDate.trim() : "";
    const gender = typeof body?.gender === "string" ? body.gender : "";
    const province =
        typeof body?.province === "string" ? body.province.trim() : "";
    const city = typeof body?.city === "string" ? body.city.trim() : "";
    const rawPhone = typeof body?.phone === "string" ? body.phone : "";
    const phone = rawPhone.replace(/[\s-]/g, "");

    const fieldErrors: Record<string, string> = {};
    if (fullName.length < 3) {
        fieldErrors.fullName = "Nama lengkap minimal 3 karakter.";
    }
    if (!birthDate) {
        fieldErrors.birthDate = "Tanggal lahir wajib diisi.";
    } else if (!isValidIsoDate(birthDate)) {
        fieldErrors.birthDate = "Format tanggal lahir tidak valid.";
    } else if (new Date(`${birthDate}T00:00:00.000Z`) > new Date()) {
        fieldErrors.birthDate = "Tanggal lahir tidak boleh di masa depan.";
    }
    if (gender !== "male" && gender !== "female") {
        fieldErrors.gender = "Pilih jenis kelamin.";
    }
    if (!province) {
        fieldErrors.province = "Provinsi wajib diisi.";
    }
    if (!city) {
        fieldErrors.city = "Kota atau kabupaten wajib diisi.";
    }
    if (!/^(\+62|62|0)8\d{8,12}$/.test(phone)) {
        fieldErrors.phone = "Nomor HP tidak valid. Contoh: 081234567890";
    }

    if (Object.keys(fieldErrors).length > 0) {
        return NextResponse.json({ fieldErrors }, { status: 400 });
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { data, error } = await supabase
        .from("profiles")
        .update({
            full_name: fullName,
            birth_date: birthDate,
            gender,
            province,
            city,
            phone,
        })
        .eq("id", auth.user.id)
        .select("id");

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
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

    return NextResponse.json({ ok: true });
}
