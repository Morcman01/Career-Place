import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import {
    createRecoveryCookieValue,
    maskEmail,
    setRecoveryCookie,
    validateOtpCode,
    validateResetEmail,
} from "@/app/lib/auth/password-reset";

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);

    const emailCheck = validateResetEmail(body?.email);
    if (!emailCheck.ok) {
        return NextResponse.json(
            { error: emailCheck.error },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    const otpCheck = validateOtpCode(body?.token);
    if (!otpCheck.ok) {
        return NextResponse.json(
            { error: otpCheck.error },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
        email: emailCheck.email,
        token: otpCheck.token,
        type: "recovery",
    });

    if (error || !data.user) {
        const msg = (error?.message ?? "").toLowerCase();
        if (error?.status === 429 || msg.includes("rate limit")) {
            return NextResponse.json(
                {
                    error: "Terlalu banyak percobaan verifikasi. Coba lagi beberapa saat.",
                },
                { status: 429, headers: { "Cache-Control": "no-store" } }
            );
        }

        if (
            error &&
            (error.name === "AuthRetryableFetchError" ||
                error.status === 0 ||
                (typeof error.status === "number" && error.status >= 500))
        ) {
            return NextResponse.json(
                {
                    error: "Layanan verifikasi sementara tidak tersedia. Silakan coba lagi.",
                },
                { status: 503, headers: { "Cache-Control": "no-store" } }
            );
        }

        return NextResponse.json(
            {
                error: "Kode OTP tidak valid atau sudah kedaluwarsa. Periksa kembali kode dari emailmu.",
            },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    const { value, expiresAt } = await createRecoveryCookieValue(data.user.id);
    const response = NextResponse.json(
        {
            ok: true,
            maskedEmail: maskEmail(data.user.email ?? emailCheck.email),
            expiresAt,
        },
        { headers: { "Cache-Control": "no-store" } }
    );
    setRecoveryCookie(response, value);
    return response;
}
