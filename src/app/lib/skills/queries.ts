import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_USER_SKILLS, type SkillItem } from "./constants";

const SKILLS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let skillsCatalogCache: { data: SkillItem[]; fetchedAt: number } | null = null;
let skillsCatalogInFlight: Promise<{
    skills: SkillItem[];
    migrationMissing: boolean;
    error: string | null;
}> | null = null;

function isMissingSkillsRelationError(code?: string | null, message?: string) {
    return (
        code === "42P01" ||
        code === "PGRST205" ||
        code === "PGRST202" ||
        code === "42883" ||
        (typeof message === "string" &&
            (message.includes("public.skills") ||
                message.includes("public.user_skills") ||
                message.includes("replace_my_skills")))
    );
}

function normalizeSkillRow(raw: unknown): SkillItem | null {
    if (!raw || typeof raw !== "object") return null;
    const row = raw as Record<string, unknown>;
    const id = Number(row.id);
    if (
        !Number.isInteger(id) ||
        typeof row.slug !== "string" ||
        typeof row.name !== "string" ||
        typeof row.category !== "string"
    ) {
        return null;
    }
    return {
        id,
        slug: row.slug,
        name: row.name,
        category: row.category,
        sort_order: Number(row.sort_order ?? id),
    };
}

export async function getSkillsCatalog(supabase: SupabaseClient): Promise<{
    skills: SkillItem[];
    migrationMissing: boolean;
    error: string | null;
}> {
    if (
        skillsCatalogCache &&
        Date.now() - skillsCatalogCache.fetchedAt < SKILLS_CACHE_TTL_MS
    ) {
        return {
            skills: skillsCatalogCache.data,
            migrationMissing: false,
            error: null,
        };
    }

    if (skillsCatalogInFlight) {
        return skillsCatalogInFlight;
    }

    skillsCatalogInFlight = Promise.resolve(
        supabase
            .from("skills")
            .select("id, slug, name, category, sort_order")
            .order("sort_order", { ascending: true })
    )
        .then(({ data, error }) => {
            if (error) {
                const missing = isMissingSkillsRelationError(
                    error.code,
                    error.message
                );
                console.warn("[skills] Failed to fetch skills catalog:", {
                    code: error.code,
                    message: error.message,
                });
                return {
                    skills: skillsCatalogCache?.data ?? [],
                    migrationMissing: missing,
                    error: missing ? null : error.message,
                };
            }

            const skills = (data ?? [])
                .map(normalizeSkillRow)
                .filter((item): item is SkillItem => item !== null);

            if (skills.length > 0) {
                skillsCatalogCache = { data: skills, fetchedAt: Date.now() };
            }

            return {
                skills,
                migrationMissing: false,
                error: null,
            };
        })
        .finally(() => {
            skillsCatalogInFlight = null;
        });

    return skillsCatalogInFlight;
}

export async function getUserSkills(
    supabase: SupabaseClient,
    userId: string
): Promise<{
    skills: SkillItem[];
    migrationMissing: boolean;
    error: string | null;
}> {
    const { data, error } = await supabase
        .from("user_skills")
        .select("skill_id, skills!inner(id, slug, name, category, sort_order)")
        .eq("user_id", userId);

    if (error) {
        const missing = isMissingSkillsRelationError(error.code, error.message);
        console.warn("[skills] Failed to fetch user_skills:", {
            code: error.code,
            message: error.message,
        });
        return {
            skills: [],
            migrationMissing: missing,
            error: missing ? null : error.message,
        };
    }

    const skills: SkillItem[] = [];
    for (const row of data ?? []) {
        const joined = (row as { skills?: unknown }).skills;
        const skillObj = Array.isArray(joined) ? joined[0] : joined;
        const normalized = normalizeSkillRow(skillObj);
        if (normalized) {
            skills.push(normalized);
        }
    }

    skills.sort((a, b) => a.sort_order - b.sort_order);

    return {
        skills,
        migrationMissing: false,
        error: null,
    };
}

export async function replaceUserSkills(
    supabase: SupabaseClient,
    skillIds: number[]
): Promise<
    | { ok: true; skills: SkillItem[] }
    | { ok: false; error: string; status: number }
> {
    if (skillIds.length > MAX_USER_SKILLS) {
        return {
            ok: false,
            error: `Maksimal pilih ${MAX_USER_SKILLS} keahlian.`,
            status: 400,
        };
    }

    const { data, error } = await supabase.rpc("replace_my_skills", {
        p_skill_ids: skillIds,
    });

    if (error) {
        if (isMissingSkillsRelationError(error.code, error.message)) {
            return {
                ok: false,
                error: "Fitur keahlian belum aktif di database. Jalankan migration user_skills terlebih dahulu.",
                status: 503,
            };
        }

        if (error.code === "23514") {
            return {
                ok: false,
                error: `Maksimal pilih ${MAX_USER_SKILLS} keahlian.`,
                status: 400,
            };
        }

        if (error.code === "23503") {
            return {
                ok: false,
                error: "Salah satu keahlian yang dipilih tidak ditemukan.",
                status: 400,
            };
        }

        if (error.code === "42501") {
            return {
                ok: false,
                error: "Kamu tidak memiliki izin untuk mengubah keahlian saat ini.",
                status: 403,
            };
        }

        console.warn("[skills] replace_my_skills RPC failed:", {
            code: error.code,
            message: error.message,
        });
        return {
            ok: false,
            error: "Gagal menyimpan keahlian. Silakan coba lagi.",
            status: 500,
        };
    }

    const skills = (Array.isArray(data) ? data : [])
        .map(normalizeSkillRow)
        .filter((item): item is SkillItem => item !== null)
        .sort((a, b) => a.sort_order - b.sort_order);

    return { ok: true, skills };
}
