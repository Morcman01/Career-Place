import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { clearRecoveryCookie } from "@/app/lib/auth/password-reset";

export async function POST() {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const response = NextResponse.json({ ok: true });
    clearRecoveryCookie(response);
    return response;
}
