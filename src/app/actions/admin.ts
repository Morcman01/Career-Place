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
        const errorMessage = error.message ?? "";

        const moderationErrors: Record<string, string> = {
            STAFF_ROLE_REQUIRED:
                "Kamu tidak memiliki kewenangan untuk melakukan moderasi.",

            INVALID_MODERATION_ACTION:
                "Tindakan moderasi tidak valid.",

            INVALID_MODERATION_TARGET:
                "Target moderasi tidak valid.",

            INVALID_MODERATION_REASON:
                "Alasan moderasi harus terdiri dari 3 sampai 500 karakter.",

            ACTION_TARGET_MISMATCH:
                "Tindakan moderasi tidak sesuai dengan jenis target.",

            MULTIPLE_MODERATION_SOURCES:
                "Tindakan hanya dapat menggunakan satu sumber laporan atau alert.",

            REPORT_ID_REQUIRED:
                "ID laporan wajib disertakan.",

            RISK_EVENT_ID_REQUIRED:
                "ID alert risiko wajib disertakan.",

            REPORT_NOT_FOUND:
                "Laporan pengguna tidak ditemukan.",

            REPORT_ALREADY_PROCESSED:
                "Laporan ini sudah diproses sebelumnya.",

            REPORT_TARGET_MISMATCH:
                "Laporan tidak berkaitan dengan target moderasi.",

            REPORT_OWNER_MISMATCH:
                "Pemilik konten tidak sesuai dengan informasi laporan.",

            RISK_EVENT_NOT_FOUND:
                "Alert risiko tidak ditemukan.",

            RISK_EVENT_ALREADY_RESOLVED:
                "Alert risiko sudah diselesaikan sebelumnya.",

            RISK_EVENT_TARGET_MISMATCH:
                "Alert risiko tidak berkaitan dengan target moderasi.",

            REVIEW_BOMB_RESOLVE_ONLY:
                "Alert review bombing hanya dapat ditutup tanpa mengubah status akun target.",

            MODERATION_TARGET_NOT_FOUND:
                "Target moderasi sudah tidak tersedia.",

            TARGET_USER_NOT_FOUND:
                "Akun pemilik target tidak ditemukan.",

            SELF_MODERATION_FORBIDDEN:
                "Kamu tidak dapat melakukan moderasi terhadap status akunmu sendiri.",

            ADMIN_REQUIRED_FOR_STAFF_TARGET:
                "Moderasi terhadap anggota staff hanya dapat dilakukan oleh administrator.",

            ADMIN_ACCOUNT_PROTECTED:
                "Akun administrator tidak dapat diblokir atau di-shadowban langsung.",

            REMOVED_TARGET_CANNOT_SHADOWBAN:
                "Target yang sudah dihapus tidak dapat langsung diubah menjadi shadowban.",

            ACCOUNT_ALREADY_BANNED:
                "Akun tersebut sudah diblokir. Periode pemblokiran sebelumnya tetap berlaku.",

            NO_MODERATION_CHANGE:
                "Tidak ada perubahan yang perlu diterapkan.",
        };

        const knownError = moderationErrors[errorMessage];

        if (knownError) {
            return {
                ok: false,
                error: knownError,
            };
        }

        if (error.code === "42501") {
            return {
                ok: false,
                error: "Kamu tidak memiliki izin untuk menjalankan tindakan ini.",
            };
        }

        if (
            error.code === "40001" ||
            error.code === "40P01" ||
            error.code === "55P03"
        ) {
            return {
                ok: false,
                error:
                    "Sedang berlangsung tindakan moderasi lain. Silakan muat ulang halaman dan coba kembali.",
            };
        }

        console.warn(
            "[admin] moderateContentAction failed:",
            error.code,
            error.message
        );

        return {
            ok: false,
            error: "Gagal menjalankan tindakan moderasi.",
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
        const errorMessage = error.message ?? "";

        if (errorMessage.includes("APPEAL_ALREADY_RESOLVED")) {
            return {
                ok: false,
                error: "Pengajuan banding ini sudah diproses sebelumnya.",
            };
        }

        if (errorMessage.includes("APPEAL_BAN_PERIOD_MISMATCH")) {
            return {
                ok: false,
                error:
                    "Banding ini tidak berlaku untuk periode pemblokiran saat ini. Tolak banding lama dengan catatan agar pengguna dapat mengajukan banding baru.",
            };
        }

        if (errorMessage.includes("APPEAL_NOT_FOUND")) {
            return {
                ok: false,
                error: "Pengajuan banding tidak ditemukan.",
            };
        }

        if (errorMessage.includes("SELF_APPEAL_RESOLUTION_FORBIDDEN")) {
            return {
                ok: false,
                error: "Kamu tidak dapat memproses banding milikmu sendiri.",
            };
        }

        if (errorMessage.includes("ADMIN_ROLE_REQUIRED_FOR_STAFF_APPEAL")) {
            return {
                ok: false,
                error: "Banding anggota tim moderasi hanya dapat diproses oleh administrator.",
            };
        }

        if (error.code === "42501") {
            return {
                ok: false,
                error: "Kamu tidak memiliki kewenangan untuk memproses banding ini.",
            };
        }

        console.warn(
            "[admin] resolveBanAppealAction failed:",
            error.code,
            error.message
        );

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
        const errorMessage = error.message ?? "";
        const lowerMessage = errorMessage.toLowerCase();

        if (error.code === "P0002") {
            return {
                ok: false,
                error: "Pengguna atau profil yang dituju tidak ditemukan.",
            };
        }

        if (errorMessage.includes("ROLE_TARGET_IDENTITY_MISMATCH")) {
            return {
                ok: false,
                error: "Email dan ID pengguna tidak merujuk pada akun yang sama.",
            };
        }

        if (errorMessage.includes("AMBIGUOUS_TARGET_EMAIL")) {
            return {
                ok: false,
                error: "Terdapat lebih dari satu akun dengan email tersebut. Gunakan ID pengguna.",
            };
        }

        if (errorMessage.includes("ROLE_UNCHANGED")) {
            return {
                ok: false,
                error: "Pengguna tersebut sudah memiliki role yang dipilih.",
            };
        }

        if (errorMessage.includes("STAFF_TARGET_NOT_ACTIVE")) {
            return {
                ok: false,
                error: "Hanya akun aktif yang dapat diangkat menjadi moderator atau administrator.",
            };
        }

        if (
            errorMessage.includes("INVALID_ROLE") ||
            errorMessage.includes("INVALID_TARGET_EMAIL") ||
            errorMessage.includes("ROLE_TARGET_REQUIRED")
        ) {
            return {
                ok: false,
                error: "Data perubahan role pengguna tidak valid.",
            };
        }

        if (lowerMessage.includes("own admin")) {
            return {
                ok: false,
                error: "Kamu tidak dapat menurunkan role admin milikmu sendiri.",
            };
        }

        if (lowerMessage.includes("last remaining admin")) {
            return {
                ok: false,
                error: "Tidak dapat menurunkan satu-satunya akun admin tersisa.",
            };
        }

        if (error.code === "42501") {
            return {
                ok: false,
                error: "Kamu tidak memiliki kewenangan untuk mengubah role pengguna.",
            };
        }

        if (
            error.code === "40001" ||
            error.code === "40P01" ||
            error.code === "55P03"
        ) {
            return {
                ok: false,
                error: "Sedang terjadi perubahan data pengguna. Silakan muat ulang halaman dan coba kembali.",
            };
        }

        console.warn(
            "[admin] updateUserRole failed:",
            error.code,
            error.message
        );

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
