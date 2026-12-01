import {
    getJobTypeLabel,
    type JobListingItem,
} from "@/app/lib/jobs/constants";
import {
    formatRelativeDate,
    formatSalaryRange,
    formatShortDate,
} from "@/app/lib/format";

export default function JobCard({ job }: { job: JobListingItem }) {
    return (
        <article className="flex flex-col justify-between gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow">
            <div className="space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="text-lg font-semibold text-gray-900">
                        {job.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-1.5">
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
                    {job.start_date && (
                        <span>Mulai {formatShortDate(job.start_date)}</span>
                    )}
                </div>
                <span suppressHydrationWarning>
                    {formatRelativeDate(job.created_at)}
                </span>
            </div>
        </article>
    );
}
