export const MAX_USER_SKILLS = 5;

export type SkillItem = {
    id: number;
    slug: string;
    name: string;
    category: string;
    sort_order: number;
};

export type SkillIdsValidationResult =
    | { ok: true; skillIds: number[] }
    | { ok: false; error: string };

export function validateSkillIdsInput(raw: unknown): SkillIdsValidationResult {
    if (raw === undefined || raw === null) {
        return { ok: true, skillIds: [] };
    }

    if (!Array.isArray(raw)) {
        return {
            ok: false,
            error: "Format daftar keahlian tidak valid.",
        };
    }

    const seen = new Set<number>();
    const skillIds: number[] = [];

    for (const item of raw) {
        const parsed =
            typeof item === "number"
                ? item
                : typeof item === "string" && /^\d+$/.test(item.trim())
                  ? Number(item.trim())
                  : NaN;

        if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 32767) {
            return {
                ok: false,
                error: "Salah satu keahlian yang dipilih tidak valid.",
            };
        }

        if (!seen.has(parsed)) {
            seen.add(parsed);
            skillIds.push(parsed);
        }
    }

    if (skillIds.length > MAX_USER_SKILLS) {
        return {
            ok: false,
            error: `Maksimal pilih ${MAX_USER_SKILLS} keahlian.`,
        };
    }

    return { ok: true, skillIds };
}
