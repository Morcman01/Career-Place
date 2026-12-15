import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { getJobCategories } from "@/app/lib/jobs/categories";
import type { JobCategory } from "@/app/lib/jobs/constants";
import type {
    AcceptedJobExperienceItem,
    PersonalCvInfo,
    PublicProfileSummary,
    WorkExperienceResponse,
} from "@/app/lib/dashboard/types";

const PROFILE_CV_BUCKET = "profile-cvs";
const SIGNED_URL_EXPIRES_IN = 5 * 60; // 5 minutes

type RawApplicationRow = {
    id: string;
    job_id: string;
    status: string;
    created_at: string;
    updated_at: string;
    accepted_at?: string | null;
};

type RawJobRow = {
    id: string;
    employer_id: string;
    category_id: number | null;
    title: string;
    description: string;
    job_type: string;
    salary_min: number | null;
    salary_max: number | null;
    salary_period: string | null;
    province: string;
    city: string;
    address: string | null;
    start_date: string | null;
    status: string;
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

    let migrationWarning: string | undefined;

    // 1. Personal CV metadata (gracefully handle pre-migration schema)
    let cv: PersonalCvInfo = {
        hasCv: false,
        filename: null,
        updatedAt: null,
        downloadUrl: null,
    };

    const profileCvRes = await supabase
        .from("profiles")
        .select("cv_url, cv_filename, cv_updated_at")
        .eq("id", auth.user.id)
        .maybeSingle();

    if (profileCvRes.error) {
        if (
            profileCvRes.error.code === "42703" ||
            profileCvRes.error.code === "PGRST204"
        ) {
            migrationWarning =
                "Sebagian fitur database (kolom CV / tabel ulasan) belum aktif. Jalankan migrasi SQL di Supabase SQL Editor.";
        }
    } else if (profileCvRes.data?.cv_url) {
        const filename = profileCvRes.data.cv_filename || "CV.pdf";
        const { data: signed } = await supabase.storage
            .from(PROFILE_CV_BUCKET)
            .createSignedUrl(profileCvRes.data.cv_url, SIGNED_URL_EXPIRES_IN, {
                download: filename,
            });
        cv = {
            hasCv: true,
            filename,
            updatedAt: profileCvRes.data.cv_updated_at ?? null,
            downloadUrl: signed?.signedUrl ?? null,
        };
    }

    // 2. Accepted job applications (try with accepted_at first, fall back if pre-migration)
    let acceptedApps: RawApplicationRow[] = [];
    const appsWithAcceptedAt = await supabase
        .from("applications")
        .select("id, job_id, status, created_at, updated_at, accepted_at")
        .eq("applicant_id", auth.user.id)
        .eq("status", "accepted")
        .order("updated_at", { ascending: false })
        .limit(100);

    if (appsWithAcceptedAt.error) {
        if (
            appsWithAcceptedAt.error.code === "42703" ||
            appsWithAcceptedAt.error.code === "PGRST204"
        ) {
            const fallbackApps = await supabase
                .from("applications")
                .select("id, job_id, status, created_at, updated_at")
                .eq("applicant_id", auth.user.id)
                .eq("status", "accepted")
                .order("updated_at", { ascending: false })
                .limit(100);

            if (fallbackApps.error) {
                console.warn(
                    "[work-experience] fallback apps failed:",
                    fallbackApps.error.message
                );
                return NextResponse.json(
                    { error: "Gagal memuat riwayat pekerjaan." },
                    { status: 500 }
                );
            }
            acceptedApps = (fallbackApps.data ?? []) as RawApplicationRow[];
        } else {
            console.warn(
                "[work-experience] apps failed:",
                appsWithAcceptedAt.error.message
            );
            return NextResponse.json(
                { error: "Gagal memuat riwayat pekerjaan." },
                { status: 500 }
            );
        }
    } else {
        acceptedApps = (appsWithAcceptedAt.data ?? []) as RawApplicationRow[];
    }

    if (acceptedApps.length === 0) {
        const emptyResponse: WorkExperienceResponse = {
            cv,
            experiences: [],
            ...(migrationWarning ? { migrationWarning } : {}),
        };
        return NextResponse.json(emptyResponse);
    }

    const jobIds = [...new Set(acceptedApps.map((a) => a.job_id))];
    const appIds = acceptedApps.map((a) => a.id);

    const [jobsRes, categoriesRes, hiresRes, myReviewsRes] = await Promise.all([
        supabase
            .from("job_listings")
            .select(
                "id, employer_id, category_id, title, description, job_type, salary_min, salary_max, salary_period, province, city, address, start_date, status"
            )
            .in("id", jobIds),
        getJobCategories(supabase),
        supabase
            .from("job_hires")
            .select("application_id, hired_at")
            .in("application_id", appIds),
        supabase
            .from("user_reviews")
            .select("id, application_id, rating, comment, created_at")
            .eq("reviewer_id", auth.user.id)
            .in("application_id", appIds),
    ]);

    if (jobsRes.error) {
        return NextResponse.json(
            { error: jobsRes.error.message },
            { status: 500 }
        );
    }

    const jobs = (jobsRes.data ?? []) as RawJobRow[];
    const jobMap = new Map<string, RawJobRow>(jobs.map((j) => [j.id, j]));

    const categoryMap = new Map<number, JobCategory>(
        categoriesRes.categories.map((c) => [c.id, c])
    );

    const hireDateMap = new Map<string, string>();
    if (!hiresRes.error && Array.isArray(hiresRes.data)) {
        for (const row of hiresRes.data) {
            hireDateMap.set(row.application_id, row.hired_at);
        }
    }

    const myReviewMap = new Map<
        string,
        { id: string; rating: number; comment: string | null; createdAt: string }
    >();
    if (!myReviewsRes.error && Array.isArray(myReviewsRes.data)) {
        for (const rev of myReviewsRes.data) {
            myReviewMap.set(rev.application_id, {
                id: rev.id,
                rating: rev.rating,
                comment: rev.comment ?? null,
                createdAt: rev.created_at,
            });
        }
    }

    const employerIds = [...new Set(jobs.map((j) => j.employer_id))];
    const employerMap = new Map<string, PublicProfileSummary>();
    if (employerIds.length > 0) {
        const { data: employers } = await supabase
            .from("public_profiles")
            .select("id, username, full_name, avatar_url, city")
            .in("id", employerIds);

        for (const emp of (employers ?? []) as PublicProfileSummary[]) {
            employerMap.set(emp.id, emp);
        }
    }

    const experiences: AcceptedJobExperienceItem[] = [];
    for (const app of acceptedApps) {
        const job = jobMap.get(app.job_id);
        if (!job) continue;

        experiences.push({
            applicationId: app.id,
            jobId: job.id,
            title: job.title,
            description: job.description,
            jobType: job.job_type,
            category:
                job.category_id !== null
                    ? categoryMap.get(job.category_id) ?? null
                    : null,
            salaryMin: job.salary_min,
            salaryMax: job.salary_max,
            salaryPeriod: job.salary_period,
            province: job.province,
            city: job.city,
            address: job.address,
            startDate: job.start_date,
            jobStatus: job.status,
            appliedAt: app.created_at,
            acceptedAt:
                hireDateMap.get(app.id) ?? app.accepted_at ?? app.updated_at,
            employer: employerMap.get(job.employer_id) ?? null,
            myReview: myReviewMap.get(app.id) ?? null,
        });
    }

    const response: WorkExperienceResponse = {
        cv,
        experiences,
        ...(migrationWarning ? { migrationWarning } : {}),
    };
    return NextResponse.json(response);
}
