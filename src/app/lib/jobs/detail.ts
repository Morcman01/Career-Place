import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthenticatedUser } from "@/app/lib/supabase/auth";
import {
    getUserProfileLocation,
    resolveAvatarUrl,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import { getCurrentUserModerationState } from "@/app/lib/auth/require-admin";
import { getJobCategories } from "@/app/lib/jobs/categories";
import { calculateDistanceKm } from "@/app/lib/jobs/geo";
import {
    JOB_SELECT_COLUMNS,
    fetchJobApplicationCounts,
} from "@/app/lib/jobs/feed";
import { isValidUuid } from "@/app/lib/validation/common";
import type {
    JobCategory,
    JobEmployerSummary,
    JobListingItem,
} from "@/app/lib/jobs/constants";

type RawJobRow = Omit<
    JobListingItem,
    "category" | "distance_km" | "employer" | "applicant_count"
>;

export type MyJobApplicationSummary = {
    id: string;
    status: string;
    createdAt: string;
    attemptCount: number;
};

export type JobDetailData = {
    job: JobListingItem;
    isOwner: boolean;
    isStaff: boolean;
    moderationStatus: string;
    canAcceptApplications: boolean;
    myApplication: MyJobApplicationSummary | null;
    currentUser: {
        username: string;
        avatarUrl: string | null;
    };
};

export type JobDetailResult =
    | { ok: true; data: JobDetailData }
    | { ok: false; notFound: boolean; error: string };

export async function getJobListingDetail(
    supabase: SupabaseClient,
    user: AuthenticatedUser,
    jobId: string
): Promise<JobDetailResult> {
    if (!isValidUuid(jobId)) {
        return {
            ok: false,
            notFound: true,
            error: "Lowongan kerja tidak ditemukan.",
        };
    }

    const [jobRes, categoriesRes, viewerProfile, viewerModState, countMap, myAppRes] =
        await Promise.all([
            supabase
                .from("job_listings")
                .select(JOB_SELECT_COLUMNS)
                .eq("id", jobId)
                .maybeSingle(),
            getJobCategories(supabase),
            getUserProfileLocation(supabase, user.id),
            getCurrentUserModerationState(supabase, user.id),
            fetchJobApplicationCounts(supabase, [jobId]),
            supabase
                .from("applications")
                .select("id, status, created_at, attempt_count")
                .eq("job_id", jobId)
                .eq("applicant_id", user.id)
                .maybeSingle(),
        ]);

    if (viewerModState.moderationStatus === "removed") {
        return {
            ok: false,
            notFound: false,
            error: "Akunmu sedang diblokir dan tidak dapat melihat lowongan kerja.",
        };
    }

    const isStaff =
        viewerModState.role === "admin" || viewerModState.role === "moderator";

    if (jobRes.error) {
        console.warn("[jobs/detail] query failed:", jobRes.error.message);
        return {
            ok: false,
            notFound: false,
            error: "Gagal memuat detail lowongan kerja.",
        };
    }

        if (myAppRes.error) {
        console.warn(
            "[jobs/detail] application lookup failed:",
            myAppRes.error.message
        );

        return {
            ok: false,
            notFound: false,
            error: "Gagal memeriksa riwayat lamaran. Silakan muat ulang halaman.",
        };
    }

    const rawJob = jobRes.data as RawJobRow | null;
    if (!rawJob) {
        return {
            ok: false,
            notFound: true,
            error: "Lowongan kerja tidak ditemukan atau sudah tidak tersedia.",
        };
    }

    // Check moderation_status gracefully (handles pre-migration schemas cleanly)
    let moderationStatus = "active";
    const modRes = await supabase
        .from("job_listings")
        .select("moderation_status")
        .eq("id", jobId)
        .maybeSingle();
    if (!modRes.error && typeof modRes.data?.moderation_status === "string") {
        moderationStatus = modRes.data.moderation_status;
    }

    const isOwner = rawJob.employer_id === user.id;
    const isHiddenFromViewer =
        moderationStatus !== "active" &&
        !isStaff &&
        !(isOwner && moderationStatus !== "removed");

    if (isHiddenFromViewer) {
        return {
            ok: false,
            notFound: true,
            error: "Lowongan kerja tidak ditemukan atau sudah tidak tersedia.",
        };
    }

    const { data: employerData } = await supabase
        .from("public_profiles")
        .select("id, username, full_name, avatar_url, city")
        .eq("id", rawJob.employer_id)
        .maybeSingle();

    const categoryMap = new Map<number, JobCategory>(
        categoriesRes.categories.map((c) => [c.id, c])
    );

    const hasUserCoords =
        typeof viewerProfile?.latitude === "number" &&
        typeof viewerProfile?.longitude === "number";
    const hasJobCoords =
        typeof rawJob.latitude === "number" &&
        typeof rawJob.longitude === "number";

    const distance_km =
        hasUserCoords && hasJobCoords
            ? calculateDistanceKm(
                  viewerProfile!.latitude as number,
                  viewerProfile!.longitude as number,
                  rawJob.latitude as number,
                  rawJob.longitude as number
              )
            : null;

    const job: JobListingItem = {
        ...rawJob,
        employer: (employerData as JobEmployerSummary | null) ?? null,
        applicant_count: countMap.get(rawJob.id) ?? 0,
        category:
            rawJob.category_id !== null
                ? categoryMap.get(rawJob.category_id) ?? null
                : null,
        distance_km,
    };

    const myApplication: MyJobApplicationSummary | null =
        myAppRes.data
            ? {
                id: myAppRes.data.id,
                status: myAppRes.data.status,
                createdAt: myAppRes.data.created_at,
                attemptCount: myAppRes.data.attempt_count,
            }
            : null;

    const canAcceptApplications =
        rawJob.status === "open" &&
        moderationStatus === "active" &&
        (
            rawJob.expires_at === null ||
            Date.parse(rawJob.expires_at) > Date.now()
        );

    return {
        ok: true,
        data: {
            job: { ...job, moderation_status: moderationStatus },
            isOwner,
            isStaff,
            moderationStatus,
            canAcceptApplications,
            myApplication,
            currentUser: {
                username: resolveUsername(
                    user,
                    viewerProfile?.username,
                    viewerProfile?.full_name
                ),
                avatarUrl: resolveAvatarUrl(user, viewerProfile?.avatar_url),
            },
        },
    };
}
