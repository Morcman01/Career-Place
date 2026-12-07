import Link from "next/link";
import UserAvatar from "@/app/components/UserAvatar";
import ReportButton from "@/app/components/ReportButton";
import {
    getJobTypeLabel,
    type JobListingItem,
} from "@/app/lib/jobs/constants";
import {
    formatRelativeDate,
    formatSalaryRange,
    formatShortDate,
} from "@/app/lib/format";
import { getPublicProfileDisplayName } from "@/app/lib/dashboard/types";

export default function JobCard({
    job,
    currentUserId,
}: {
    job: JobListingItem;
    currentUserId?: string;
}) {
    const employerName = getPublicProfileDisplayName(job.employer);
    const isOwner = Boolean(currentUserId && currentUserId === job.employer_id);

    return (
        <Link
            href={`/jobs/${job.id}`}
            className="group block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
            <article className="flex h-full flex-col justify-between gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition group-hover:border-blue-400 group-hover:shadow-md">
                <div className="space-y-2.5">
                    {/* Employer Overview */}
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                            <UserAvatar
                                name={employerName}
                                avatarUrl={job.employer?.avatar_url ?? null}
                                size="sm"
                            />
                            <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-gray-800">
                                    {employerName}
                                </p>
                                {job.employer?.username && (
                                    <p className="truncate text-[11px] text-gray-500">
                                        @{job.employer.username}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {job.is_urgent && (
                                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                                    Urgent
                                </span>
                            )}
                            {job.distance_km !== null && (
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                    {job.distance_km} km
                                </span>
                            )}
                        </div>
                    </div>

                    <h2 className="text-lg font-semibold text-gray-900 transition group-hover:text-blue-600">
                        {job.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        {job.category && (
                            <span className="rounded-md bg-blue-50 px-2 py-1 font-medium text-blue-700">
                                {job.category.name}
                            </span>
                        )}
                        <span className="rounded-md bg-gray-100 px-2 py-1 font-medium text-gray-700">
                            {getJobTypeLabel(job.job_type)}
                        </span>
                        <span className="text-gray-500">
                            {job.city}, {job.province}
                        </span>
                    </div>

                    <p className="text-sm font-semibold text-gray-900">
                        {formatSalaryRange(
                            job.salary_min,
                            job.salary_max,
                            job.salary_period
                        )}
                    </p>

                    <p className="line-clamp-2 text-sm text-gray-600">
                        {job.description}
                    </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs text-gray-500">
                    <div className="flex flex-wrap items-center gap-3">
                        <span>Butuh {job.workers_needed} orang</span>
                        <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                            <svg
                                className="h-3.5 w-3.5"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={2}
                                aria-hidden="true"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                                />
                            </svg>
                            <span>{job.applicant_count} pelamar</span>
                        </span>
                        {job.start_date && (
                            <span>Mulai {formatShortDate(job.start_date)}</span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <span suppressHydrationWarning>
                            {formatRelativeDate(job.created_at)}
                        </span>
                        {!isOwner && (
                            <ReportButton
                                targetType="job"
                                targetId={job.id}
                                targetLabel={job.title}
                                compact
                            />
                        )}
                    </div>
                </div>
            </article>
        </Link>
    );
}
