import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { checkUserProfileCompleted } from "@/app/lib/supabase/profile";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import {
    RECOVERY_COOKIE_NAME,
    clearRecoveryCookie,
    verifyRecoveryCookieValue,
} from "@/app/lib/auth/password-reset";

function redirectTo(
    request: NextRequest,
    response: NextResponse,
    path: string,
    search = ""
) {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = search;
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
}

export async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;
    if (pathname.startsWith("/api/")) {
        return NextResponse.next();
    }

    let response = NextResponse.next({ request });

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll: () => request.cookies.getAll(),
                setAll: (cookiesToSet) => {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    );
                    response = NextResponse.next({ request });
                    cookiesToSet.forEach(({ name, value, options }) =>
                        response.cookies.set(name, value, options)
                    );
                },
            },
        }
    );

    const { user, transientError } = await getAuthenticatedUser(supabase);

    const isForgotPasswordPage = pathname.startsWith("/forgot-password");
    const isAuthPage =
        pathname.startsWith("/login") ||
        pathname.startsWith("/register") ||
        isForgotPasswordPage;
    const isOnboarding = pathname.startsWith("/onboarding");
    const isBannedPage = pathname.startsWith("/banned");

    if (!user) {
        if (transientError) return new Response("Layanan autentikasi sementara tidak tersedia.", { status: 503 });
        if (isAuthPage) return response;
        return redirectTo(request, response, "/login");
    }

    // Lock OTP password-recovery sessions exclusively to /forgot-password until completed or cancelled
    const rawRecoveryCookie = request.cookies.get(RECOVERY_COOKIE_NAME)?.value;
    if (rawRecoveryCookie) {
        const recoveryState =
            await verifyRecoveryCookieValue(rawRecoveryCookie);

        if (
            recoveryState.status === "valid" &&
            recoveryState.userId === user.id
        ) {
            if (isForgotPasswordPage) {
                return response;
            }
            return redirectTo(request, response, "/forgot-password");
        }

        if (
            recoveryState.status === "expired" &&
            recoveryState.userId === user.id
        ) {
            await supabase.auth.signOut().catch(() => null);
            clearRecoveryCookie(response);
            return redirectTo(
                request,
                response,
                "/forgot-password",
                "?expired=1"
            );
        }

        clearRecoveryCookie(response);
    }

    const accountFailure = await getAccountAccessFailure(supabase, user.id);

    if (accountFailure?.status === 503) {
        return new Response(accountFailure.error, {
            status: 503,
            headers: { "Cache-Control": "no-store" },
        });
    }

    const banned = accountFailure?.status === 403;
    if (banned) {
        if (isBannedPage) return response;
        return redirectTo(request, response, "/banned");
    }

    if (isBannedPage) {
        return redirectTo(request, response, "/");
    }

    const profileStatus = await checkUserProfileCompleted(supabase, user.id);

    // Do not falsely bounce onboarded users to /onboarding on transient DB errors
    if (profileStatus === "error") {
        return response;
    }

    if (profileStatus === "incomplete" && !isOnboarding) {
        return redirectTo(request, response, "/onboarding");
    }

    if (profileStatus === "completed" && (isOnboarding || isAuthPage)) {
        return redirectTo(request, response, "/");
    }

    return response;
}

export const config = {
    matcher: [
        "/((?!api/|_next/static|_next/image|favicon.ico|robots\\.txt$|sitemap\\.xml$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)",
    ],
};
