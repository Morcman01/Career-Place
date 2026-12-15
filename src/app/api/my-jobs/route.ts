import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { getJobCategories } from "@/app/lib/jobs/categories";
import type { JobCategory } from "@/app/lib/jobs/constants";
import type {
    MyJobApplicantItem,
    MyJobListingItem,
    PublicProfileSummary,
} from "@/app/lib/dashboard/types";

const CV_UPLOADS_BUCKET = "cv-uploads";
const SIGNED_URL_EXPIRES_IN = 5 * 60; // 5 minutes

type RawJobRow = {
    id: string;
    category_id: number | null;
    title: string;
    description: string;
    job_type: string;
    salary_min: number | null;
    salary_max: number | null;
    salary_period: string | null;
    workers_needed: number;
    province: string;
    city: string;
    address: string | null;
    is_urgent: boolean;
    start_date: string | null;
    expires_at: string | null;
    status: string;
    created_at: string;
    updated_at: string;
};

type RawApplicationRow = {
    id: string;
    job_id: string;
    applicant_id: string;
    message: string | null;
    status: string;
    cv_url: string | null;
    created_at: string;
    updated_at: string;
    accepted_at?: string | null;
    attempt_count: number;
};

export async function GET() {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const accountFailure = await getAccountAccessFailure(supabase, auth.user.id);

    if (accountFailure?.status === 503) {
        return NextResponse.json(
            {
                error: accountFailure.error,
                code: "ACCOUNT_STATUS_UNAVAILABLE",
            },
            { status: 503 }
        );
    }

    if (accountFailure) {
        return NextResponse.json(
            { error: "Akunmu sedang diblokir." },
            { status: 403 }
        );
    }

    const [jobsRes, categoriesRes] = await Promise.all([
        supabase
            .from("job_listings")
            .select(
                "id, category_id, title, description, job_type, salary_min, salary_max, salary_period, workers_needed, province, city, address, is_urgent, start_date, expires_at, status, created_at, updated_at"
            )
            .eq("employer_id", auth.user.id)
            .order("created_at", { ascending: false })
            .limit(100),
        getJobCategories(supabase),
    ]);

    if (jobsRes.error) {
        console.warn("[my-jobs] jobs query failed:", jobsRes.error.message);
        return NextResponse.json(
            { error: "Gagal memuat daftar lokermu." },
            { status: 500 }
        );
    }

    const jobs = (jobsRes.data ?? []) as RawJobRow[];
    if (jobs.length === 0) {
        return NextResponse.json({ jobs: [] as MyJobListingItem[] });
    }

    const categoryMap = new Map<number, JobCategory>(
        categoriesRes.categories.map((c) => [c.id, c])
    );

    const jobIds = jobs.map((j) => j.id);

    // Query applications for employer's jobs (gracefully fall back if accepted_at column not yet migrated)
    let rawApplications: RawApplicationRow[] = [];
    const appsRes = await supabase
        .from("applications")
        .select(
            "id, job_id, applicant_id, message, status, cv_url, created_at, updated_at, accepted_at, attempt_count"
        )
        .in("job_id", jobIds)
        .order("created_at", { ascending: false })
        .limit(500);

    if (appsRes.error) {
        if (appsRes.error.code === "42703" || appsRes.error.code === "PGRST204") {
            const fallbackRes = await supabase
                .from("applications")
                .select(
                    "id, job_id, applicant_id, message, status, cv_url, created_at, updated_at, attempt_count"
                )
                .in("job_id", jobIds)
                .order("created_at", { ascending: false })
                .limit(500);
            if (fallbackRes.error) {
                console.warn(
                    "[my-jobs] fallback apps query failed:",
                    fallbackRes.error.message
                );
                return NextResponse.json(
                    { error: "Gagal memuat daftar pelamar." },
                    { status: 500 }
                );
            }
            rawApplications = (fallbackRes.data ?? []) as RawApplicationRow[];
        } else {
            console.warn("[my-jobs] apps query failed:", appsRes.error.message);
            return NextResponse.json(
                { error: "Gagal memuat daftar pelamar." },
                { status: 500 }
            );
        }
    } else {
        rawApplications = (appsRes.data ?? []) as RawApplicationRow[];
    }

    const applicantIds = [...new Set(rawApplications.map((a) => a.applicant_id))];
    const appIds = rawApplications.map((a) => a.id);

    const [profilesRes, hiresRes, myReviewsRes] = await Promise.all([
        applicantIds.length > 0
            ? supabase
                  .from("public_profiles")
                  .select("id, username, full_name, avatar_url, city")
                  .in("id", applicantIds)
            : Promise.resolve({ data: [], error: null }),
        appIds.length > 0
            ? supabase
                  .from("job_hires")
                  .select("application_id, hired_at")
                  .in("application_id", appIds)
            : Promise.resolve({ data: [], error: null }),
        appIds.length > 0
            ? supabase
                  .from("user_reviews")
                  .select("id, application_id, rating, comment, created_at")
                  .eq("reviewer_id", auth.user.id)
                  .in("application_id", appIds)
            : Promise.resolve({ data: [], error: null }),
    ]);

    const profileMap = new Map<string, PublicProfileSummary>();
    if (!profilesRes.error && Array.isArray(profilesRes.data)) {
        for (const p of profilesRes.data as PublicProfileSummary[]) {
            profileMap.set(p.id, p);
        }
    }

    const hireDateMap = new Map<string, string>();
    if (!hiresRes.error && Array.isArray(hiresRes.data)) {
        for (const h of hiresRes.data) {
            hireDateMap.set(h.application_id, h.hired_at);
        }
    }

    const myReviewMap = new Map<
        string,
        { id: string; rating: number; comment: string | null; createdAt: string }
    >();
    if (!myReviewsRes.error && Array.isArray(myReviewsRes.data)) {
        for (const r of myReviewsRes.data) {
            myReviewMap.set(r.application_id, {
                id: r.id,
                rating: r.rating,
                comment: r.comment ?? null,
                createdAt: r.created_at,
            });
        }
    }

    // Batch generate signed URLs for applicant CVs if any exist
    const cvSignedUrlMap = new Map<string, string>();
    const cvPaths = [
        ...new Set(
            rawApplications
                .map((a) => a.cv_url)
                .filter((p): p is string => typeof p === "string" && p.trim() !== "")
        ),
    ];
    if (cvPaths.length > 0) {
        const { data: signedList } = await supabase.storage
            .from(CV_UPLOADS_BUCKET)
            .createSignedUrls(cvPaths, SIGNED_URL_EXPIRES_IN, {
                download: true,
            });
        if (Array.isArray(signedList)) {
            for (const entry of signedList) {
                if (entry.path && entry.signedUrl) {
                    cvSignedUrlMap.set(entry.path, entry.signedUrl);
                }
            }
        }
    }

    const applicantsByJob = new Map<string, MyJobApplicantItem[]>();
    for (const app of rawApplications) {
        const list = applicantsByJob.get(app.job_id) ?? [];
        list.push({
            applicationId: app.id,
            attemptCount: app.attempt_count,
            applicantId: app.applicant_id,
            applicant: profileMap.get(app.applicant_id) ?? null,
            message: app.message ?? null,
            status: app.status,
            createdAt: app.created_at,
            acceptedAt:
                app.status === "accepted"
                    ? hireDateMap.get(app.id) ?? app.accepted_at ?? app.updated_at
                    : null,
            cvDownloadUrl: app.cv_url
                ? cvSignedUrlMap.get(app.cv_url) ?? null
                : null,
            myReview: myReviewMap.get(app.id) ?? null,
        });
        applicantsByJob.set(app.job_id, list);
    }

    const result: MyJobListingItem[] = jobs.map((job) => {
        const applicants = applicantsByJob.get(job.id) ?? [];
        const acceptedCount = applicants.filter(
            (a) => a.status === "accepted"
        ).length;

        return {
            id: job.id,
            title: job.title,
            description: job.description,
            category:
                job.category_id !== null
                    ? categoryMap.get(job.category_id) ?? null
                    : null,
            jobType: job.job_type,
            salaryMin: job.salary_min,
            salaryMax: job.salary_max,
            salaryPeriod: job.salary_period,
            workersNeeded: job.workers_needed,
            acceptedCount,
            province: job.province,
            city: job.city,
            address: job.address,
            isUrgent: job.is_urgent,
            startDate: job.start_date,
            expiresAt: job.expires_at,
            status: job.status,
            createdAt: job.created_at,
            updatedAt: job.updated_at,
            applicants,
        };
    });

    return NextResponse.json({ jobs: result });
}
