import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";

export async function GET() {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return NextResponse.json(
                { error: "Koneksi ke server autentikasi terganggu. Coba muat ulang." },
                { status: 503 }
            );
        }
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const googleName =
        user.user_metadata?.full_name ?? user.user_metadata?.name ?? "";

    return NextResponse.json({
        fullName: typeof googleName === "string" ? googleName.trim() : "",
    });
}

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const birthDate = typeof body?.birthDate === "string" ? body.birthDate : "";
    const gender = typeof body?.gender === "string" ? body.gender : "";
    const province = typeof body?.province === "string" ? body.province.trim() : "";
    const city = typeof body?.city === "string" ? body.city.trim() : "";
    const rawPhone = typeof body?.phone === "string" ? body.phone : "";
    const phone = rawPhone.replace(/[\s-]/g, "");

    const fieldErrors: Record<string, string> = {};
    if (fullName.length < 3) {
        fieldErrors.fullName = "Nama lengkap minimal 3 karakter.";
    }
    if (!birthDate) {
        fieldErrors.birthDate = "Tanggal lahir wajib diisi.";
    } else if (new Date(birthDate) > new Date()) {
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
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return NextResponse.json(
                { error: "Koneksi ke server autentikasi terganggu. Coba muat ulang." },
                { status: 503 }
            );
        }
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
        .eq("id", user.id)
        .select("id");

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!data || data.length === 0) {
        return NextResponse.json(
            {
                error:
                    "Data tidak tersimpan. Kemungkinan aturan akses di database belum mengizinkan.",
            },
            { status: 403 }
        );
    }

    return NextResponse.json({ ok: true });
}
