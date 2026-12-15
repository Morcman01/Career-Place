
"use server";

import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";
import {
    ALLOWED_REPORT_REASONS,
    type ReportReason,
    type ReportTargetType,
} from "@/app/lib/moderation/constants";

export type SubmitReportInput = {
    targetType: ReportTargetType;
    targetId: string;
    reason: ReportReason;
    details?: string;
};

export type SubmitReportResult =
    | { ok: true; reportId: string }
    | {
          ok: false;
          unauthenticated?: boolean;
          error: string;
      };

const ALLOWED_TARGET_TYPES = new Set<string>([
    "job",
    "profile",
    "review",
]);

function sanitizeText(raw: unknown): string {
    if (typeof raw !== "string") {
        return "";
    }

    return raw
        .replace(
            /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,
            ""
        )
        .trim();
}

export async function submitReport(
    input: SubmitReportInput
): Promise<SubmitReportResult> {
    const supabase = await createClient();

    const { user, transientError } =
        await getAuthenticatedUser(supabase);

    // Authentication guard.

    if (!user) {
        if (transientError) {
            return {
                ok: false,
                error:
                    "Koneksi ke server autentikasi terganggu. Silakan coba lagi.",
            };
        }

        return {
            ok: false,
            unauthenticated: true,
            error:
                "Kamu harus login untuk mengirim laporan.",
        };
    }

    // Banned account guard.

    const accountFailure = await getAccountAccessFailure(supabase, user.id);

    if (accountFailure) {
        return {
            ok: false,
            error: accountFailure.error,
        };
    }

    // Validate input object.

    if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input)
    ) {
        return {
            ok: false,
            error: "Format laporan tidak valid.",
        };
    }

    // Validate target type.

    if (!ALLOWED_TARGET_TYPES.has(input.targetType)) {
        return {
            ok: false,
            error: "Jenis target laporan tidak valid.",
        };
    }

    // Validate target ID.

    if (!isValidUuid(input.targetId)) {
        return {
            ok: false,
            error: "ID target laporan tidak valid.",
        };
    }

    // Validate reason.

    if (!ALLOWED_REPORT_REASONS.has(input.reason)) {
        return {
            ok: false,
            error: "Alasan laporan tidak valid.",
        };
    }

    const cleanDetails = sanitizeText(input.details);

    if (
        input.reason === "other" &&
        cleanDetails.length < 10
    ) {
        return {
            ok: false,
            error:
                "Mohon jelaskan alasan laporan minimal 10 karakter jika memilih 'Lainnya'.",
        };
    }

    if (cleanDetails.length > 1000) {
        return {
            ok: false,
            error:
                "Deskripsi laporan maksimal 1000 karakter.",
        };
    }

    // The database now validates the target,
    // determines reported_user_id,
    // initializes status and timestamps,
    // records the audit log,
    // and checks the report threshold atomically.

    const { data: inserted, error: insertErr } =
        await supabase
            .from("reports")
            .insert({
                reporter_id: user.id,
                target_type: input.targetType,
                target_id: input.targetId,
                reason: input.reason,
                details: cleanDetails || null,
            })
            .select("id")
            .single();

    if (insertErr) {
        const message = insertErr.message ?? "";

        // Duplicate reports.

        if (insertErr.code === "23505") {
            return {
                ok: false,
                error:
                    input.targetType === "profile"
                        ? "Kamu sudah pernah melaporkan profil pengguna ini sebelumnya."
                        : "Kamu sudah memiliki laporan yang masih ditinjau untuk item ini.",
            };
        }

        // Database-level target validation.

        if (
            insertErr.code === "P0002" &&
            message.includes("REPORT_TARGET_NOT_FOUND")
        ) {
            const targetErrors: Record<
                ReportTargetType,
                string
            > = {
                profile:
                    "Profil pengguna tidak ditemukan.",
                job:
                    "Lowongan tidak ditemukan.",
                review:
                    "Ulasan tidak ditemukan.",
            };

            return {
                ok: false,
                error: targetErrors[input.targetType],
            };
        }

        // Self-reporting protection.

        if (
            insertErr.code === "22023" &&
            message.includes("REPORT_SELF_TARGET")
        ) {
            const selfReportErrors: Record<
                ReportTargetType,
                string
            > = {
                profile:
                    "Kamu tidak dapat melaporkan profilmu sendiri.",
                job:
                    "Kamu tidak dapat melaporkan lowongan milikmu sendiri.",
                review:
                    "Kamu tidak dapat melaporkan ulasan milikmu sendiri.",
            };

            return {
                ok: false,
                error:
                    selfReportErrors[input.targetType],
            };
        }

        if (
            insertErr.code === "22023" &&
            message.includes("REPORT_DETAILS_REQUIRED")
        ) {
            return {
                ok: false,
                error:
                    "Deskripsi laporan minimal 10 karakter untuk alasan Lainnya.",
            };
        }

        if (
            insertErr.code === "22023" &&
            message.includes("REPORT_DETAILS_TOO_LONG")
        ) {
            return {
                ok: false,
                error:
                    "Deskripsi laporan maksimal 1000 karakter.",
            };
        }

        // Database-level authorization protection.

        if (insertErr.code === "42501") {
            return {
                ok: false,
                error: message.includes("USER_BANNED")
                    ? "Akunmu sedang diblokir dan tidak dapat mengirim laporan."
                    : "Kamu tidak memiliki izin untuk mengirim laporan ini.",
            };
        }

        // Missing migration handling.

        if (
            insertErr.code === "42P01" ||
            insertErr.code === "PGRST205"
        ) {
            return {
                ok: false,
                error:
                    "Sistem pelaporan belum diaktifkan di database.",
            };
        }

        console.warn(
            "[reports] insert failed:",
            insertErr.code,
            insertErr.message
        );

        return {
            ok: false,
            error:
                "Gagal mengirim laporan. Silakan coba lagi.",
        };
    }

    if (!inserted?.id) {
        return {
            ok: false,
            error:
                "Gagal memperoleh ID laporan. Silakan coba lagi.",
        };
    }

    return {
        ok: true,
        reportId: inserted.id,
    };
}
