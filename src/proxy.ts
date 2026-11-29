import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { isUserProfileCompleted } from "@/app/lib/supabase/profile";

function redirectTo(
    request: NextRequest,
    response: NextResponse,
    path: string
) {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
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

    const isAuthPage =
        pathname.startsWith("/login") || pathname.startsWith("/register");
    const isOnboarding = pathname.startsWith("/onboarding");

    if (!user) {
        if (transientError) return response;
        if (isAuthPage) return response;
        return redirectTo(request, response, "/login");
    }

    const completed = await isUserProfileCompleted(supabase, user.id);

    if (!completed && !isOnboarding) {
        return redirectTo(request, response, "/onboarding");
    }

    if (completed && (isOnboarding || isAuthPage)) {
        return redirectTo(request, response, "/");
    }

    return response;
    }

    export const config = {
    matcher: [
        "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)",
    ],
};