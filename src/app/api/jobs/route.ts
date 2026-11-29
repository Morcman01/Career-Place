import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { isUserProfileCompleted } from "@/app/lib/supabase/profile";
import { validateCreateJobListing } from "@/app/lib/validation/job";
import {
    calculateDistanceKm,
    normalizeRegion,
    regionsMatch,
} from "@/app/lib/jobs/geo";
import type { JobCategory, JobListingItem } from "@/app/lib/jobs/constants";

const JOB_SELECT_COLUMNS =
    "id, employer_id, category_id, title, description, job_type, salary_min, salary_max, salary_period, workers_needed, province, city, address, latitude, longitude, is_urgent, start_date, status, expires_at, created_at, updated_at";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_RADIUS_KM = 25;

type RawJobRow = Omit<JobListingItem, "category" | "distance_km">;

function parseNonNegativeNumber(param: string | null): number | null | "invalid" {
    if (param === null || param.trim() === "") return null;
    const value = Number(param);
    if (!Number.isFinite(value) || value < 0) return "invalid";
    return value;
}

export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const mine = searchParams.get("mine") === "true";
    const tab = searchParams.get("tab") ?? "";
    const categoryIdParam = searchParams.get("categoryId");
    const jobType = searchParams.get("jobType")?.trim() ?? "";
    const salaryPeriod = searchParams.get("salaryPeriod")?.trim() ?? "";
    const salaryMinParam = parseNonNegativeNumber(searchParams.get("salaryMin"));
    const salaryMaxParam = parseNonNegativeNumber(searchParams.get("salaryMax"));
    const radiusParam = parseNonNegativeNumber(searchParams.get("radiusKm"));
    const provinceFilter = searchParams.get("province")?.trim() ?? "";
    const cityFilter = searchParams.get("city")?.trim() ?? "";
    const searchQuery = searchParams.get("q")?.trim().toLowerCase() ?? "";
    const sortParam = searchParams.get("sort")?.trim() ?? "";

    if (tab && tab !== "terbaru" && tab !== "terdekat" && tab !== "urgent") {
        return NextResponse.json(
            { error: "Parameter tab tidak valid." },
            { status: 400 }
        );
    }
    if (salaryMinParam === "invalid") {
        return NextResponse.json(
            { error: "Parameter salaryMin tidak valid." },
            { status: 400 }
        );
    }
    if (salaryMaxParam === "invalid") {
        return NextResponse.json(
            { error: "Parameter salaryMax tidak valid." },
            { status: 400 }
        );
    }
    if (radiusParam === "invalid" || (radiusParam !== null && radiusParam <= 0)) {
        return NextResponse.json(
            { error: "Parameter radiusKm tidak valid." },
            { status: 400 }
        );
    }

    const now = new Date();
    const nowIso = now.toISOString();

    let query = supabase
        .from("job_listings")
        .select(JOB_SELECT_COLUMNS)
        .order("created_at", { ascending: false });

    if (mine) {
        query = query.eq("employer_id", user.id);
    } else {
        query = query
            .eq("status", "open")
            .or(`expires_at.is.null,expires_at.gt.${nowIso}`);
    }

    if (tab === "terbaru") {
        const weekAgoIso = new Date(now.getTime() - SEVEN_DAYS_MS).toISOString();
        query = query.gte("created_at", weekAgoIso);
    } else if (tab === "urgent") {
        query = query.eq("is_urgent", true);
    }

    if (categoryIdParam) {
        const categoryId = Number(categoryIdParam);
        if (!Number.isInteger(categoryId) || categoryId <= 0) {
            return NextResponse.json(
                { error: "Parameter categoryId tidak valid." },
                { status: 400 }
            );
        }
        query = query.eq("category_id", categoryId);
    }

    if (jobType) {
        query = query.eq("job_type", jobType);
    }

    if (salaryPeriod) {
        query = query.eq("salary_period", salaryPeriod);
    }

    const [jobsRes, categoriesRes, profileRes] = await Promise.all([
        query,
        supabase
            .from("job_categories")
            .select("id, name, slug")
            .order("name", { ascending: true }),
        supabase
            .from("profiles")
            .select("province, city, latitude, longitude")
            .eq("id", user.id)
            .maybeSingle(),
    ]);

    if (jobsRes.error) {
        return NextResponse.json({ error: jobsRes.error.message }, { status: 500 });
    }

    const categories = (categoriesRes.data ?? []) as JobCategory[];
    const categoryMap = new Map<number, JobCategory>();
    for (const cat of categories) {
        categoryMap.set(cat.id, cat);
    }

    const userProfile = profileRes.data;
    const hasUserCoords =
        typeof userProfile?.latitude === "number" &&
        typeof userProfile?.longitude === "number";
    const radiusKm = radiusParam ?? DEFAULT_RADIUS_KM;

    let items: JobListingItem[] = ((jobsRes.data ?? []) as RawJobRow[]).map(
        (job) => {
            const hasJobCoords =
                typeof job.latitude === "number" &&
                typeof job.longitude === "number";
            const distance_km =
                hasUserCoords && hasJobCoords
                    ? calculateDistanceKm(
                          userProfile.latitude as number,
                          userProfile.longitude as number,
                          job.latitude as number,
                          job.longitude as number
                      )
                    : null;

            return {
                ...job,
                category:
                    job.category_id !== null
                        ? categoryMap.get(job.category_id) ?? null
                        : null,
                distance_km,
            };
        }
    );

    if (tab === "terdekat") {
        items = items.filter((job) => {
            const withinRadius =
                job.distance_km !== null && job.distance_km <= radiusKm;
            const sameCity = regionsMatch(job.city, userProfile?.city);
            const sameProvince = regionsMatch(job.province, userProfile?.province);
            return withinRadius || sameCity || sameProvince;
        });
    } else if (radiusParam !== null && hasUserCoords) {
        items = items.filter(
            (job) => job.distance_km !== null && job.distance_km <= radiusParam
        );
    }

    if (salaryMinParam !== null) {
        items = items.filter((job) => {
            const effectiveMax = job.salary_max ?? job.salary_min;
            return effectiveMax !== null && effectiveMax >= salaryMinParam;
        });
    }

    if (salaryMaxParam !== null) {
        items = items.filter((job) => {
            const effectiveMin = job.salary_min ?? job.salary_max;
            return effectiveMin !== null && effectiveMin <= salaryMaxParam;
        });
    }

    if (provinceFilter) {
        const needle = normalizeRegion(provinceFilter);
        items = items.filter((job) =>
            normalizeRegion(job.province).includes(needle)
        );
    }

    if (cityFilter) {
        const needle = normalizeRegion(cityFilter);
        items = items.filter((job) =>
            normalizeRegion(job.city).includes(needle)
        );
    }

    if (searchQuery) {
        items = items.filter((job) => {
            const haystack = [
                job.title,
                job.description,
                job.city,
                job.province,
                job.category?.name ?? "",
            ]
                .join(" ")
                .toLowerCase();
            return haystack.includes(searchQuery);
        });
    }

    if (sortParam === "salary_desc") {
        items.sort((a, b) => {
            const sa = a.salary_max ?? a.salary_min ?? -1;
            const sb = b.salary_max ?? b.salary_min ?? -1;
            return sb - sa;
        });
    } else if (sortParam === "salary_asc") {
        items.sort((a, b) => {
            const sa = a.salary_min ?? a.salary_max ?? Number.MAX_SAFE_INTEGER;
            const sb = b.salary_min ?? b.salary_max ?? Number.MAX_SAFE_INTEGER;
            return sa - sb;
        });
    } else if (sortParam === "start_date_asc") {
        items.sort((a, b) => {
            if (!a.start_date && !b.start_date) return 0;
            if (!a.start_date) return 1;
            if (!b.start_date) return -1;
            return a.start_date.localeCompare(b.start_date);
        });
    } else if (tab === "terdekat" && !sortParam) {
        const proximityTier = (job: JobListingItem): number => {
            if (job.distance_km !== null && job.distance_km <= radiusKm) return 0;
            if (regionsMatch(job.city, userProfile?.city)) return 1;
            return 2;
        };
        items.sort((a, b) => {
            const tierDiff = proximityTier(a) - proximityTier(b);
            if (tierDiff !== 0) return tierDiff;
            if (a.distance_km !== null && b.distance_km !== null) {
                if (a.distance_km !== b.distance_km) {
                    return a.distance_km - b.distance_km;
                }
            }
            return b.created_at.localeCompare(a.created_at);
        });
    }

    const userName =
        user.user_metadata?.username ??
        user.user_metadata?.full_name ??
        user.user_metadata?.name ??
        user.email ??
        "";

    return NextResponse.json({
        jobs: items,
        categories,
        userName,
        userLocation: {
            province: userProfile?.province ?? null,
            city: userProfile?.city ?? null,
            hasCoordinates: hasUserCoords,
        },
    });
}

