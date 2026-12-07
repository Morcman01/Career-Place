import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getPostAuthRedirectPath } from "@/app/lib/supabase/profile";
import { validateUsernameInput } from "@/app/lib/validation/profile";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const usernameCheck = validateUsernameInput(body?.username);
    if (!usernameCheck.ok) {
        return NextResponse.json(
            { error: usernameCheck.error },
            { status: 400 }
        );
    }
    const username = usernameCheck.username;
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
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
