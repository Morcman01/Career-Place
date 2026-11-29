import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";

export async function GET() {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return NextResponse.json(
                { error: "Koneksi ke server autentikasi terganggu. Coba muat ulang." },
                { status: 503 }
            );
        }
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const name =
        user.user_metadata?.username ??
        user.user_metadata?.full_name ??
        user.user_metadata?.name ??
        user.email ??
        "";

    return NextResponse.json({
        id: user.id,
        email: user.email,
        name,
    });
}
