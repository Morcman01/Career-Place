import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import {
    OTP_RESEND_COOLDOWN_SECONDS,
    checkAndTouchEmailCooldown,
    clearEmailCooldown,
    validateResetEmail,
} from "@/app/lib/auth/password-reset";

const GENERIC_SENT_MESSAGE =
    "Jika email terdaftar, kode OTP verifikasi telah dikirim ke inbox atau folder spam kamu.";

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const emailCheck = validateResetEmail(body?.email);

    if (!emailCheck.ok) {
        return NextResponse.json(
            { error: emailCheck.error },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    const { email } = emailCheck;
    const cooldown = checkAndTouchEmailCooldown(email);
    if (!cooldown.allowed) {
        return NextResponse.json(
            {
                error: `Tunggu ${cooldown.retryAfterSeconds} detik sebelum mengirim ulang kode OTP.`,
                retryAfterSeconds: cooldown.retryAfterSeconds,
            },
            { status: 429, headers: { "Cache-Control": "no-store" } }
        );
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email);

    if (error) {
        const msg = (error.message ?? "").toLowerCase();
        const code = (error.code ?? "").toLowerCase();

        if (
            error.status === 429 ||
            code === "over_email_send_rate_limit" ||
            msg.includes("rate limit") ||
            msg.includes("for security purposes")
        ) {
            return NextResponse.json(
                {
                    error: "Terlalu banyak permintaan kirim OTP. Silakan tunggu sebentar lalu coba lagi.",
                    retryAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
                },
                { status: 429, headers: { "Cache-Control": "no-store" } }
            );
        }

        if (
            error.name === "AuthRetryableFetchError" ||
            error.status === 0 ||
            (typeof error.status === "number" && error.status >= 500)
        ) {
            clearEmailCooldown(email);
            return NextResponse.json(
                {
                    error: "Layanan pengiriman email sedang bermasalah. Silakan coba lagi sebentar.",
                },
                { status: 503, headers: { "Cache-Control": "no-store" } }
            );
        }

        // Log unexpected non-rate-limit errors server-side without revealing user existence
        console.warn("[auth/forgot-password/request] Supabase error:", {
            status: error.status,
            code: error.code,
        });
    }

    return NextResponse.json(
        {
            ok: true,
            info: GENERIC_SENT_MESSAGE,
            cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        },
        { headers: { "Cache-Control": "no-store" } }
    );
}
