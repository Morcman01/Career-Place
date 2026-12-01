import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { isUserBanned } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";
import { hashClientIp } from "@/app/lib/moderation/risk-screening";
import type {
    EligibleReviewInteraction,
    PublicProfileSummary,
    ReviewRole,
    UserReviewItem,
    UserReviewsSummary,
} from "@/app/lib/dashboard/types";

const TIME_RANGE_DAYS: Record<string, number> = {
    "7d": 7,
    "30d": 30,
    "1y": 365,
};

const MAX_REVIEWS_LIMIT = 100;
const MAX_INTERACTIONS_LIMIT = 100;

type RawReviewRow = {
    id: string;
    job_id: string;
    application_id: string;
    reviewer_id: string;
    reviewee_id: string;
    reviewee_role: ReviewRole;
    rating: number;
    comment: string | null;
    created_at: string;
};

type RawApplicationRow = {
    id: string;
    job_id: string;
    applicant_id: string;
    status: string;
    updated_at: string;
    accepted_at?: string | null;
};

type RawJobRow = {
    id: string;
    employer_id: string;
    title: string;
    status: string;
};

function isMissingTableError(
    error: { code?: string; message?: string } | null
): boolean {
    if (!error) return false;
    return (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        Boolean(error.message?.includes("user_reviews"))
    );
}

function emptySummary(): UserReviewsSummary {
    return {
        averageRating: 0,
        totalReviews: 0,
        asWorkerCount: 0,
        asEmployerCount: 0,
        starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    };
}

