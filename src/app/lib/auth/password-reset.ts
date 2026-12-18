import type { NextResponse } from "next/server";

export const RECOVERY_COOKIE_NAME = "cp_pw_recovery";
export const RECOVERY_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RECOVERY_COOKIE_MAX_AGE_SECONDS = 24 * 60 * 60; // Keep marker so proxy can revoke abandoned recovery sessions
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RE = /^\d{6,8}$/;
const MAX_COOLDOWN_ENTRIES = 1000;

const emailCooldownMap = new Map<string, number>();

export type RecoveryCookieState =
    | { status: "missing" }
    | { status: "invalid" }
    | { status: "expired"; userId: string }
    | { status: "valid"; userId: string; expiresAt: number };

export function validateResetEmail(
    raw: unknown
): { ok: true; email: string } | { ok: false; error: string } {
    const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
        return { ok: false, error: "Format email tidak valid." };
    }
    return { ok: true, email };
}

export function validateOtpCode(
    raw: unknown
): { ok: true; token: string } | { ok: false; error: string } {
    const token =
        typeof raw === "string" ? raw.replace(/\s+/g, "").trim() : "";
    if (!OTP_RE.test(token)) {
        return {
            ok: false,
            error: "Kode OTP harus berupa 6 sampai 8 digit angka.",
        };
    }
    return { ok: true, token };
}

export function validateNewPassword(
    passwordRaw: unknown,
    confirmRaw: unknown
): { ok: true; password: string } | { ok: false; error: string } {
    const password = typeof passwordRaw === "string" ? passwordRaw : "";
    const confirm = typeof confirmRaw === "string" ? confirmRaw : "";

    if (password.length < 8) {
        return { ok: false, error: "Kata sandi minimal 8 karakter." };
    }
    if (password.length > 128) {
        return { ok: false, error: "Kata sandi maksimal 128 karakter." };
    }
    if (password !== confirm) {
        return {
            ok: false,
            error: "Konfirmasi kata sandi tidak cocok.",
        };
    }

    return { ok: true, password };
}

export function checkAndTouchEmailCooldown(email: string): {
    allowed: boolean;
    retryAfterSeconds: number;
} {
    const now = Date.now();
    const lastSentAt = emailCooldownMap.get(email);
    const cooldownMs = OTP_RESEND_COOLDOWN_SECONDS * 1000;

    if (lastSentAt && now - lastSentAt < cooldownMs) {
        const retryAfterSeconds = Math.ceil(
            (cooldownMs - (now - lastSentAt)) / 1000
        );
        return { allowed: false, retryAfterSeconds };
    }

    if (emailCooldownMap.size >= MAX_COOLDOWN_ENTRIES) {
        for (const [key, ts] of emailCooldownMap.entries()) {
            if (now - ts >= cooldownMs) {
                emailCooldownMap.delete(key);
            }
        }
        if (emailCooldownMap.size >= MAX_COOLDOWN_ENTRIES) {
            const oldestKey = emailCooldownMap.keys().next().value;
            if (oldestKey) emailCooldownMap.delete(oldestKey);
        }
    }

    emailCooldownMap.set(email, now);
    return { allowed: true, retryAfterSeconds: 0 };
}

export function clearEmailCooldown(email: string): void {
    emailCooldownMap.delete(email);
}

export function maskEmail(email: string | undefined | null): string {
    if (!email || !email.includes("@")) return "";
    const [local, domain] = email.split("@");
    if (!local || !domain) return "";
    if (local.length <= 2) {
        return `${local[0] ?? "*"}***@${domain}`;
    }
    return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

function getSigningSecret(): string {
    const secret =
        process.env.AUTH_RECOVERY_SECRET?.trim() ||
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
        process.env.MIDTRANS_SERVER_KEY?.trim() ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
        "";
    return `careerplace:pw-recovery:v1:${secret}`;
}

function bytesToHex(bytes: Uint8Array): string {
    let hex = "";
    for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
}

function timingSafeStringEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

async function hmacSha256Hex(payload: string): Promise<string> {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(getSigningSecret()),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );
    const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
    return bytesToHex(new Uint8Array(sig));
}

export async function createRecoveryCookieValue(
    userId: string
): Promise<{ value: string; expiresAt: number }> {
    const expiresAt = Date.now() + RECOVERY_TOKEN_TTL_MS;
    const payload = `${userId}.${expiresAt}`;
    const signature = await hmacSha256Hex(payload);
    return {
        value: `${payload}.${signature}`,
        expiresAt,
    };
}

export async function verifyRecoveryCookieValue(
    rawCookie: string | undefined | null
): Promise<RecoveryCookieState> {
    if (!rawCookie) {
        return { status: "missing" };
    }

    const parts = rawCookie.split(".");
    if (parts.length !== 3) {
        return { status: "invalid" };
    }

    const [userId, expRaw, signature] = parts;
    if (!userId || !/^\d+$/.test(expRaw) || !/^[0-9a-f]{64}$/.test(signature)) {
        return { status: "invalid" };
    }

    const expectedSig = await hmacSha256Hex(`${userId}.${expRaw}`);
    if (!timingSafeStringEqual(expectedSig, signature)) {
        return { status: "invalid" };
    }

    const expiresAt = Number(expRaw);
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
        return { status: "expired", userId };
    }

    return { status: "valid", userId, expiresAt };
}

export function setRecoveryCookie(response: NextResponse, value: string): void {
    response.cookies.set(RECOVERY_COOKIE_NAME, value, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: RECOVERY_COOKIE_MAX_AGE_SECONDS,
    });
}

export function clearRecoveryCookie(response: NextResponse): void {
    response.cookies.set(RECOVERY_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 0,
    });
}
