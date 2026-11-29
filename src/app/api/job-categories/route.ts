import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getJobCategories } from "@/app/lib/jobs/categories";

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { categories, error } = await getJobCategories(supabase);

    if (error && categories.length === 0) {
        return NextResponse.json({ error }, { status: 500 });
    }

    return NextResponse.json({ categories });
}
