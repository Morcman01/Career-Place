import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getPostAuthRedirectPath } from "@/app/lib/supabase/profile";

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (username.length < 3) {
        return NextResponse.json(
            { error: "Username minimal 3 karakter." },
            { status: 400 }
        );
    }
    if (!email) {
        return NextResponse.json(
            { error: "Email wajib diisi." },
            { status: 400 }
        );
    }
    if (password.length < 8) {
        return NextResponse.json(
            { error: "Password minimal 8 karakter." },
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
