import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import {
    getDisplayName,
    requireAuthenticatedUser,
} from "@/app/lib/supabase/auth";

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    return NextResponse.json({
        id: auth.user.id,
        email: auth.user.email,
        name: getDisplayName(auth.user),
    });
}
