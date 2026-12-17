import {
    buildRecommendationContext,
    calculateRecommendation,
    type RecommendationHistoryItem,
} from "@/app/lib/jobs/recommendation";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthenticatedUser } from "@/app/lib/supabase/auth";
import { getDisplayName } from "@/app/lib/supabase/auth";
import { getCurrentUserModerationState } from "@/app/lib/auth/require-admin";
import {
    getUserProfileLocation,
    resolveAvatarUrl,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import { getJobCategories } from "@/app/lib/jobs/categories";
import { getUserSkills } from "@/app/lib/skills/queries";
import {
    calculateDistanceKm,
    getBoundingBox,
    normalizeRegion,
    regionsMatch,
} from "@/app/lib/jobs/geo";
import {
    SORT_OPTIONS,
    type JobCategory,
    type JobEmployerSummary,
    type JobListingItem,
    type JobTab,
} from "@/app/lib/jobs/constants";

export const JOB_SELECT_COLUMNS =
    "id, employer_id, category_id, title, description, job_type, salary_min, salary_max, salary_period, workers_needed, province, city, address, latitude, longitude, is_urgent, start_date, status, expires_at, created_at, updated_at";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_RADIUS_KM = 25;
const DEFAULT_FEED_LIMIT = 100;
const MAX_FEED_LIMIT = 200;

const VALID_TABS = new Set<string>([
    "terbaru",
    "terdekat",
    "urgent",
    "rekomendasi",
]);
const VALID_SORTS = new Set<string>(SORT_OPTIONS.map((opt) => opt.value));

type RawJobRow = Omit<
    JobListingItem,
    "category" | "distance_km" | "employer" | "applicant_count"
>;

export async function fetchJobApplicationCounts(
    supabase: SupabaseClient,
    jobIds: string[]
): Promise<Map<string, number>> {
    const countMap = new Map<string, number>();
    if (jobIds.length === 0) return countMap;

    const rpcRes = await supabase.rpc("get_job_application_counts", {
        p_job_ids: jobIds,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        for (const row of rpcRes.data as {
            job_id: string;
            applicant_count: number | string;
        }[]) {
            const parsed = Number(row.applicant_count);
            if (row.job_id && Number.isFinite(parsed)) {
                countMap.set(row.job_id, parsed);
            }
        }
        return countMap;
    }

    // Graceful fallback if get_job_application_counts RPC hasn't been created yet:
    // counts only applications visible to the current user under RLS.
    const fallbackRes = await supabase
        .from("applications")
        .select("job_id")
        .in("job_id", jobIds)
        .neq("status", "withdrawn");

    if (!fallbackRes.error && Array.isArray(fallbackRes.data)) {
        for (const row of fallbackRes.data as { job_id: string }[]) {
            countMap.set(row.job_id, (countMap.get(row.job_id) ?? 0) + 1);
        }
    }

    return countMap;
}

export type UserLocationSummary = {
    province: string | null;
    city: string | null;
    hasCoordinates: boolean;
};

export type JobFeedParams = {
    mine: boolean;
    tab: JobTab | "";
    categoryId: number | null;
    jobType: string;
    salaryPeriod: string;
    salaryMin: number | null;
    salaryMax: number | null;
    radiusKm: number | null;
    province: string;
    city: string;
    searchQuery: string;
    sort: string;
    limit: number;
    includeMeta: boolean;
};

export type JobFeedResult = {
    jobs: JobListingItem[];
    categories?: JobCategory[];
    userName?: string;
    userUsername?: string;
    userAvatarUrl?: string | null;
    currentUserId?: string;
    isStaff?: boolean;
    userLocation: UserLocationSummary;
};

function parseNonNegativeNumber(
    param: string | null
): number | null | "invalid" {
    if (param === null || param.trim() === "") return null;
    const value = Number(param);
    if (!Number.isFinite(value) || value < 0) return "invalid";
    return value;
}

function escapeSqlLike(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function quotePostgrestValue(value: string): string {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function parseJobFeedParams(
    searchParams: URLSearchParams
): { ok: true; params: JobFeedParams } | { ok: false; error: string } {
    const mine = searchParams.get("mine") === "true";
    const tab = searchParams.get("tab")?.trim() ?? "";
    const categoryIdParam = searchParams.get("categoryId")?.trim() ?? "";
    const jobType = searchParams.get("jobType")?.trim() ?? "";
    const salaryPeriod = searchParams.get("salaryPeriod")?.trim() ?? "";
    const salaryMinParam = parseNonNegativeNumber(searchParams.get("salaryMin"));
    const salaryMaxParam = parseNonNegativeNumber(searchParams.get("salaryMax"));
    const radiusParam = parseNonNegativeNumber(searchParams.get("radiusKm"));
    const province = (searchParams.get("province")?.trim() ?? "").slice(0, 100);
    const city = (searchParams.get("city")?.trim() ?? "").slice(0, 100);
    const searchQuery = (searchParams.get("q")?.trim().toLowerCase() ?? "").slice(
        0,
        100
    );
    const sort = searchParams.get("sort")?.trim() ?? "";
    const limitParam = searchParams.get("limit")?.trim() ?? "";
    const includeMeta = searchParams.get("includeMeta") !== "0";

    if (tab && !VALID_TABS.has(tab)) {
        return {
            ok: false,
            error: "Parameter tab tidak valid.",
        };
    }

    if (mine && tab === "rekomendasi") {
        return {
            ok: false,
            error: "Tab rekomendasi tidak dapat digunakan bersama parameter mine.",
        };
    }

    if (sort && !VALID_SORTS.has(sort)) {
        return {
            ok: false,
            error: "Parameter sort tidak valid.",
        };
    }

    let categoryId: number | null = null;
    if (categoryIdParam) {
        const parsed = Number(categoryIdParam);
        if (!Number.isInteger(parsed) || parsed <= 0) {
            return { ok: false, error: "Parameter categoryId tidak valid." };
        }
        categoryId = parsed;
    }

    if (salaryMinParam === "invalid") {
        return { ok: false, error: "Parameter salaryMin tidak valid." };
    }
    if (salaryMaxParam === "invalid") {
        return { ok: false, error: "Parameter salaryMax tidak valid." };
    }
    if (
        radiusParam === "invalid" ||
        (radiusParam !== null && radiusParam <= 0)
    ) {
        return { ok: false, error: "Parameter radiusKm tidak valid." };
    }

    let limit = DEFAULT_FEED_LIMIT;
    if (limitParam) {
        const parsedLimit = Number(limitParam);
        if (!Number.isInteger(parsedLimit) || parsedLimit <= 0) {
            return { ok: false, error: "Parameter limit tidak valid." };
        }
        limit = Math.min(parsedLimit, MAX_FEED_LIMIT);
    }

    return {
        ok: true,
        params: {
            mine,
            tab: tab as JobTab | "",
            categoryId,
            jobType,
            salaryPeriod,
            salaryMin: salaryMinParam,
            salaryMax: salaryMaxParam,
            radiusKm: radiusParam,
            province,
            city,
            searchQuery,
            sort,
            limit,
            includeMeta,
        },
    };
}

export async function queryJobsFeed(
    supabase: SupabaseClient,
    user: AuthenticatedUser,
    params: JobFeedParams
): Promise<
    { ok: true; data: JobFeedResult } | { ok: false; error: string }
> {
    const isRecommendation =
        params.tab === "rekomendasi";

    const needsProfileBeforeQuery =
        params.tab === "terdekat" ||
        params.radiusKm !== null;
    const needsCategoriesBeforeQuery = Boolean(params.searchQuery);

    // Fetch only what is required to construct SQL filters up front (both are TTL-cached
    // so warm requests resolve in 0ms). On cold starts for standard feeds (e.g. initial
    // homepage load), run job_listings, categories, and profile in a single parallel wave.
    let categoriesRes: { categories: JobCategory[]; error: string | null } | null =
        null;
    let userProfile: Awaited<ReturnType<typeof getUserProfileLocation>> | undefined;

    if (needsProfileBeforeQuery || needsCategoriesBeforeQuery) {
        const [preCat, preProfile] = await Promise.all([
            needsCategoriesBeforeQuery
                ? getJobCategories(supabase)
                : Promise.resolve(null),
            needsProfileBeforeQuery
                ? getUserProfileLocation(supabase, user.id)
                : Promise.resolve(undefined),
        ]);
        categoriesRes = preCat;
        userProfile = preProfile;
    }

    const buildUserLocation = (
        profile: Awaited<ReturnType<typeof getUserProfileLocation>> | null | undefined
    ): UserLocationSummary => ({
        province: profile?.province ?? null,
        city: profile?.city ?? null,
        hasCoordinates:
            typeof profile?.latitude === "number" &&
            typeof profile?.longitude === "number",
    });

    const buildMeta = (
        categories: JobCategory[],
        profile: Awaited<ReturnType<typeof getUserProfileLocation>> | null | undefined,
        isStaff = false
    ): Pick<
        JobFeedResult,
        | "categories"
        | "userName"
        | "userUsername"
        | "userAvatarUrl"
        | "currentUserId"
        | "isStaff"
    > =>
        params.includeMeta
            ? {
                  categories,
                  userName: getDisplayName(
                      user,
                      profile?.full_name,
                      profile?.username
                  ),
                  userUsername: resolveUsername(
                      user,
                      profile?.username,
                      profile?.full_name
                  ),
                  userAvatarUrl: resolveAvatarUrl(user, profile?.avatar_url),
                  currentUserId: user.id,
                  isStaff,
              }
            : {};

    // Short-circuit if user asks for "terdekat" without any profile location or coordinates
    const hasPreUserCoords =
        typeof userProfile?.latitude === "number" &&
        typeof userProfile?.longitude === "number";
    const normUserCity = normalizeRegion(userProfile?.city);
    const normUserProvince = normalizeRegion(userProfile?.province);
    if (
        params.tab === "terdekat" &&
        !hasPreUserCoords &&
        !normUserCity &&
        !normUserProvince
    ) {
        const finalCats =
            categoriesRes ?? (params.includeMeta ? await getJobCategories(supabase) : { categories: [], error: null });
        return {
            ok: true,
            data: {
                jobs: [],
                ...buildMeta(finalCats.categories, userProfile),
                userLocation: buildUserLocation(userProfile),
            },
        };
    }

    // Short-circuit impossible salary range
    if (
        params.salaryMin !== null &&
        params.salaryMax !== null &&
        params.salaryMin > params.salaryMax
    ) {
        const [finalCats, finalProfile] = await Promise.all([
            categoriesRes
                ? Promise.resolve(categoriesRes)
                : params.includeMeta
                  ? getJobCategories(supabase)
                  : Promise.resolve({ categories: [] as JobCategory[], error: null }),
            userProfile !== undefined
                ? Promise.resolve(userProfile)
                : getUserProfileLocation(supabase, user.id),
        ]);
        return {
            ok: true,
            data: {
                jobs: [],
                ...buildMeta(finalCats.categories, finalProfile),
                userLocation: buildUserLocation(finalProfile),
            },
        };
    }

    const radiusKm = params.radiusKm ?? DEFAULT_RADIUS_KM;
    const now = new Date();
    const nowIso = now.toISOString();

    let query = supabase.from("job_listings").select(JOB_SELECT_COLUMNS);

    if (params.mine) {
        query = query.eq("employer_id", user.id);
    } else {
        query = query
            .eq("status", "open")
            .or(`expires_at.is.null,expires_at.gt.${nowIso}`);
    }

    if (isRecommendation) {
        query = query
            .eq("moderation_status", "active")
            .neq("employer_id", user.id);
    }

    if (params.tab === "terbaru") {
        const weekAgoIso = new Date(
            now.getTime() - SEVEN_DAYS_MS
        ).toISOString();
        query = query.gte("created_at", weekAgoIso);
    } else if (params.tab === "urgent") {
        query = query.eq("is_urgent", true);
    }

    if (params.categoryId !== null) {
        query = query.eq("category_id", params.categoryId);
    }

    if (params.jobType) {
        query = query.eq("job_type", params.jobType);
    }

    if (params.salaryPeriod) {
        query = query.eq("salary_period", params.salaryPeriod);
    }

    // Push overlap-based salary range filters down to PostgreSQL
    if (params.salaryMin !== null) {
        query = query.or(
            `salary_max.gte.${params.salaryMin},and(salary_max.is.null,salary_min.gte.${params.salaryMin})`
        );
    }

    if (params.salaryMax !== null) {
        query = query.or(
            `salary_min.lte.${params.salaryMax},and(salary_min.is.null,salary_max.lte.${params.salaryMax})`
        );
    }

    // Push region substring filters down to PostgreSQL
    const normProvinceFilter = params.province
        ? normalizeRegion(params.province)
        : "";
    if (normProvinceFilter) {
        query = query.ilike(
            "province",
            `%${escapeSqlLike(normProvinceFilter)}%`
        );
    }

    const normCityFilter = params.city ? normalizeRegion(params.city) : "";
    if (normCityFilter) {
        query = query.ilike("city", `%${escapeSqlLike(normCityFilter)}%`);
    }

    // Push proximity pre-filter (bounding box + city/province) down to PostgreSQL
    if (params.tab === "terdekat") {
        const nearbyConditions: string[] = [];
        if (hasPreUserCoords) {
            const box = getBoundingBox(
                userProfile!.latitude as number,
                userProfile!.longitude as number,
                radiusKm
            );
            if (box.minLon !== null && box.maxLon !== null) {
                nearbyConditions.push(
                    `and(latitude.gte.${box.minLat},latitude.lte.${box.maxLat},longitude.gte.${box.minLon},longitude.lte.${box.maxLon})`
                );
            } else {
                nearbyConditions.push(
                    `and(latitude.gte.${box.minLat},latitude.lte.${box.maxLat})`
                );
            }
        }
        if (normUserCity) {
            nearbyConditions.push(
                `city.ilike.${quotePostgrestValue(`%${escapeSqlLike(normUserCity)}%`)}`
            );
        }
        if (normUserProvince) {
            nearbyConditions.push(
                `province.ilike.${quotePostgrestValue(`%${escapeSqlLike(normUserProvince)}%`)}`
            );
        }
        if (nearbyConditions.length > 0) {
            query = query.or(nearbyConditions.join(","));
        }
    } else if (params.radiusKm !== null && hasPreUserCoords) {
        const box = getBoundingBox(
            userProfile!.latitude as number,
            userProfile!.longitude as number,
            params.radiusKm
        );
        query = query
            .gte("latitude", box.minLat)
            .lte("latitude", box.maxLat);
        if (box.minLon !== null && box.maxLon !== null) {
            query = query
                .gte("longitude", box.minLon)
                .lte("longitude", box.maxLon);
        }
    }

    // Push keyword search down to PostgreSQL (including matching category IDs)
    if (params.searchQuery) {
        const quotedPattern = quotePostgrestValue(
            `%${escapeSqlLike(params.searchQuery)}%`
        );
        const searchConditions = [
            `title.ilike.${quotedPattern}`,
            `description.ilike.${quotedPattern}`,
            `city.ilike.${quotedPattern}`,
            `province.ilike.${quotedPattern}`,
        ];
        const matchingCategoryIds = (categoriesRes?.categories ?? [])
            .filter((cat) => cat.name.toLowerCase().includes(params.searchQuery))
            .map((cat) => cat.id);
        if (matchingCategoryIds.length > 0) {
            searchConditions.push(
                `category_id.in.(${matchingCategoryIds.join(",")})`
            );
        }
        query = query.or(searchConditions.join(","));
    }

    // Push sorting to PostgreSQL where directly expressible
    if (isRecommendation) {
        query = query
            .order("created_at", { ascending: false })
            .order("id", { ascending: true });
    } else if (params.sort === "start_date_asc") {
        query = query
            .order("start_date", {
                ascending: true,
                nullsFirst: false,
            })
            .order("created_at", {
                ascending: false,
            });
    } else {
        query = query.order("created_at", {
            ascending: false,
        });
    }

    // Apply safe upper bound (fetch slightly extra when JS post-filtering on Haversine radius)
    const needsRadiusPostFilter =
        (params.tab === "terdekat" && hasPreUserCoords) ||
        (params.radiusKm !== null && hasPreUserCoords);
    const MAX_RECOMMENDATION_CANDIDATES = 500;

    const dbLimit = isRecommendation
        ? MAX_RECOMMENDATION_CANDIDATES
        : needsRadiusPostFilter
          ? Math.min(params.limit * 2, MAX_FEED_LIMIT)
          : params.limit;

    query = query.limit(dbLimit);

    const [jobsRes, finalCategoriesRes, finalUserProfile, viewerModState] =
        await Promise.all([
            query,
            categoriesRes
                ? Promise.resolve(categoriesRes)
                : getJobCategories(supabase),
            userProfile !== undefined
                ? Promise.resolve(userProfile)
                : getUserProfileLocation(supabase, user.id),
            params.includeMeta
                ? getCurrentUserModerationState(supabase, user.id)
                : Promise.resolve(null),
        ]);

    const viewerIsStaff =
        viewerModState?.role === "admin" ||
        viewerModState?.role === "moderator";

    if (jobsRes.error) {
        return { ok: false, error: jobsRes.error.message };
    }

    const categories = finalCategoriesRes.categories;
    const categoryMap = new Map<number, JobCategory>();
    for (const cat of categories) {
        categoryMap.set(cat.id, cat);
    }

    const hasUserCoords =
        typeof finalUserProfile?.latitude === "number" &&
        typeof finalUserProfile?.longitude === "number";
    const userLocation = buildUserLocation(finalUserProfile);

    let items: JobListingItem[] = ((jobsRes.data ?? []) as RawJobRow[]).map(
        (job) => {
            const hasJobCoords =
                typeof job.latitude === "number" &&
                typeof job.longitude === "number";
            const distance_km =
                hasUserCoords && hasJobCoords
                    ? calculateDistanceKm(
                          finalUserProfile!.latitude as number,
                          finalUserProfile!.longitude as number,
                          job.latitude as number,
                          job.longitude as number
                      )
                    : null;

            return {
                ...job,
                employer: null,
                applicant_count: 0,
                category:
                    job.category_id !== null
                        ? categoryMap.get(job.category_id) ?? null
                        : null,
                distance_km,
            };
        }
    );

    // Exact Haversine + normalized region verification after SQL bounding-box pre-filter
    if (params.tab === "terdekat") {
        items = items.filter((job) => {
            const withinRadius =
                job.distance_km !== null && job.distance_km <= radiusKm;
            const sameCity = regionsMatch(job.city, finalUserProfile?.city);
            const sameProvince = regionsMatch(
                job.province,
                finalUserProfile?.province
            );
            return withinRadius || sameCity || sameProvince;
        });
    } else if (params.radiusKm !== null && hasUserCoords) {
        items = items.filter(
            (job) =>
                job.distance_km !== null && job.distance_km <= params.radiusKm!
        );
    }

    if (normProvinceFilter) {
        items = items.filter((job) =>
            normalizeRegion(job.province).includes(normProvinceFilter)
        );
    }

    if (normCityFilter) {
        items = items.filter((job) =>
            normalizeRegion(job.city).includes(normCityFilter)
        );
    }

        // =====================================================
    // RECOMMENDATION CAPACITY FILTER
    // =====================================================

    if (isRecommendation && items.length > 0) {

        const candidateIds = items.map(
            (job) => job.id
        );

        const { data, error } = await supabase.rpc(
            "get_recommendation_eligible_jobs",
            {
                p_job_ids: candidateIds,
            }
        );

        if (error || !Array.isArray(data)) {

            console.error(
                "[recommendation] Capacity check failed:",
                error?.message ?? "Invalid RPC response"
            );

            return {
                ok: false,
                error:
                    "Gagal memeriksa ketersediaan kuota lowongan.",
            };
        }

        const eligibleJobIds = new Set(
            (
                data as {
                    job_id: string;
                }[]
            ).map((row) => row.job_id)
        );

        items = items.filter((job) =>
            eligibleJobIds.has(job.id)
        );
    }

        // =====================================================
    // PERSONALIZED JOB RECOMMENDATION
    // =====================================================

    if (isRecommendation && items.length > 0) {
        type HistoryJob = {
            category_id: number | null;
            job_type: string;
            moderation_status: string;
        };

        type ApplicationHistoryRow = {
            job_id: string;
            status: string;
            attempt_count: number;
            job: HistoryJob | HistoryJob[] | null;
        };

        const applications: ApplicationHistoryRow[] = [];

        const HISTORY_PAGE_SIZE = 200;

        // Fetch user's profile skills in parallel with application history.
        const userSkillsPromise = getUserSkills(supabase, user.id);

        // Fetch only applications belonging to
        // the currently authenticated user.

        for (
            let offset = 0;
            ;
            offset += HISTORY_PAGE_SIZE
        ) {
            const { data, error } = await supabase
                .from("applications")
                .select(`
                    job_id,
                    status,
                    attempt_count,
                    job:job_listings (
                        category_id,
                        job_type,
                        moderation_status
                    )
                `)
                .eq("applicant_id", user.id)
                .order("id", { ascending: true })
                .range(
                    offset,
                    offset + HISTORY_PAGE_SIZE - 1
                );

            if (error) {
                console.error(
                    "[recommendation] Failed to load history:",
                    error.message
                );

                return {
                    ok: false,
                    error:
                        "Gagal memuat riwayat rekomendasi.",
                };
            }

            const rows = (data ?? []) as unknown as
                ApplicationHistoryRow[];

            applications.push(...rows);

            if (rows.length < HISTORY_PAGE_SIZE) {
                break;
            }
        }

        // ---------------------------------------------
        // Map existing applications by job ID
        // ---------------------------------------------

        const applicationMap = new Map(
            applications.map((application) => [
                application.job_id,
                application,
            ])
        );

        // ---------------------------------------------
        // Build personalized preference history
        // ---------------------------------------------

        const history: RecommendationHistoryItem[] =
            [];

        for (const application of applications) {
            const relatedJob = Array.isArray(
                application.job
            )
                ? application.job[0]
                : application.job;

            if (!relatedJob) {
                continue;
            }

            if (
                relatedJob.moderation_status !== "active"
            ) {
                continue;
            }

            history.push({
                status: application.status,
                category_id: relatedJob.category_id,
                job_type: relatedJob.job_type,
            });
        }

        // ---------------------------------------------
        // Filter application eligibility
        // ---------------------------------------------

        items = items.filter((job) => {
            if (job.employer_id === user.id) {
                return false;
            }

            const application =
                applicationMap.get(job.id);

            // Never applied before
            if (!application) {
                return true;
            }

            // Allow a recommendation for withdrawn
            // applications with one attempt remaining.
            if (
                application.status === "withdrawn" &&
                application.attempt_count === 1
            ) {
                return true;
            }

            // Block pending, accepted, rejected,
            // permanently withdrawn, and unknown states.
            return false;
        });

        // ---------------------------------------------
        // Build recommendation context
        // ---------------------------------------------

        const userSkillsResult = await userSkillsPromise;

        const context = buildRecommendationContext(
            {
                city:
                    finalUserProfile?.city ?? null,

                province:
                    finalUserProfile?.province ?? null,

                latitude:
                    finalUserProfile?.latitude ?? null,

                longitude:
                    finalUserProfile?.longitude ?? null,
            },
            history,
            userSkillsResult.skills
        );

        // ---------------------------------------------
        // Calculate weighted recommendation scores
        // ---------------------------------------------

        items = items.map((job) => {
            const recommendation =
                calculateRecommendation(
                    job,
                    context,
                    now.getTime()
                );

            return {
                ...job,
                recommendation,
                distance_km:
                    recommendation.distanceKm,
            };
        });

        // ---------------------------------------------
        // Rank recommendations
        // ---------------------------------------------

        items.sort((a, b) => {
            const scoreA =
                a.recommendation?.score ?? 0;

            const scoreB =
                b.recommendation?.score ?? 0;

            const scoreDifference =
                scoreB - scoreA;

            if (scoreDifference !== 0) {
                return scoreDifference;
            }

            // Tie breaker: newest listing first.
            const dateDifference =
                b.created_at.localeCompare(
                    a.created_at
                );

            if (dateDifference !== 0) {
                return dateDifference;
            }

            // Stable final tie breaker.
            return a.id.localeCompare(b.id);
        });
    }

    // Apply in-memory sorts that depend on coalesced salary or proximity tiers
    if (isRecommendation) {
        // Recommendation items are already ranked
        // by their personalized weighted score.
    } else if (params.sort === "salary_desc") {
        items.sort((a, b) => {
            const sa = a.salary_max ?? a.salary_min ?? -1;
            const sb = b.salary_max ?? b.salary_min ?? -1;
            if (sb !== sa) return sb - sa;
            return b.created_at.localeCompare(a.created_at);
        });
    } else if (params.sort === "salary_asc") {
        items.sort((a, b) => {
            const sa = a.salary_min ?? a.salary_max ?? Number.MAX_SAFE_INTEGER;
            const sb = b.salary_min ?? b.salary_max ?? Number.MAX_SAFE_INTEGER;
            if (sa !== sb) return sa - sb;
            return b.created_at.localeCompare(a.created_at);
        });
    } else if (params.tab === "terdekat" && !params.sort) {
        const proximityTier = (job: JobListingItem): number => {
            if (job.distance_km !== null && job.distance_km <= radiusKm) {
                return 0;
            }
            if (regionsMatch(job.city, finalUserProfile?.city)) return 1;
            return 2;
        };
        items.sort((a, b) => {
            const tierA = proximityTier(a);
            const tierB = proximityTier(b);
            if (tierA !== tierB) return tierA - tierB;
            // Strict weak ordering: tier 0 guarantees non-null distance_km on all elements
            if (tierA === 0) {
                const distDiff =
                    (a.distance_km as number) - (b.distance_km as number);
                if (distDiff !== 0) return distDiff;
            }
            return b.created_at.localeCompare(a.created_at);
        });
    }

    // Keep public feed restricted to active listings (while letting original authors
    // still see their own shadowbanned / pending_review listings without tipping them off)
    if (!params.mine && !isRecommendation) {
        const modCheckRes = await supabase
            .from("job_listings")
            .select("id, moderation_status")
            .in(
                "id",
                items.map((j) => j.id)
            );
        if (!modCheckRes.error && Array.isArray(modCheckRes.data)) {
            const modMap = new Map<string, string>(
                (
                    modCheckRes.data as {
                        id: string;
                        moderation_status: string;
                    }[]
                ).map((r) => [r.id, r.moderation_status])
            );
            items = items
                .map((j) => ({
                    ...j,
                    moderation_status: modMap.get(j.id) ?? "active",
                }))
                .filter((j) => {
                    if (j.moderation_status === "active") return true;
                    if (
                        j.employer_id === user.id &&
                        j.moderation_status !== "removed"
                    ) {
                        return true;
                    }
                    return false;
                });
        }
    }

    if (items.length > params.limit) {
        items = items.slice(0, params.limit);
    }

    // Batch-enrich displayed items with employer overview & total applicant counts
    if (items.length > 0) {
        const employerIds = [...new Set(items.map((j) => j.employer_id))];
        const jobIds = items.map((j) => j.id);

        const [employersRes, countMap] = await Promise.all([
            supabase
                .from("public_profiles")
                .select("id, username, full_name, avatar_url, city")
                .in("id", employerIds),
            fetchJobApplicationCounts(supabase, jobIds),
        ]);

        const employerMap = new Map<string, JobEmployerSummary>();
        if (!employersRes.error && Array.isArray(employersRes.data)) {
            for (const emp of employersRes.data as JobEmployerSummary[]) {
                employerMap.set(emp.id, emp);
            }
        }

        items = items.map((job) => ({
            ...job,
            employer: employerMap.get(job.employer_id) ?? null,
            applicant_count: countMap.get(job.id) ?? 0,
        }));
    }

    return {
        ok: true,
        data: {
            jobs: items,
            ...buildMeta(categories, finalUserProfile, viewerIsStaff),
            userLocation,
        },
    };
}