export async function GET(request: Request) {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    if (await isUserBanned(supabase, auth.user.id)) {
        return NextResponse.json(
            { error: "Akunmu sedang diblokir." },
            { status: 403 }
        );
    }

    const { searchParams } = new URL(request.url);
    const timeRange = searchParams.get("timeRange")?.trim() || "all";
    const sort = searchParams.get("sort")?.trim() || "newest";
    const starsParam = searchParams.get("stars")?.trim() || "";
    const roleParam = searchParams.get("role")?.trim() || "all";
    const includeMeta = searchParams.get("includeMeta") !== "0";

    let starsFilter: number | null = null;
    if (starsParam && starsParam !== "all") {
        const parsed = Number(starsParam);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
            return NextResponse.json(
                { error: "Filter jumlah bintang harus antara 1 sampai 5." },
                { status: 400 }
            );
        }
        starsFilter = parsed;
    }

    if (
        roleParam !== "all" &&
        roleParam !== "worker" &&
        roleParam !== "employer"
    ) {
        return NextResponse.json(
            { error: "Filter status review tidak valid." },
            { status: 400 }
        );
    }

    if (
        timeRange !== "all" &&
        !Object.prototype.hasOwnProperty.call(TIME_RANGE_DAYS, timeRange)
    ) {
        return NextResponse.json(
            { error: "Filter waktu tidak valid." },
            { status: 400 }
        );
    }

    if (sort !== "newest" && sort !== "oldest") {
        return NextResponse.json(
            { error: "Urutan waktu tidak valid." },
            { status: 400 }
        );
    }

    // Build SQL-filtered query for received reviews
    let filteredQuery = supabase
        .from("user_reviews")
        .select(
            "id, job_id, application_id, reviewer_id, reviewee_id, reviewee_role, rating, comment, created_at"
        )
        .eq("reviewee_id", auth.user.id)
        .order("created_at", { ascending: sort === "oldest" })
        .limit(MAX_REVIEWS_LIMIT);

    if (starsFilter !== null) {
        filteredQuery = filteredQuery.eq("rating", starsFilter);
    }
    if (roleParam !== "all") {
        filteredQuery = filteredQuery.eq("reviewee_role", roleParam);
    }
    if (timeRange !== "all") {
        const cutoffIso = new Date(
            Date.now() - TIME_RANGE_DAYS[timeRange] * 24 * 60 * 60 * 1000
        ).toISOString();
        filteredQuery = filteredQuery.gte("created_at", cutoffIso);
    }

    // Fast path: when only filters changed, skip summary & eligible interactions queries
    if (!includeMeta) {
        const filteredRes = await filteredQuery;
        if (filteredRes.error) {
            if (isMissingTableError(filteredRes.error)) {
                return NextResponse.json({
                    reviews: [],
                    migrationWarning:
                        "Tabel ulasan (user_reviews) belum dibuat di database.",
                });
            }
            console.warn("[reviews] filtered GET failed:", filteredRes.error.message);
            return NextResponse.json(
                { error: "Gagal memuat daftar ulasan." },
                { status: 500 }
            );
        }

        const rawFiltered = (filteredRes.data ?? []) as RawReviewRow[];
        const jobIds = [...new Set(rawFiltered.map((r) => r.job_id))];
        const reviewerIds = [...new Set(rawFiltered.map((r) => r.reviewer_id))];

        const [jobsRes, profilesRes] = await Promise.all([
            jobIds.length > 0
                ? supabase
                      .from("job_listings")
                      .select("id, title")
                      .in("id", jobIds)
                : Promise.resolve({ data: [], error: null }),
            reviewerIds.length > 0
                ? supabase
                      .from("public_profiles")
                      .select("id, username, full_name, avatar_url, city")
                      .in("id", reviewerIds)
                : Promise.resolve({ data: [], error: null }),
        ]);

        const titleMap = new Map<string, string>(
            ((jobsRes.data ?? []) as { id: string; title: string }[]).map((j) => [
                j.id,
                j.title,
            ])
        );
        const profileMap = new Map<string, PublicProfileSummary>(
            ((profilesRes.data ?? []) as PublicProfileSummary[]).map((p) => [
                p.id,
                p,
            ])
        );

        const reviews: UserReviewItem[] = rawFiltered.map((r) => ({
            id: r.id,
            jobId: r.job_id,
            jobTitle: titleMap.get(r.job_id) ?? "Lowongan Kerja",
            applicationId: r.application_id,
            reviewerId: r.reviewer_id,
            reviewer: profileMap.get(r.reviewer_id) ?? null,
            revieweeId: r.reviewee_id,
            revieweeRole: r.reviewee_role,
            rating: r.rating,
            comment: r.comment ?? null,
            createdAt: r.created_at,
        }));

        return NextResponse.json({ reviews });
    }

    // Full initial load: filtered reviews + summary + given reviews + eligible interactions in parallel
    const [filteredRes, summaryRowsRes, givenRes, myJobsRes, myAcceptedAppsRes] =
        await Promise.all([
            filteredQuery,
            supabase
                .from("user_reviews")
                .select("rating, reviewee_role")
                .eq("reviewee_id", auth.user.id)
                .limit(1000),
            supabase
                .from("user_reviews")
                .select("id, application_id, rating, comment, created_at")
                .eq("reviewer_id", auth.user.id)
                .limit(MAX_INTERACTIONS_LIMIT * 2),
            supabase
                .from("job_listings")
                .select("id, employer_id, title, status")
                .eq("employer_id", auth.user.id)
                .limit(MAX_INTERACTIONS_LIMIT),
            supabase
                .from("applications")
                .select("id, job_id, applicant_id, status, updated_at")
                .eq("applicant_id", auth.user.id)
                .eq("status", "accepted")
                .order("updated_at", { ascending: false })
                .limit(MAX_INTERACTIONS_LIMIT),
        ]);

    let migrationWarning: string | undefined;
    let rawFiltered: RawReviewRow[] = [];

    if (filteredRes.error) {
        if (isMissingTableError(filteredRes.error)) {
            migrationWarning =
                "Tabel ulasan (user_reviews) belum dibuat di database. Jalankan migrasi SQL di Supabase SQL Editor untuk mengaktifkan fitur Rating dan Ulasan.";
        } else {
            console.warn("[reviews] GET failed:", filteredRes.error.message);
            return NextResponse.json(
                { error: "Gagal memuat rating dan ulasan." },
                { status: 500 }
            );
        }
    } else {
        rawFiltered = (filteredRes.data ?? []) as RawReviewRow[];
    }

    const summary = emptySummary();
    if (!summaryRowsRes.error && Array.isArray(summaryRowsRes.data)) {
        let ratingSum = 0;
        for (const r of summaryRowsRes.data as {
            rating: number;
            reviewee_role: ReviewRole;
        }[]) {
            summary.totalReviews += 1;
            ratingSum += r.rating;
            if (r.reviewee_role === "worker") summary.asWorkerCount += 1;
            if (r.reviewee_role === "employer") summary.asEmployerCount += 1;
            const star = r.rating as 1 | 2 | 3 | 4 | 5;
            if (star >= 1 && star <= 5) {
                summary.starCounts[star] += 1;
            }
        }
        if (summary.totalReviews > 0) {
            summary.averageRating = Number(
                (ratingSum / summary.totalReviews).toFixed(1)
            );
        }
    }

    const givenByAppId = new Map<
        string,
        { id: string; rating: number; comment: string | null; createdAt: string }
    >();
    if (!givenRes.error && Array.isArray(givenRes.data)) {
        for (const rev of givenRes.data) {
            givenByAppId.set(rev.application_id, {
                id: rev.id,
                rating: rev.rating,
                comment: rev.comment ?? null,
                createdAt: rev.created_at,
            });
        }
    }

    const myJobs = (myJobsRes.data ?? []) as RawJobRow[];
    const myJobIds = myJobs.map((j) => j.id);
    const myAcceptedApps = (myAcceptedAppsRes.data ?? []) as RawApplicationRow[];

    let hiredApplicants: RawApplicationRow[] = [];
    if (myJobIds.length > 0) {
        const hiredRes = await supabase
            .from("applications")
            .select("id, job_id, applicant_id, status, updated_at")
            .in("job_id", myJobIds)
            .eq("status", "accepted")
            .order("updated_at", { ascending: false })
            .limit(MAX_INTERACTIONS_LIMIT);
        if (!hiredRes.error && Array.isArray(hiredRes.data)) {
            hiredApplicants = hiredRes.data as RawApplicationRow[];
        }
    }

    const allNeededJobIds = new Set<string>();
    for (const r of rawFiltered) allNeededJobIds.add(r.job_id);
    for (const a of myAcceptedApps) allNeededJobIds.add(a.job_id);
    for (const j of myJobs) allNeededJobIds.add(j.id);

    const jobMap = new Map<string, RawJobRow>(myJobs.map((j) => [j.id, j]));
    const missingJobIds = [...allNeededJobIds].filter((id) => !jobMap.has(id));
    if (missingJobIds.length > 0) {
        const { data: extraJobs } = await supabase
            .from("job_listings")
            .select("id, employer_id, title, status")
            .in("id", missingJobIds);
        for (const j of (extraJobs ?? []) as RawJobRow[]) {
            jobMap.set(j.id, j);
        }
    }

    const userIds = new Set<string>();
    for (const r of rawFiltered) userIds.add(r.reviewer_id);
    for (const a of hiredApplicants) userIds.add(a.applicant_id);
    for (const a of myAcceptedApps) {
        const job = jobMap.get(a.job_id);
        if (job) userIds.add(job.employer_id);
    }

    const profileMap = new Map<string, PublicProfileSummary>();
    if (userIds.size > 0) {
        const { data: profiles } = await supabase
            .from("public_profiles")
            .select("id, username, full_name, avatar_url, city")
            .in("id", [...userIds]);
        for (const p of (profiles ?? []) as PublicProfileSummary[]) {
            profileMap.set(p.id, p);
        }
    }

    const reviews: UserReviewItem[] = rawFiltered.map((r) => ({
        id: r.id,
        jobId: r.job_id,
        jobTitle: jobMap.get(r.job_id)?.title ?? "Lowongan Kerja",
        applicationId: r.application_id,
        reviewerId: r.reviewer_id,
        reviewer: profileMap.get(r.reviewer_id) ?? null,
        revieweeId: r.reviewee_id,
        revieweeRole: r.reviewee_role,
        rating: r.rating,
        comment: r.comment ?? null,
        createdAt: r.created_at,
    }));

    const eligibleInteractions: EligibleReviewInteraction[] = [];
    const seenAppIds = new Set<string>();

    for (const app of hiredApplicants) {
        if (seenAppIds.has(app.id)) continue;
        seenAppIds.add(app.id);
        const job = jobMap.get(app.job_id);
        if (!job || app.applicant_id === auth.user.id) continue;

        eligibleInteractions.push({
            applicationId: app.id,
            jobId: job.id,
            jobTitle: job.title,
            jobStatus: job.status,
            acceptedAt: app.accepted_at ?? app.updated_at,
            targetUserId: app.applicant_id,
            targetUser: profileMap.get(app.applicant_id) ?? null,
            revieweeRole: "worker",
            existingReview: givenByAppId.get(app.id) ?? null,
        });
    }

    for (const app of myAcceptedApps) {
        if (seenAppIds.has(app.id)) continue;
        seenAppIds.add(app.id);
        const job = jobMap.get(app.job_id);
        if (!job || job.employer_id === auth.user.id) continue;

        eligibleInteractions.push({
            applicationId: app.id,
            jobId: job.id,
            jobTitle: job.title,
            jobStatus: job.status,
            acceptedAt: app.accepted_at ?? app.updated_at,
            targetUserId: job.employer_id,
            targetUser: profileMap.get(job.employer_id) ?? null,
            revieweeRole: "employer",
            existingReview: givenByAppId.get(app.id) ?? null,
        });
    }

    return NextResponse.json({
        reviews,
        summary,
        eligibleInteractions,
        ...(migrationWarning ? { migrationWarning } : {}),
    });
}

