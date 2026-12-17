import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { validateSkillIdsInput } from "@/app/lib/skills/constants";
import {
    getSkillsCatalog,
    getUserSkills,
    replaceUserSkills,
} from "@/app/lib/skills/queries";

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const [catalogRes, userSkillsRes] = await Promise.all([
        getSkillsCatalog(supabase),
        getUserSkills(supabase, auth.user.id),
    ]);

    if (catalogRes.error || userSkillsRes.error) {
        return NextResponse.json(
            { error: "Gagal memuat data keahlian." },
            { status: 500 }
        );
    }

    return NextResponse.json({
        skills: userSkillsRes.skills,
        catalog: catalogRes.skills,
        migrationMissing:
            catalogRes.migrationMissing || userSkillsRes.migrationMissing,
    });
}

export async function PUT(request: Request) {
    const body = await request.json().catch(() => null);
    const rawSkillIds =
        body && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>).skillIds
            : undefined;

    const validation = validateSkillIdsInput(rawSkillIds);
    if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const result = await replaceUserSkills(supabase, validation.skillIds);
    if (!result.ok) {
        return NextResponse.json(
            { error: result.error },
            { status: result.status }
        );
    }

    return NextResponse.json({
        ok: true,
        skills: result.skills,
    });
}
