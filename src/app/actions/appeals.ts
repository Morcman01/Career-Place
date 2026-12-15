
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getCurrentUserModerationState } from "@/app/lib/auth/require-admin";

export type BanAppealItem = {
    id: string;
    message: string;
    status: "pending" | "approved" | "rejected";
    moderatorNote: string | null;
    createdAt: string;
    reviewedAt: string | null;
};

export type SubmitBanAppealResult =
    | { ok: true; appeal: BanAppealItem }
    | { ok: false; error: string };

export async function submitBanAppeal(
    rawMessage: string
): Promise<SubmitBanAppealResult> {
    const supabase = await createClient();

    const { user, transientError } =
        await getAuthenticatedUser(supabase);

    // Authentication guard.

    if (!user) {
        return {
            ok: false,
            error: transientError
                ? "Koneksi ke server autentikasi terganggu."
                : "Kamu harus login terlebih dahulu.",
        };
    }

    // Verify the current account moderation status.

    const state = await getCurrentUserModerationState(
        supabase,
        user.id
    ).catch(() => null);

    if (!state) {
        return {
            ok: false,
            error: "Status akun belum dapat diverifikasi. Silakan coba lagi.",
        };
    }

    if (state.moderationStatus !== "removed") {
        return {
            ok: false,
            error: "Akunmu tidak sedang diblokir.",
        };
    }

    // Sanitize and validate the appeal message.

    const message =
        typeof rawMessage === "string"
            ? rawMessage
                  .replace(
                      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,
                      ""
                  )
                  .trim()
            : "";

    if (message.length < 10) {
        return {
            ok: false,
            error:
                "Alasan pengajuan banding minimal 10 karakter.",
        };
    }

    if (message.length > 2000) {
        return {
            ok: false,
            error:
                "Alasan pengajuan banding maksimal 2000 karakter.",
        };
    }

    // The database determines status, timestamps,
    // moderation metadata and the current ban period.

    const { data, error } = await supabase
        .from("ban_appeals")
        .insert({
            user_id: user.id,
            message,
        })
        .select(
            "id, message, status, moderator_note, created_at, reviewed_at"
        )
        .single();

    if (error) {
        const errorMessage = error.message ?? "";

        // Only one pending appeal is allowed.

        if (error.code === "23505") {
            return {
                ok: false,
                error:
                    "Kamu sudah memiliki pengajuan banding yang sedang ditinjau oleh tim kami.",
            };
        }

        // Database-level account authorization.

        if (error.code === "42501") {
            return {
                ok: false,
                error: errorMessage.includes(
                    "ACCOUNT_NOT_BANNED"
                )
                    ? "Akunmu tidak sedang diblokir."
                    : "Kamu tidak memiliki izin untuk mengajukan banding ini.",
            };
        }

        // Invalid message handling.

        if (
            error.code === "22023" &&
            errorMessage.includes(
                "INVALID_APPEAL_MESSAGE_LENGTH"
            )
        ) {
            return {
                ok: false,
                error:
                    "Alasan pengajuan banding harus terdiri dari 10 sampai 2000 karakter.",
            };
        }

        // Missing ban timestamp handling.

        if (
            error.code === "22023" &&
            errorMessage.includes(
                "BAN_TIMESTAMP_MISSING"
            )
        ) {
            return {
                ok: false,
                error:
                    "Data pemblokiran akun belum lengkap. Silakan hubungi tim moderasi.",
            };
        }

        // Missing migration handling.

        if (
            error.code === "42P01" ||
            error.code === "PGRST205"
        ) {
            return {
                ok: false,
                error:
                    "Sistem banding belum aktif di database.",
            };
        }

        console.warn(
            "[appeals] insert failed:",
            error.code,
            error.message
        );

        return {
            ok: false,
            error:
                "Gagal mengirim pengajuan banding. Silakan coba lagi.",
        };
    }

    if (!data) {
        return {
            ok: false,
            error:
                "Gagal memperoleh data pengajuan banding.",
        };
    }

    revalidatePath("/banned");

    return {
        ok: true,
        appeal: {
            id: data.id,
            message: data.message,
            status: data.status as
                | "pending"
                | "approved"
                | "rejected",
            moderatorNote:
                data.moderator_note ?? null,
            createdAt: data.created_at,
            reviewedAt: data.reviewed_at ?? null,
        },
    };
}