export async function POST(request: Request) {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    if (await isUserBanned(supabase, auth.user.id)) {
        return NextResponse.json(
            { error: "Akunmu sedang diblokir dan tidak dapat memberi ulasan." },
            { status: 403 }
        );
    }

    const body = await request.json().catch(() => null);
    const applicationId =
        typeof body?.applicationId === "string" ? body.applicationId.trim() : "";
    const rating = Number(body?.rating);
    const rawComment =
        typeof body?.comment === "string" ? body.comment.trim() : "";

    if (!isValidUuid(applicationId)) {
        return NextResponse.json(
            { error: "ID interaksi pekerjaan tidak valid." },
            { status: 400 }
        );
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return NextResponse.json(
            { error: "Jumlah bintang harus berupa angka 1 sampai 5." },
            { status: 400 }
        );
    }

    if (rawComment.length > 1000) {
        return NextResponse.json(
            { error: "Ulasan maksimal 1000 karakter." },
            { status: 400 }
        );
    }

    const { data: app, error: appError } = await supabase
        .from("applications")
        .select("id, job_id, applicant_id, status")
        .eq("id", applicationId)
        .maybeSingle();

    if (appError) {
        console.warn("[reviews] POST app lookup failed:", appError.message);
        return NextResponse.json(
            { error: "Gagal memverifikasi interaksi pekerjaan." },
            { status: 500 }
        );
    }
    if (!app) {
        return NextResponse.json(
            { error: "Data lamaran pekerjaan tidak ditemukan." },
            { status: 404 }
        );
    }
    if (app.status !== "accepted") {
        return NextResponse.json(
            {
                error: "Rating hanya bisa diberikan setelah pelamar diterima pada lowongan tersebut.",
            },
            { status: 403 }
        );
    }

    const { data: job, error: jobError } = await supabase
        .from("job_listings")
        .select("id, employer_id")
        .eq("id", app.job_id)
        .maybeSingle();

    if (jobError || !job) {
        return NextResponse.json(
            { error: "Lowongan terkait tidak ditemukan." },
            { status: 404 }
        );
    }

    let revieweeId: string;
    let revieweeRole: ReviewRole;

    if (job.employer_id === auth.user.id) {
        revieweeId = app.applicant_id;
        revieweeRole = "worker";
    } else if (app.applicant_id === auth.user.id) {
        revieweeId = job.employer_id;
        revieweeRole = "employer";
    } else {
        return NextResponse.json(
            {
                error: "Kamu tidak memiliki interaksi pekerjaan yang sah untuk memberikan ulasan ini.",
            },
            { status: 403 }
        );
    }

    if (revieweeId === auth.user.id) {
        return NextResponse.json(
            { error: "Kamu tidak dapat menilai dirimu sendiri." },
            { status: 400 }
        );
    }

    const ipHash = hashClientIp(request);

    let insertRes = await supabase
        .from("user_reviews")
        .insert({
            job_id: job.id,
            application_id: app.id,
            reviewer_id: auth.user.id,
            reviewee_id: revieweeId,
            reviewee_role: revieweeRole,
            rating,
            comment: rawComment || null,
            ip_hash: ipHash,
            moderation_status: "active",
        })
        .select("id, rating, comment, reviewee_role, created_at")
        .single();

    if (
        insertRes.error &&
        (insertRes.error.code === "42703" || insertRes.error.code === "PGRST204")
    ) {
        insertRes = await supabase
            .from("user_reviews")
            .insert({
                job_id: job.id,
                application_id: app.id,
                reviewer_id: auth.user.id,
                reviewee_id: revieweeId,
                reviewee_role: revieweeRole,
                rating,
                comment: rawComment || null,
            })
            .select("id, rating, comment, reviewee_role, created_at")
            .single();
    }

    const { data: inserted, error: insertError } = insertRes;

    if (insertError) {
        if (isMissingTableError(insertError)) {
            return NextResponse.json(
                {
                    error: "Tabel ulasan (user_reviews) belum dibuat di database.",
                },
                { status: 503 }
            );
        }
        if (insertError.code === "23505") {
            return NextResponse.json(
                { error: "Kamu sudah memberikan ulasan untuk pekerjaan ini." },
                { status: 409 }
            );
        }
        console.warn("[reviews] POST insert failed:", insertError.message);
        return NextResponse.json(
            { error: "Gagal mengirim ulasan. Silakan coba lagi." },
            { status: 400 }
        );
    }

    // Automated review-bombing / velocity check (>5 reviews in 10m or >=2 sharing an IP hash)
    const { data: velocityRows, error: velErr } = await supabase.rpc(
        "check_review_velocity",
        {
            p_reviewee_id: revieweeId,
            p_ip_hash: ipHash,
        }
    );

    if (!velErr && Array.isArray(velocityRows) && velocityRows.length > 0) {
        const vel = velocityRows[0] as {
            recent_target_count: number | string;
            recent_ip_count: number | string;
        };
        const targetCount = Number(vel.recent_target_count) || 0;
        const ipCount = Number(vel.recent_ip_count) || 0;

        if (targetCount > 5 || (Boolean(ipHash) && ipCount >= 2)) {
            const { error: riskErr } = await supabase.rpc("log_risk_event", {
                p_event_type: "review_bomb",
                p_severity: targetCount > 5 ? "high" : "medium",
                p_target_type: "profile",
                p_target_id: revieweeId,
                p_metadata: {
                    review_id: inserted.id,
                    job_id: job.id,
                    reviewer_id: auth.user.id,
                    recent_target_count_10m: targetCount,
                    recent_ip_count_10m: ipCount,
                },
                p_ip_hash: ipHash,
            });
            if (riskErr) {
                console.warn(
                    "[reviews] log_risk_event failed:",
                    riskErr.message
                );
            }
        }
    }

    return NextResponse.json(
        {
            ok: true,
            review: {
                id: inserted.id,
                rating: inserted.rating,
                comment: inserted.comment ?? null,
                revieweeRole: inserted.reviewee_role,
                createdAt: inserted.created_at,
            },
        },
        { status: 201 }
    );
}
