// src/app/lib/jobs/recommendation.ts

import type { SkillItem } from "@/app/lib/skills/constants";
import { calculateSkillMatch } from "@/app/lib/skills/matching";

export const RECOMMENDATION_WEIGHTS = {
    skills: 0.3,
    category: 0.25,
    location: 0.25,
    jobType: 0.1,
    freshness: 0.06,
    urgency: 0.04,
} as const;

const EARTH_RADIUS_KM = 6371;
const MAX_DISTANCE_KM = 50;
const FRESHNESS_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type RecommendationLocation = {
    city: string | null;
    province: string | null;
    latitude: number | null;
    longitude: number | null;
};

export type RecommendationCandidate =
    RecommendationLocation & {
        title?: string | null;
        description?: string | null;
        category?: {
            name?: string | null;
            slug?: string | null;
        } | null;
        category_id: number | null;
        job_type: string;
        created_at: string;
        is_urgent: boolean;
    };

export type RecommendationHistoryItem = {
    status: string;
    category_id: number | null;
    job_type: string | null;
};

export type RecommendationContext = {
    location: RecommendationLocation;
    skills: SkillItem[];
    categoryPreferences: Map<number, number>;
    jobTypePreferences: Map<string, number>;
    totalCategoryHistory: number;
    totalJobTypeHistory: number;
};

export type RecommendationResult = {
    score: number;
    reasons: string[];
    matchedSkills: string[];
    distanceKm: number | null;
    breakdown: {
        skills: number | null;
        category: number | null;
        location: number | null;
        jobType: number | null;
        freshness: number;
        urgency: number;
    };
};

