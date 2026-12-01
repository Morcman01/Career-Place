"use server";

import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { isUserBanned } from "@/app/lib/auth/require-admin";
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
    | { ok: false; unauthenticated?: boolean; error: string };

const ALLOWED_TARGET_TYPES = new Set<string>(["job", "profile", "review"]);

function sanitizeText(raw: unknown): string {
    if (typeof raw !== "string") return "";
    // Strip ASCII control characters except newline/tab
    return raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
}

export async function submitReport(
    input: SubmitReportInput
): Promise<SubmitReportResult> {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return {
                ok: false,
                error: "Koneksi ke server autentikasi terganggu. Silakan coba lagi.",
            };
        }
        return {
            ok: false,
            unauthenticated: true,
            error: "Kamu harus login untuk mengirim laporan.",
        };
    }

    if (await isUserBanned(supabase, user.id)) {
        return {
            ok: false,
            error: "Akunmu sedang diblokir dan tidak dapat mengirim laporan.",
        };
    }

    if (!ALLOWED_TARGET_TYPES.has(input.targetType)) {
        return { ok: false, error: "Jenis target laporan tidak valid." };
    }

    if (!isValidUuid(input.targetId)) {
        return { ok: false, error: "ID target laporan tidak valid." };
    }

    if (!ALLOWED_REPORT_REASONS.has(input.reason)) {
        return { ok: false, error: "Alasan laporan tidak valid." };
    }

    const cleanDetails = sanitizeText(input.details);
    if (input.reason === "other" && cleanDetails.length < 10) {
        return {
            ok: false,
            error: "Mohon jelaskan alasan laporan minimal 10 karakter jika memilih 'Lainnya'.",
        };
    }
    if (cleanDetails.length > 1000) {
        return {
            ok: false,
            error: "Deskripsi laporan maksimal 1000 karakter.",
        };
    }

    // Verify target exists, resolve reported_user_id, and block self-reporting
    let reportedUserId: string | null = null;

    if (input.targetType === "profile") {
        if (input.targetId === user.id) {
            return {
                ok: false,
                error: "Kamu tidak dapat melaporkan profilmu sendiri.",
            };
        }
        const { data: targetProfile, error: profErr } = await supabase
            .from("public_profiles")
            .select("id")
            .eq("id", input.targetId)
            .maybeSingle();

        if (profErr) {
            console.warn("[reports] profile lookup failed:", profErr.message);
            return { ok: false, error: "Gagal memverifikasi profil target." };
        }
        if (!targetProfile) {
            return { ok: false, error: "Profil pengguna tidak ditemukan." };
        }
        reportedUserId = targetProfile.id;
    } else if (input.targetType === "job") {
        const { data: targetJob, error: jobErr } = await supabase
            .from("job_listings")
            .select("id, employer_id")
            .eq("id", input.targetId)
            .maybeSingle();

        if (jobErr) {
            console.warn("[reports] job lookup failed:", jobErr.message);
            return { ok: false, error: "Gagal memverifikasi lowongan target." };
        }
        if (!targetJob) {
            return { ok: false, error: "Lowongan tidak ditemukan." };
        }
        if (targetJob.employer_id === user.id) {
            return {
                ok: false,
                error: "Kamu tidak dapat melaporkan lowongan milikmu sendiri.",
            };
        }
        reportedUserId = targetJob.employer_id;
    } else {
        const { data: targetReview, error: revErr } = await supabase
            .from("user_reviews")
            .select("id, reviewer_id")
            .eq("id", input.targetId)
            .maybeSingle();

        if (revErr) {
            console.warn("[reports] review lookup failed:", revErr.message);
            return { ok: false, error: "Gagal memverifikasi ulasan target." };
        }
        if (!targetReview) {
            return { ok: false, error: "Ulasan tidak ditemukan." };
        }
        if (targetReview.reviewer_id === user.id) {
            return {
                ok: false,
                error: "Kamu tidak dapat melaporkan ulasan milikmu sendiri.",
            };
        }
        reportedUserId = targetReview.reviewer_id;
    }

    const { data: inserted, error: insertErr } = await supabase
        .from("reports")
        .insert({
            reporter_id: user.id,
            reported_user_id: reportedUserId,
            target_type: input.targetType,
            target_id: input.targetId,
            reason: input.reason,
            details: cleanDetails || null,
            status: "pending",
        })
        .select("id")
        .single();

    if (insertErr) {
        if (insertErr.code === "23505") {
            return {
                ok: false,
                error:
                    input.targetType === "profile"
                        ? "Kamu sudah pernah melaporkan profil pengguna ini sebelumnya."
                        : "Kamu sudah memiliki laporan yang masih ditinjau untuk item ini.",
            };
        }
        if (insertErr.code === "42P01" || insertErr.code === "PGRST205") {
            return {
                ok: false,
                error: "Sistem pelaporan belum diaktifkan di database. Jalankan migrasi SQL terlebih dahulu.",
            };
        }
        console.warn("[reports] insert failed:", insertErr.code, insertErr.message);
        return {
            ok: false,
            error: "Gagal mengirim laporan. Silakan coba lagi.",
        };
    }

    // Record dual-user audit log (reporter + reported user) & trigger 3+ report threshold alert
    const { error: rpcErr } = await supabase.rpc(
        "log_report_audit_and_check_threshold",
        { p_report_id: inserted.id }
    );
    if (rpcErr) {
        console.warn(
            "[reports] log_report_audit_and_check_threshold failed:",
            rpcErr.message
        );
    }

    return { ok: true, reportId: inserted.id };
}
