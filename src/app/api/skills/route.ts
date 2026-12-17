import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getSkillsCatalog } from "@/app/lib/skills/queries";

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { skills, migrationMissing, error } =
        await getSkillsCatalog(supabase);

    if (error) {
        return NextResponse.json(
            { error: "Gagal memuat daftar keahlian." },
            { status: 500 }
        );
    }

    return NextResponse.json({
        skills,
        migrationMissing,
    });
}
