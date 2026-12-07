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
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        return {
            ok: false,
            error: transientError
                ? "Koneksi ke server autentikasi terganggu."
                : "Kamu harus login terlebih dahulu.",
        };
    }

    const state = await getCurrentUserModerationState(supabase, user.id);
    if (state.moderationStatus !== "removed") {
        return {
            ok: false,
            error: "Akunmu tidak sedang diblokir.",
        };
    }

    const message =
        typeof rawMessage === "string"
            ? rawMessage.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim()
            : "";

    if (message.length < 10) {
        return {
            ok: false,
            error: "Alasan pengajuan banding minimal 10 karakter.",
        };
    }
    if (message.length > 2000) {
        return {
            ok: false,
            error: "Alasan pengajuan banding maksimal 2000 karakter.",
        };
    }

    const { data, error } = await supabase
        .from("ban_appeals")
        .insert({
            user_id: user.id,
            message,
            status: "pending",
        })
        .select("id, message, status, moderator_note, created_at, reviewed_at")
        .single();

    if (error) {
        if (error.code === "23505") {
            return {
                ok: false,
                error: "Kamu sudah memiliki pengajuan banding yang sedang ditinjau oleh tim kami.",
            };
        }
        if (error.code === "42P01" || error.code === "PGRST205") {
            return {
                ok: false,
                error: "Sistem banding belum aktif di database.",
            };
        }
        console.warn("[appeals] insert failed:", error.code, error.message);
        return {
            ok: false,
            error: "Gagal mengirim pengajuan banding. Silakan coba lagi.",
        };
    }

    revalidatePath("/banned");

    return {
        ok: true,
        appeal: {
            id: data.id,
            message: data.message,
            status: data.status as "pending" | "approved" | "rejected",
            moderatorNote: data.moderator_note ?? null,
            createdAt: data.created_at,
            reviewedAt: data.reviewed_at ?? null,
        },
    };
}
