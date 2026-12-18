import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getPostAuthRedirectPath } from "@/app/lib/supabase/profile";
import { clearRecoveryCookie } from "@/app/lib/auth/password-reset";

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
        return NextResponse.json(
            { error: "Email dan password wajib diisi." },
            { status: 400 }
        );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    });

    if (error || !data.user) {
        let message = error?.message ?? "Gagal masuk.";
        if (error?.message === "Invalid login credentials") {
            message = "Email atau password salah.";
        } else if (error?.message === "Email not confirmed") {
            message = "Email kamu belum dikonfirmasi. Cek inbox emailmu.";
        }

        return NextResponse.json({ error: message }, { status: 401 });
    }

    const redirectTo = await getPostAuthRedirectPath(supabase, data.user.id);
    const response = NextResponse.json({ ok: true, redirectTo });
    clearRecoveryCookie(response);
    return response;
}
