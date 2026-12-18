import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import {
    RECOVERY_COOKIE_NAME,
    clearRecoveryCookie,
    validateNewPassword,
    verifyRecoveryCookieValue,
} from "@/app/lib/auth/password-reset";

export async function POST(request: Request) {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (!auth.user) {
        return auth.response;
    }

    const cookieStore = await cookies();
    const rawRecoveryCookie = cookieStore.get(RECOVERY_COOKIE_NAME)?.value;
    const recoveryState = await verifyRecoveryCookieValue(rawRecoveryCookie);

    if (recoveryState.status === "expired") {
        await supabase.auth.signOut().catch(() => null);
        const res = NextResponse.json(
            {
                error: "Sesi verifikasi OTP sudah kedaluwarsa. Silakan minta kode OTP baru.",
                expired: true,
            },
            { status: 403, headers: { "Cache-Control": "no-store" } }
        );
        clearRecoveryCookie(res);
        return res;
    }

    if (
        recoveryState.status !== "valid" ||
        recoveryState.userId !== auth.user.id
    ) {
        return NextResponse.json(
            {
                error: "Sesi verifikasi OTP tidak valid. Silakan verifikasi kode OTP dari email terlebih dahulu.",
            },
            { status: 403, headers: { "Cache-Control": "no-store" } }
        );
    }

    const body = await request.json().catch(() => null);
    const passwordCheck = validateNewPassword(
        body?.password,
        body?.confirmPassword
    );
    if (!passwordCheck.ok) {
        return NextResponse.json(
            { error: passwordCheck.error },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    const { error } = await supabase.auth.updateUser({
        password: passwordCheck.password,
    });

    if (error) {
        const msg = (error.message ?? "").toLowerCase();
        const code = (error.code ?? "").toLowerCase();

        if (
            code === "same_password" ||
            msg.includes("different from the old password")
        ) {
            return NextResponse.json(
                {
                    error: "Kata sandi baru harus berbeda dari kata sandi sebelumnya.",
                },
                { status: 400, headers: { "Cache-Control": "no-store" } }
            );
        }

        if (code === "weak_password" || msg.includes("weak")) {
            return NextResponse.json(
                {
                    error: "Kata sandi terlalu lemah. Gunakan kombinasi huruf, angka, atau simbol.",
                },
                { status: 400, headers: { "Cache-Control": "no-store" } }
            );
        }

        if (
            error.name === "AuthRetryableFetchError" ||
            error.status === 0 ||
            (typeof error.status === "number" && error.status >= 500)
        ) {
            return NextResponse.json(
                {
                    error: "Gagal menyimpan kata sandi sementara ini. Silakan coba lagi.",
                },
                { status: 503, headers: { "Cache-Control": "no-store" } }
            );
        }

        return NextResponse.json(
            { error: "Gagal memperbarui kata sandi. Silakan coba lagi." },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    // Revoke the temporary recovery session and any other active sessions across devices
    await supabase.auth.signOut({ scope: "global" }).catch(() =>
        supabase.auth.signOut().catch(() => null)
    );

    const response = NextResponse.json(
        {
            ok: true,
            redirectTo: "/login?reset=success",
        },
        { headers: { "Cache-Control": "no-store" } }
    );
    clearRecoveryCookie(response);
    return response;
}