export async function POST(request: Request) {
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

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json(
            { error: "Body request tidak valid." },
            { status: 400 }
        );
    }

    const validation = validateCreateJobListing(body as Record<string, unknown>);
    if (!validation.ok) {
        return NextResponse.json(
            {
                error: "Data lowongan tidak valid.",
                fieldErrors: validation.fieldErrors,
            },
            { status: 400 }
        );
    }

    const payload = validation.data;

    const [profileCompleted, categoryRes] = await Promise.all([
        isUserProfileCompleted(supabase, user.id),
        payload.category_id !== null
            ? supabase
                  .from("job_categories")
                  .select("id")
                  .eq("id", payload.category_id)
                  .maybeSingle()
            : Promise.resolve({ data: { id: 0 }, error: null }),
    ]);

    if (!profileCompleted) {
        return NextResponse.json(
            {
                error: "Lengkapi profil kamu terlebih dahulu sebelum membuat lowongan kerja.",
                code: "PROFILE_INCOMPLETE",
            },
            { status: 403 }
        );
    }

    if (payload.category_id !== null) {
        if (categoryRes.error) {
            return NextResponse.json(
                { error: categoryRes.error.message },
                { status: 500 }
            );
        }

        if (!categoryRes.data) {
            return NextResponse.json(
                {
                    error: "Data lowongan tidak valid.",
                    fieldErrors: {
                        categoryId: "Kategori pekerjaan tidak ditemukan.",
                    },
                },
                { status: 400 }
            );
        }
    }

    const { data: job, error } = await supabase
        .from("job_listings")
        .insert({
            ...payload,
            employer_id: user.id,
            status: "open",
        })
        .select(JOB_SELECT_COLUMNS)
        .single();

    if (error) {
        if (error.code === "23514" || error.code === "23503") {
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        if (error.code === "42501") {
            return NextResponse.json(
                { error: "Kamu tidak memiliki izin untuk membuat lowongan ini." },
                { status: 403 }
            );
        }
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ job }, { status: 201 });
}
