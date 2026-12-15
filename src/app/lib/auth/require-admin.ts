import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/app/lib/supabase/server";
import {
    getAuthenticatedUser,
    type AuthenticatedUser,
} from "@/app/lib/supabase/auth";
import type {
    ModerationStatus,
    UserRole,
} from "@/app/lib/moderation/constants";

export type UserModerationState = {
    role: UserRole;
    moderationStatus: ModerationStatus;
    banReason: string | null;
    bannedAt: string | null;
};

export type StaffGuardSuccess = {
    ok: true;
    supabase: SupabaseClient;
    user: AuthenticatedUser;
    role: "admin" | "moderator";
};

export type AdminGuardSuccess = {
    ok: true;
    supabase: SupabaseClient;
    user: AuthenticatedUser;
    role: "admin";
};

export type GuardFailure = {
    ok: false;
    status: 401 | 403 | 503;
    error: string;
};

const ACCOUNT_STATUS_UNAVAILABLE =
    "Status akun belum dapat diverifikasi. Silakan coba lagi.";

function parseRole(raw: unknown): UserRole | null {
    if (raw === "user" || raw === "admin" || raw === "moderator") {
        return raw;
    }

    return null;
}

function parseModerationStatus(raw: unknown): ModerationStatus | null {
    if (
        raw === "active" ||
        raw === "pending_review" ||
        raw === "shadowbanned" ||
        raw === "removed"
    ) {
        return raw;
    }

    return null;
}

export async function getCurrentUserModerationState(
    supabase: SupabaseClient,
    userId: string
): Promise<UserModerationState> {
    const { data, error } = await supabase
        .from("profiles")
        .select("role, moderation_status, ban_reason, banned_at")
        .eq("id", userId)
        .maybeSingle();

    if (error || !data) {
        console.warn("[rbac] Account status unavailable.");
        throw new Error(ACCOUNT_STATUS_UNAVAILABLE);
    }

    const role = parseRole(data.role);
    const moderationStatus = parseModerationStatus(data.moderation_status);

    if (role === null || moderationStatus === null) {
        throw new Error(ACCOUNT_STATUS_UNAVAILABLE);
    }

    return {
        role,
        moderationStatus,
        banReason: typeof data.ban_reason === "string" ? data.ban_reason : null,
        bannedAt: typeof data.banned_at === "string" ? data.banned_at : null,
    };
}

export async function isUserBanned(
    supabase: SupabaseClient,
    userId: string
): Promise<boolean> {
    const state = await getCurrentUserModerationState(supabase, userId);
    return state.moderationStatus === "removed";
}

export async function getAccountAccessFailure(
    supabase: SupabaseClient,
    userId: string
): Promise<GuardFailure | null> {
    try {
        if (await isUserBanned(supabase, userId)) {
            return {
                ok: false,
                status: 403,
                error: "Akunmu sedang diblokir.",
            };
        }

        return null;
    } catch {
        return {
            ok: false,
            status: 503,
            error: ACCOUNT_STATUS_UNAVAILABLE,
        };
    }
}


/**
 * Verifies the current session and requires role IN ('admin', 'moderator') from DB.
 * Pass `redirectOnFail: true` inside Server Component layouts/pages.
 */
export async function requireAdminOrModerator(options: {
    redirectOnFail: true;
}): Promise<StaffGuardSuccess>;
export async function requireAdminOrModerator(options?: {
    redirectOnFail?: false;
}): Promise<StaffGuardSuccess | GuardFailure>;
export async function requireAdminOrModerator(options?: {
    redirectOnFail?: boolean;
}): Promise<StaffGuardSuccess | GuardFailure> {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (options?.redirectOnFail) {
            redirect("/login");
        }
        return {
            ok: false,
            status: transientError ? 503 : 401,
            error: transientError
                ? "Koneksi ke server autentikasi terganggu."
                : "Kamu harus login terlebih dahulu.",
        };
    }

    const state = await getCurrentUserModerationState(
        supabase,
        user.id
    ).catch(() => null);

    if (!state) {
        if (options?.redirectOnFail) {
            throw new Error(ACCOUNT_STATUS_UNAVAILABLE);
        }

        return {
            ok: false,
            status: 503,
            error: ACCOUNT_STATUS_UNAVAILABLE,
        };
    }

    if (state.moderationStatus === "removed") {
        if (options?.redirectOnFail) {
            redirect("/banned");
        }
        return {
            ok: false,
            status: 403,
            error: "Akunmu sedang diblokir.",
        };
    }

    if (state.role !== "admin" && state.role !== "moderator") {
        if (options?.redirectOnFail) {
            redirect("/");
        }
        return {
            ok: false,
            status: 403,
            error: "Akses ditolak. Hanya moderator atau admin yang diizinkan.",
        };
    }

    return {
        ok: true,
        supabase,
        user,
        role: state.role,
    };
}

/**
 * Verifies the current session and requires role === 'admin' from DB.
 */
export async function requireAdminOnly(options: {
    redirectOnFail: true;
    redirectPath?: string;
}): Promise<AdminGuardSuccess>;
export async function requireAdminOnly(options?: {
    redirectOnFail?: false;
}): Promise<AdminGuardSuccess | GuardFailure>;
export async function requireAdminOnly(options?: {
    redirectOnFail?: boolean;
    redirectPath?: string;
}): Promise<AdminGuardSuccess | GuardFailure> {
    const result = await requireAdminOrModerator({
        redirectOnFail: false,
    });

    if (!result.ok) {
        if (options?.redirectOnFail) {
            redirect(result.status === 401 ? "/login" : "/");
        }
        return result;
    }

    if (result.role !== "admin") {
        if (options?.redirectOnFail) {
            redirect(options.redirectPath ?? "/admin");
        }
        return {
            ok: false,
            status: 403,
            error: "Akses ditolak. Hanya admin yang dapat melakukan aksi ini.",
        };
    }

    return {
        ok: true,
        supabase: result.supabase,
        user: result.user,
        role: "admin",
    };
}
