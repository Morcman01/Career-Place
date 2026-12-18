import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import {
    RECOVERY_COOKIE_NAME,
    clearRecoveryCookie,
    maskEmail,
    verifyRecoveryCookieValue,
} from "@/app/lib/auth/password-reset";

export async function GET() {
    const cookieStore = await cookies();
    const rawRecoveryCookie = cookieStore.get(RECOVERY_COOKIE_NAME)?.value;
    const recoveryState = await verifyRecoveryCookieValue(rawRecoveryCookie);

    if (recoveryState.status === "missing") {
        return NextResponse.json(
            { active: false, expired: false },
            { headers: { "Cache-Control": "no-store" } }
        );
    }

    const supabase = await createClient();
    const { user } = await getAuthenticatedUser(supabase);

    if (recoveryState.status === "expired") {
        if (user && user.id === recoveryState.userId) {
            await supabase.auth.signOut().catch(() => null);
        }
        const res = NextResponse.json(
            { active: false, expired: true },
            { headers: { "Cache-Control": "no-store" } }
        );
        clearRecoveryCookie(res);
        return res;
    }

    if (
        recoveryState.status !== "valid" ||
        !user ||
        user.id !== recoveryState.userId
    ) {
        const res = NextResponse.json(
            { active: false, expired: false },
            { headers: { "Cache-Control": "no-store" } }
        );
        clearRecoveryCookie(res);
        return res;
    }

    return NextResponse.json(
        {
            active: true,
            expired: false,
            maskedEmail: maskEmail(user.email),
            expiresAt: recoveryState.expiresAt,
        },
        { headers: { "Cache-Control": "no-store" } }
    );
}
