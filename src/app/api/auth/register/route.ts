import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getPostAuthRedirectPath } from "@/app/lib/supabase/profile";

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const username =
        typeof body?.username === "string" ? body.username.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (username.length < 3 || username.length > 30) {
        return NextResponse.json(
            { error: "Username harus terdiri dari 3 sampai 30 karakter." },
            { status: 400 }
        );
    }
    if (!USERNAME_RE.test(username)) {
        return NextResponse.json(
            {
                error: "Username hanya boleh berisi huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).",
            },
            { status: 400 }
        );
    }
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
        return NextResponse.json(
            { error: "Format email tidak valid." },
            { status: 400 }
        );
    }
    if (password.length < 8) {
        return NextResponse.json(
            { error: "Password minimal 8 karakter." },
            { status: 400 }
        );
    }
    if (password.length > 128) {
        return NextResponse.json(
            { error: "Password maksimal 128 karakter." },
            { status: 400 }
        );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username } },
    });

    if (error) {
        if (error.message.includes("Database error saving new user")) {
            return NextResponse.json(
                { error: "Username sudah dipakai, silakan ganti username lain." },
                { status: 400 }
            );
        }
        return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (data.session && data.user) {
        const redirectTo = await getPostAuthRedirectPath(supabase, data.user.id);
        return NextResponse.json({ ok: true, hasSession: true, redirectTo });
    }

    return NextResponse.json({
        ok: true,
        hasSession: false,
        info: "Akun dibuat. Cek email kamu untuk konfirmasi, lalu login.",
    });
}
