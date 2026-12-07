import { NextResponse } from "next/server";
import type { AuthError, SupabaseClient } from "@supabase/supabase-js";

export type AuthenticatedUser = {
    id: string;
    email?: string;
    user_metadata: Record<string, unknown>;
};

export type AuthCheckResult =
    | { user: AuthenticatedUser; transientError: false; error: null }
    | { user: null; transientError: boolean; error: AuthError | null };

type JwkKey = Parameters<
    SupabaseClient["auth"]["getClaims"]
>[1] extends { jwks?: { keys: (infer K)[] } } | undefined
    ? K
    : Record<string, unknown>;

type CachedJwks = {
    keys: JwkKey[];
    fetchedAt: number;
};

const JWKS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
let jwksCache: CachedJwks | null = null;
let jwksInFlight: Promise<JwkKey[] | null> | null = null;

async function getCachedJwksKeys(): Promise<JwkKey[] | null> {
    const now = Date.now();
    if (jwksCache && now - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS) {
        return jwksCache.keys;
    }

    if (jwksInFlight) {
        return jwksInFlight;
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl) return null;

    jwksInFlight = fetch(
        `${supabaseUrl.replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`,
        {
            headers: supabaseAnonKey ? { apikey: supabaseAnonKey } : undefined,
            cache: "no-store",
        }
    )
        .then(async (res) => {
            if (!res.ok) return null;
            const json = (await res.json()) as { keys?: JwkKey[] };
            const keys = Array.isArray(json?.keys) ? json.keys : [];
            jwksCache = { keys, fetchedAt: Date.now() };
            return keys;
        })
        .catch(() => null)
        .finally(() => {
            jwksInFlight = null;
        });

    return jwksInFlight;
}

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
    const cachedKeys = await getCachedJwksKeys();
    const claimOptions =
        cachedKeys && cachedKeys.length > 0
            ? { jwks: { keys: cachedKeys } }
            : undefined;

    let { data, error } = await supabase.auth.getClaims(undefined, claimOptions);

    // Retry once on stale keep-alive socket / transient network error
    if (!data?.claims && isTransientAuthError(error)) {
        const retry = await supabase.auth.getClaims(undefined, claimOptions);
        data = retry.data;
        error = retry.error;
    }

    if (data?.claims?.sub) {
        // If token was signed with a rotated key not yet in our local JWKS cache,
        // clear the cache so subsequent requests fetch the refreshed key set.
        const tokenKid =
            data.header &&
            typeof data.header === "object" &&
            "kid" in data.header &&
            typeof data.header.kid === "string"
                ? data.header.kid
                : null;
        if (
            tokenKid &&
            jwksCache &&
            jwksCache.keys.length > 0 &&
            !jwksCache.keys.some(
                (k) =>
                    k &&
                    typeof k === "object" &&
                    "kid" in k &&
                    k.kid === tokenKid
            )
        ) {
            jwksCache = null;
        }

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

export async function requireAuthenticatedUser(
    supabase: SupabaseClient
): Promise<
    | { user: AuthenticatedUser; response: null }
    | { user: null; response: NextResponse }
> {
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return {
                user: null,
                response: NextResponse.json(
                    {
                        error: "Koneksi ke server autentikasi terganggu. Coba muat ulang.",
                    },
                    { status: 503 }
                ),
            };
        }
        return {
            user: null,
            response: NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            ),
        };
    }

    return { user, response: null };
}

export function getDisplayName(
    user: AuthenticatedUser,
    profileFullName?: string | null,
    profileUsername?: string | null
): string {
    const candidates = [
        profileUsername,
        user.user_metadata?.username,
        user.user_metadata?.full_name,
        user.user_metadata?.name,
        profileFullName,
        user.email,
    ];
    for (const candidate of candidates) {
        if (typeof candidate === "string" && candidate.trim()) {
            return candidate.trim();
        }
    }
    return "";
}
