"use server";

import { revalidatePath } from "next/cache";
import {
    requireAdminOnly,
    requireAdminOrModerator,
} from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";
import type {
    ModerationActionType,
    ReportTargetType,
    UserRole,
} from "@/app/lib/moderation/constants";

const ALLOWED_ACTIONS = new Set<string>([
    "dismiss_report",
    "resolve_risk_event",
    "approve_content",
    "shadowban",
    "remove_listing",
    "remove_review",
    "ban_user",
]);

const ALLOWED_TARGETS = new Set<string>(["job", "profile", "review"]);
const ALLOWED_ROLES = new Set<string>(["user", "moderator", "admin"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AdminActionResult =
    | { ok: true; message?: string }
    | { ok: false; error: string };

export async function moderateContentAction(input: {
    action: ModerationActionType;
    targetType: ReportTargetType;
    targetId: string;
    reason: string;
    reportId?: string | null;
    riskEventId?: string | null;
}): Promise<AdminActionResult> {
    const guard = await requireAdminOrModerator();
    if (!guard.ok) {
        return { ok: false, error: guard.error };
    }

    if (!ALLOWED_ACTIONS.has(input.action)) {
        return { ok: false, error: "Aksi moderasi tidak valid." };
    }
    if (!ALLOWED_TARGETS.has(input.targetType)) {
        return { ok: false, error: "Target moderasi tidak valid." };
    }
    if (!isValidUuid(input.targetId)) {
        return { ok: false, error: "ID target tidak valid." };
    }
    if (input.reportId && !isValidUuid(input.reportId)) {
        return { ok: false, error: "ID laporan tidak valid." };
    }
    if (input.riskEventId && !isValidUuid(input.riskEventId)) {
        return { ok: false, error: "ID risk event tidak valid." };
    }

    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (reason.length < 3 || reason.length > 500) {
        return {
            ok: false,
            error: "Alasan moderasi wajib diisi (3 sampai 500 karakter).",
        };
    }

    const { error } = await guard.supabase.rpc("admin_apply_moderation", {
        p_action: input.action,
        p_target_type: input.targetType,
        p_target_id: input.targetId,
        p_reason: reason,
        p_report_id: input.reportId ?? null,
        p_risk_event_id: input.riskEventId ?? null,
    });

    if (error) {
        console.warn("[admin] moderateContentAction failed:", error.code, error.message);
        if (error.message.toLowerCase().includes("cannot ban yourself")) {
            return { ok: false, error: "Kamu tidak bisa memblokir akunmu sendiri." };
        }
        if (error.message.toLowerCase().includes("cannot shadowban yourself")) {
            return {
                ok: false,
                error: "Kamu tidak bisa melakukan shadowban pada akunmu sendiri.",
            };
        }
        if (error.message.toLowerCase().includes("cannot ban an admin")) {
            return {
                ok: false,
                error: "Akun admin tidak dapat diblokir langsung.",
            };
        }
        return {
            ok: false,
            error: "Gagal menjalankan aksi moderasi. Pastikan migrasi SQL sudah dijalankan.",
        };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/queue");
    revalidatePath("/admin/logs");
    revalidatePath("/");
    if (input.targetType === "job") {
        revalidatePath(`/jobs/${input.targetId}`);
    } else if (input.targetType === "profile") {
        revalidatePath(`/users/${input.targetId}`);
    }

    return { ok: true, message: "Aksi moderasi berhasil diterapkan dan dicatat di audit log." };
}

export async function resolveBanAppealAction(input: {
    appealId: string;
    decision: "approved" | "rejected";
    note: string;
}): Promise<AdminActionResult> {
    const guard = await requireAdminOrModerator();
    if (!guard.ok) {
        return { ok: false, error: guard.error };
    }

    if (!isValidUuid(input.appealId)) {
        return { ok: false, error: "ID banding tidak valid." };
    }
    if (input.decision !== "approved" && input.decision !== "rejected") {
        return { ok: false, error: "Keputusan banding tidak valid." };
    }

    const note = typeof input.note === "string" ? input.note.trim() : "";
    if (note.length < 3 || note.length > 1000) {
        return {
            ok: false,
            error: "Catatan moderator wajib diisi (3 sampai 1000 karakter).",
        };
    }

    const { error } = await guard.supabase.rpc("admin_resolve_ban_appeal", {
        p_appeal_id: input.appealId,
        p_decision: input.decision,
        p_note: note,
    });

    if (error) {
        console.warn("[admin] resolveBanAppealAction failed:", error.code, error.message);
        return {
            ok: false,
            error: "Gagal memproses banding pengguna.",
        };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/queue");
    revalidatePath("/admin/logs");
    revalidatePath("/banned");

    return {
        ok: true,
        message:
            input.decision === "approved"
                ? "Banding disetujui dan akun pengguna berhasil diaktifkan kembali."
                : "Banding ditolak dan catatan moderator telah dikirim.",
    };
}

export async function updateUserRole(input: {
    email?: string;
    userId?: string;
    newRole: UserRole;
    reason: string;
}): Promise<AdminActionResult> {
    const guard = await requireAdminOnly();
    if (!guard.ok) {
        return { ok: false, error: guard.error };
    }

    if (!ALLOWED_ROLES.has(input.newRole)) {
        return { ok: false, error: "Role tidak valid." };
    }

    const email = typeof input.email === "string" ? input.email.trim() : "";
    const userId = typeof input.userId === "string" ? input.userId.trim() : "";

    if (!userId && (!email || !EMAIL_RE.test(email))) {
        return { ok: false, error: "Format email pengguna tidak valid." };
    }
    if (userId && !isValidUuid(userId)) {
        return { ok: false, error: "ID pengguna tidak valid." };
    }

    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (reason.length < 3 || reason.length > 500) {
        return {
            ok: false,
            error: "Alasan perubahan role wajib diisi (3 sampai 500 karakter).",
        };
    }

    const { error } = await guard.supabase.rpc("admin_update_user_role", {
        p_email: email || null,
        p_user_id: userId || null,
        p_new_role: input.newRole,
        p_reason: reason,
    });

    if (error) {
        console.warn("[admin] updateUserRole failed:", error.code, error.message);
        if (error.code === "P0002") {
            return {
                ok: false,
                error: "Pengguna dengan email tersebut tidak ditemukan.",
            };
        }
        if (error.message.toLowerCase().includes("own admin")) {
            return {
                ok: false,
                error: "Kamu tidak dapat menurunkan role admin milikmu sendiri.",
            };
        }
        if (error.message.toLowerCase().includes("last remaining admin")) {
            return {
                ok: false,
                error: "Tidak dapat menurunkan satu-satunya akun admin tersisa.",
            };
        }
        return {
            ok: false,
            error: "Gagal mengubah role pengguna.",
        };
    }

    revalidatePath("/admin/team");
    revalidatePath("/admin/logs");

    return {
        ok: true,
        message: "Role pengguna berhasil diperbarui dan dicatat di audit log.",
    };
}