function normalize(value: string | null): string {
    return (value ?? "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
}

function clamp01(value: number): number {
    return Math.max(0, Math.min(1, value));
}

function toRadians(value: number): number {
    return value * Math.PI / 180;
}

function hasCoordinates(
    location: RecommendationLocation
): location is RecommendationLocation & {
    latitude: number;
    longitude: number;
} {
    return (
        typeof location.latitude === "number" &&
        Number.isFinite(location.latitude) &&
        location.latitude >= -90 &&
        location.latitude <= 90 &&
        typeof location.longitude === "number" &&
        Number.isFinite(location.longitude) &&
        location.longitude >= -180 &&
        location.longitude <= 180
    );
}

// =====================================================
// 1. HAVERSINE DISTANCE
// =====================================================

export function haversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
): number {
    const deltaLat = toRadians(lat2 - lat1);
    const deltaLon = toRadians(lon2 - lon1);

    const a =
        Math.sin(deltaLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(deltaLon / 2) ** 2;

    const c =
        2 * Math.asin(Math.sqrt(clamp01(a)));

    return EARTH_RADIUS_KM * c;
}

// =====================================================
// 2. BUILD USER PREFERENCES
// =====================================================

export function buildRecommendationContext(
    location: RecommendationLocation,
    history: RecommendationHistoryItem[],
    skills: SkillItem[] = []
): RecommendationContext {
    const categoryPreferences =
        new Map<number, number>();

    const jobTypePreferences =
        new Map<string, number>();

    let totalCategoryHistory = 0;
    let totalJobTypeHistory = 0;

    const validStatuses = new Set([
        "pending",
        "accepted",
        "rejected",
    ]);

    for (const item of history) {
        if (!validStatuses.has(item.status)) {
            continue;
        }

        if (item.category_id !== null) {
            const count =
                categoryPreferences.get(
                    item.category_id
                ) ?? 0;

            categoryPreferences.set(
                item.category_id,
                count + 1
            );

            totalCategoryHistory++;
        }

        const jobType = normalize(item.job_type);

        if (jobType) {
            const count =
                jobTypePreferences.get(jobType) ?? 0;

            jobTypePreferences.set(
                jobType,
                count + 1
            );

            totalJobTypeHistory++;
        }
    }

    return {
        location,
        skills,
        categoryPreferences,
        jobTypePreferences,
        totalCategoryHistory,
        totalJobTypeHistory,
    };
}

// =====================================================
// 3. LOCATION SIMILARITY
// =====================================================

function calculateLocationSimilarity(
    user: RecommendationLocation,
    job: RecommendationLocation
): {
    similarity: number | null;
    distanceKm: number | null;
    reason: string | null;
} {
    if (
        hasCoordinates(user) &&
        hasCoordinates(job)
    ) {
        const distanceKm = haversineDistance(
            user.latitude,
            user.longitude,
            job.latitude,
            job.longitude
        );

        return {
            similarity: clamp01(
                1 - distanceKm / MAX_DISTANCE_KM
            ),
            distanceKm,
            reason:
                distanceKm <= 25
                    ? "Dekat dengan lokasimu"
                    : null,
        };
    }

    const userCity = normalize(user.city);
    const userProvince = normalize(user.province);

    const jobCity = normalize(job.city);
    const jobProvince = normalize(job.province);

    if (!userCity && !userProvince) {
        return {
            similarity: null,
            distanceKm: null,
            reason: null,
        };
    }

    const sameProvince =
        Boolean(userProvince) &&
        userProvince === jobProvince;

    const sameCity =
        Boolean(userCity) &&
        userCity === jobCity;

    if (sameCity && sameProvince) {
        return {
            similarity: 0.8,
            distanceKm: null,
            reason: "Sesuai domisilimu",
        };
    }

    if (sameProvince) {
        return {
            similarity: 0.35,
            distanceKm: null,
            reason: "Dalam provinsi yang sama",
        };
    }

    return {
        similarity: 0,
        distanceKm: null,
        reason: null,
    };
}

// =====================================================
// 4. WEIGHTED RECOMMENDATION SCORE
// =====================================================

export function calculateRecommendation(
    job: RecommendationCandidate,
    context: RecommendationContext,
    nowMs: number = Date.now()
): RecommendationResult {
    const reasons: string[] = [];

    let weightedScore = 0;
    let availableWeight = 0;

    // -----------------------------
    // Skill Similarity
    // -----------------------------

    const skillMatch = calculateSkillMatch(
        context.skills,
        job
    );

    const skillsScore =
        skillMatch !== null ? skillMatch.similarity : null;

    if (skillsScore !== null) {
        weightedScore +=
            skillsScore * RECOMMENDATION_WEIGHTS.skills;

        availableWeight +=
            RECOMMENDATION_WEIGHTS.skills;

        if (skillMatch?.reason) {
            reasons.push(skillMatch.reason);
        }
    }

    // -----------------------------
    // Category Similarity
    // -----------------------------

    const category =
        context.totalCategoryHistory > 0
            ? (
                context.categoryPreferences.get(
                    job.category_id ?? -1
                ) ?? 0
            ) / context.totalCategoryHistory
            : null;

    if (category !== null) {
        weightedScore +=
            category * RECOMMENDATION_WEIGHTS.category;

        availableWeight +=
            RECOMMENDATION_WEIGHTS.category;

        if (category > 0) {
            reasons.push(
                "Sesuai kategori riwayat lamaranmu"
            );
        }
    }

    // -----------------------------
    // Location Similarity
    // -----------------------------

    const locationResult =
        calculateLocationSimilarity(
            context.location,
            job
        );

    // Keep the location denominator consistent
    // when the user has location information.
    const userHasLocation =
        hasCoordinates(context.location) ||
        Boolean(normalize(context.location.city)) ||
        Boolean(normalize(context.location.province));

    const location = userHasLocation
        ? locationResult.similarity ?? 0
        : null;

    if (location !== null) {
        weightedScore +=
            location * RECOMMENDATION_WEIGHTS.location;

        availableWeight +=
            RECOMMENDATION_WEIGHTS.location;

        if (locationResult.reason) {
            reasons.push(locationResult.reason);
        }
    }

    // -----------------------------
    // Job Type Similarity
    // -----------------------------

    const jobType =
        context.totalJobTypeHistory > 0
            ? (
                context.jobTypePreferences.get(
                    normalize(job.job_type)
                ) ?? 0
            ) / context.totalJobTypeHistory
            : null;

    if (jobType !== null) {
        weightedScore +=
            jobType * RECOMMENDATION_WEIGHTS.jobType;

        availableWeight +=
            RECOMMENDATION_WEIGHTS.jobType;

        if (jobType > 0) {
            reasons.push(
                "Sesuai tipe pekerjaan yang kamu lamar"
            );
        }
    }

    // -----------------------------
    // Freshness
    // -----------------------------

    const createdAt = Date.parse(job.created_at);

    const ageDays = Number.isFinite(createdAt)
        ? Math.max(0, nowMs - createdAt) / DAY_MS
        : FRESHNESS_DAYS;

    const freshness = clamp01(
        1 - ageDays / FRESHNESS_DAYS
    );

    weightedScore +=
        freshness * RECOMMENDATION_WEIGHTS.freshness;

    availableWeight +=
        RECOMMENDATION_WEIGHTS.freshness;

    if (ageDays <= 3) {
        reasons.push("Lowongan baru");
    }

    // -----------------------------
    // Urgency
    // -----------------------------

    const urgency = job.is_urgent ? 1 : 0;

    weightedScore +=
        urgency * RECOMMENDATION_WEIGHTS.urgency;

    availableWeight +=
        RECOMMENDATION_WEIGHTS.urgency;

    if (job.is_urgent) {
        reasons.push("Membutuhkan pekerja segera");
    }

    // -----------------------------
    // Normalize Final Score
    // -----------------------------

    const normalizedScore =
        availableWeight > 0
            ? weightedScore / availableWeight
            : 0;

    const score =
        Math.round(
            clamp01(normalizedScore) * 1000
        ) / 10;

    return {
        score,
        reasons,
        matchedSkills: skillMatch?.matchedSkills ?? [],
        distanceKm: locationResult.distanceKm,
        breakdown: {
            skills: skillsScore,
            category,
            location,
            jobType,
            freshness,
            urgency,
        },
    };
}