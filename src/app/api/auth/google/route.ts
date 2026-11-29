import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";

export async function POST(request: Request) {
    const { origin } = new URL(request.url);
    const supabase = await createClient();

    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
            redirectTo: `${origin}/api/auth/callback`,
            queryParams: {
                prompt: "select_account",
            },
        },
    });

    if (error || !data.url) {
        return NextResponse.json(
            { error: error?.message ?? "Gagal memulai login dengan Google." },
            { status: 400 }
        );
    }

    return NextResponse.json({ url: data.url });
}
