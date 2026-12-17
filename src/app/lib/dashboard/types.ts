import type { JobCategory } from "@/app/lib/jobs/constants";

export type PublicProfileSummary = {
    id: string;
    username: string | null;
    full_name: string | null;
    avatar_url: string | null;
    city: string | null;
    bio?: string | null;
};

export type PersonalCvInfo = {
    hasCv: boolean;
    filename: string | null;
    updatedAt: string | null;
    downloadUrl: string | null;
};

export type AcceptedJobExperienceItem = {
    applicationId: string;
    jobId: string;
    title: string;
    description: string;
    jobType: string;
    category: JobCategory | null;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryPeriod: string | null;
    province: string;
    city: string;
    address: string | null;
    startDate: string | null;
    jobStatus: string;
    appliedAt: string;
    acceptedAt: string | null;
    employer: PublicProfileSummary | null;
    myReview: {
        id: string;
        rating: number;
        comment: string | null;
        createdAt: string;
    } | null;
};

export type WorkExperienceResponse = {
    cv: PersonalCvInfo;
    experiences: AcceptedJobExperienceItem[];
    migrationWarning?: string;
};

export type MyJobApplicantItem = {
    attemptCount: number;
    applicationId: string;
    applicantId: string;
    applicant: PublicProfileSummary | null;
    message: string | null;
    status: string;
    createdAt: string;
    acceptedAt: string | null;
    cvDownloadUrl: string | null;
    myReview: {
        id: string;
        rating: number;
        comment: string | null;
        createdAt: string;
    } | null;
};

export type MyJobListingItem = {
    id: string;
    title: string;
    description: string;
    category: JobCategory | null;
    jobType: string;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryPeriod: string | null;
    workersNeeded: number;
    acceptedCount: number;
    province: string;
    city: string;
    address: string | null;
    isUrgent: boolean;
    startDate: string | null;
    expiresAt: string | null;
    status: string;
    createdAt: string;
    updatedAt: string;
    applicants: MyJobApplicantItem[];
};

export type ReviewRole = "worker" | "employer";

export type UserReviewItem = {
    id: string;
    jobId: string;
    jobTitle: string;
    applicationId: string;
    reviewerId: string;
    reviewer: PublicProfileSummary | null;
    revieweeId: string;
    revieweeRole: ReviewRole;
    rating: number;
    comment: string | null;
    createdAt: string;
};

export type EligibleReviewInteraction = {
    applicationId: string;
    jobId: string;
    jobTitle: string;
    jobStatus: string;
    acceptedAt: string | null;
    targetUserId: string;
    targetUser: PublicProfileSummary | null;
    revieweeRole: ReviewRole;
    existingReview: {
        id: string;
        rating: number;
        comment: string | null;
        createdAt: string;
    } | null;
};

export type UserReviewsSummary = {
    averageRating: number;
    totalReviews: number;
    asWorkerCount: number;
    asEmployerCount: number;
    starCounts: Record<1 | 2 | 3 | 4 | 5, number>;
};

export type UserReviewsResponse = {
    reviews: UserReviewItem[];
    summary: UserReviewsSummary;
    eligibleInteractions: EligibleReviewInteraction[];
    migrationWarning?: string;
};

export function getPublicProfileDisplayName(
    profile: PublicProfileSummary | null | undefined
): string {
    if (!profile) return "Pengguna";
    if (profile.full_name?.trim()) return profile.full_name.trim();
    if (profile.username?.trim()) return profile.username.trim();
    return "Pengguna";
}
