import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url);
    const code = searchParams.get("code");
    const oauthError = searchParams.get("error_description") ?? searchParams.get("error");
    const rawNext = searchParams.get("next") ?? "/";
    const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

    if (oauthError) {
        const loginUrl = new URL("/login", origin);
        loginUrl.searchParams.set("error", oauthError);
        return NextResponse.redirect(loginUrl);
    }

    if (code) {
        const supabase = await createClient();
        const { error } = await supabase.auth.exchangeCodeForSession(code);

        if (!error) {
            const forwardedHost = request.headers.get("x-forwarded-host");
            const isLocalEnv = process.env.NODE_ENV === "development";

            if (isLocalEnv) {
                return NextResponse.redirect(`${origin}${next}`);
            }
            if (forwardedHost) {
                return NextResponse.redirect(`https://${forwardedHost}${next}`);
            }
            return NextResponse.redirect(`${origin}${next}`);
        }

        const loginUrl = new URL("/login", origin);
        loginUrl.searchParams.set("error", error.message);
        return NextResponse.redirect(loginUrl);
    }

    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", "Kode autentikasi tidak ditemukan.");
    return NextResponse.redirect(loginUrl);
}
