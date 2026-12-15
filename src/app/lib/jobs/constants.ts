import type { RecommendationResult } from "./recommendation";

export const JOB_TYPE_OPTIONS = [
    { value: "full_time", label: "Penuh waktu (Full-time)" },
    { value: "part_time", label: "Paruh waktu (Part-time)" },
    { value: "daily", label: "Harian" },
    { value: "freelance", label: "Freelance" },
    { value: "contract", label: "Kontrak" },
] as const;

export const SALARY_PERIOD_OPTIONS = [
    { value: "hour", label: "Per jam" },
    { value: "day", label: "Per hari" },
    { value: "week", label: "Per minggu" },
    { value: "month", label: "Per bulan" },
    { value: "project", label: "Per proyek" },
] as const;

export const RADIUS_OPTIONS = [
    { value: 5, label: "Dalam 5 km" },
    { value: 10, label: "Dalam 10 km" },
    { value: 25, label: "Dalam 25 km" },
    { value: 50, label: "Dalam 50 km" },
    { value: 100, label: "Dalam 100 km" },
] as const;

export const SORT_OPTIONS = [
    { value: "newest", label: "Terbaru" },
    { value: "salary_desc", label: "Gaji tertinggi" },
    { value: "salary_asc", label: "Gaji terendah" },
    { value: "start_date_asc", label: "Mulai paling dekat" },
] as const;

export type JobTab =
    | "terbaru"
    | "terdekat"
    | "urgent"
    | "rekomendasi";

export type JobCategory = {
    id: number;
    name: string;
    slug: string;
};

export type JobEmployerSummary = {
    id: string;
    username: string | null;
    full_name: string | null;
    avatar_url: string | null;
    city: string | null;
};

export type JobListingItem = {
    id: string;
    employer_id: string;
    employer: JobEmployerSummary | null;
    applicant_count: number;
    category_id: number | null;
    category: JobCategory | null;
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
    latitude: number | null;
    longitude: number | null;
    is_urgent: boolean;
    start_date: string | null;
    status: string;
    moderation_status?: string;
    expires_at: string | null;
    created_at: string;
    updated_at: string;
    distance_km: number | null;
    recommendation?: RecommendationResult;
};

const JOB_TYPE_LABELS: Record<string, string> = Object.fromEntries(
    JOB_TYPE_OPTIONS.map((opt) => [opt.value, opt.label])
);

const SALARY_PERIOD_LABELS: Record<string, string> = {
    hour: "jam",
    day: "hari",
    week: "minggu",
    month: "bulan",
    project: "proyek",
    hourly: "jam",
    daily: "hari",
    weekly: "minggu",
    monthly: "bulan",
};

export function getJobTypeLabel(jobType: string): string {
    return JOB_TYPE_LABELS[jobType] ?? jobType;
}

export function getSalaryPeriodLabel(period: string | null): string {
    if (!period) return "";
    return SALARY_PERIOD_LABELS[period] ?? period;
}
