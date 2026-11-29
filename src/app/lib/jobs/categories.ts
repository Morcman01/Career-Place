import type { SupabaseClient } from "@supabase/supabase-js";
import type { JobCategory } from "@/app/lib/jobs/constants";

const CATEGORIES_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let categoriesCache: { data: JobCategory[]; fetchedAt: number } | null = null;
let categoriesInFlight: Promise<{
    categories: JobCategory[];
    error: string | null;
}> | null = null;

export async function getJobCategories(
    supabase: SupabaseClient
): Promise<{ categories: JobCategory[]; error: string | null }> {
    if (
        categoriesCache &&
        Date.now() - categoriesCache.fetchedAt < CATEGORIES_CACHE_TTL_MS
    ) {
        return { categories: categoriesCache.data, error: null };
    }

    if (categoriesInFlight) {
        return categoriesInFlight;
    }

    categoriesInFlight = Promise.resolve(
        supabase
            .from("job_categories")
            .select("id, name, slug")
            .order("name", { ascending: true })
    )
        .then(({ data, error }) => {
            if (error) {
                console.warn("[categories] Failed to fetch job_categories:", {
                    code: error.code,
                    message: error.message,
                });
                return {
                    categories: categoriesCache?.data ?? [],
                    error: error.message,
                };
            }

            const categories = (data ?? []) as JobCategory[];
            categoriesCache = { data: categories, fetchedAt: Date.now() };
            return { categories, error: null };
        })
        .finally(() => {
            categoriesInFlight = null;
        });

    return categoriesInFlight;
}

export async function verifyJobCategoryExists(
    supabase: SupabaseClient,
    categoryId: number
): Promise<{ exists: boolean; error: string | null }> {
    // Fast path: check fresh cache first
    if (
        categoriesCache &&
        Date.now() - categoriesCache.fetchedAt < CATEGORIES_CACHE_TTL_MS &&
        categoriesCache.data.some((cat) => cat.id === categoryId)
    ) {
        return { exists: true, error: null };
    }

    // Fallback to DB lookup so newly added categories or cache misses still succeed
    const { data, error } = await supabase
        .from("job_categories")
        .select("id")
        .eq("id", categoryId)
        .maybeSingle();

    if (error) {
        return { exists: false, error: error.message };
    }

    return { exists: Boolean(data), error: null };
}
