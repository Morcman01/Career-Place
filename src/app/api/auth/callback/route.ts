import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getPostAuthRedirectPath } from "@/app/lib/supabase/profile";

function getSafeBaseOrigin(requestOrigin: string): string {
    const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (configured) {
        try {
            return new URL(configured).origin;
        } catch {
            // Fall back to request origin if env var is malformed
        }
    }
    return requestOrigin;
}

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url);
    const baseOrigin = getSafeBaseOrigin(origin);
    const code = searchParams.get("code");
    const oauthError =
        searchParams.get("error_description") ?? searchParams.get("error");
    const rawNext = searchParams.get("next") ?? "/";
    const next =
        rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

    if (oauthError) {
        console.warn("[auth/callback] OAuth provider error:", oauthError);
        const loginUrl = new URL("/login", baseOrigin);
        loginUrl.searchParams.set("error", "oauth_denied");
        return NextResponse.redirect(loginUrl);
    }

    if (code) {
        const supabase = await createClient();
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);

        if (!error && data.user) {
            const destination = await getPostAuthRedirectPath(
                supabase,
                data.user.id,
                next
            );
            return NextResponse.redirect(`${baseOrigin}${destination}`);
        }

        console.warn("[auth/callback] exchangeCodeForSession failed:", error?.message);
        const loginUrl = new URL("/login", baseOrigin);
        loginUrl.searchParams.set("error", "oauth_failed");
        return NextResponse.redirect(loginUrl);
    }

    const loginUrl = new URL("/login", baseOrigin);
    loginUrl.searchParams.set("error", "oauth_missing_code");
    return NextResponse.redirect(loginUrl);
}
