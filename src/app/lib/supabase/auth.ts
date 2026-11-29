import type { AuthError, SupabaseClient } from "@supabase/supabase-js";

export type AuthenticatedUser = {
    id: string;
    email?: string;
    user_metadata: Record<string, unknown>;
};

type AuthCheckResult =
    | { user: AuthenticatedUser; transientError: false; error: null }
    | { user: null; transientError: boolean; error: AuthError | null };

function isTransientAuthError(error: AuthError | null): boolean {
    if (!error) return false;
    return (
        error.name === "AuthRetryableFetchError" ||
        error.status === 0 ||
        (typeof error.status === "number" && error.status >= 500)
    );
}

export async function getAuthenticatedUser(
    supabase: SupabaseClient
): Promise<AuthCheckResult> {
    let { data, error } = await supabase.auth.getClaims();

    // Retry once on stale keep-alive socket / transient network error
    if (!data?.claims && isTransientAuthError(error)) {
        const retry = await supabase.auth.getClaims();
        data = retry.data;
        error = retry.error;
    }

    if (data?.claims?.sub) {
        const claims = data.claims as Record<string, unknown>;
        const metadata =
            claims.user_metadata &&
            typeof claims.user_metadata === "object" &&
            !Array.isArray(claims.user_metadata)
                ? (claims.user_metadata as Record<string, unknown>)
                : {};

        return {
            user: {
                id: String(claims.sub),
                email: typeof claims.email === "string" ? claims.email : undefined,
                user_metadata: metadata,
            },
            transientError: false,
            error: null,
        };
    }

    const transientError = isTransientAuthError(error);
    if (error && error.name !== "AuthSessionMissingError") {
        console.warn("[auth] getClaims failed:", {
            name: error.name,
            status: error.status,
            code: error.code,
            message: error.message,
        });
    }

    return { user: null, transientError, error };
}
