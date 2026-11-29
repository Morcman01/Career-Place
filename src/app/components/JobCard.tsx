import {
    getJobTypeLabel,
    getSalaryPeriodLabel,
    type JobListingItem,
} from "@/app/lib/jobs/constants";

const rupiahFormatter = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
});

const shortDateFormatter = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
});

function formatRupiah(amount: number): string {
    return rupiahFormatter.format(amount);
}

function formatSalary(job: JobListingItem): string {
    const period = getSalaryPeriodLabel(job.salary_period);
    const suffix = period ? ` / ${period}` : "";

    if (job.salary_min !== null && job.salary_max !== null) {
        if (job.salary_min === job.salary_max) {
            return `${formatRupiah(job.salary_min)}${suffix}`;
        }
        return `${formatRupiah(job.salary_min)} - ${formatRupiah(job.salary_max)}${suffix}`;
    }
    if (job.salary_min !== null) {
        return `Mulai ${formatRupiah(job.salary_min)}${suffix}`;
    }
    if (job.salary_max !== null) {
        return `Hingga ${formatRupiah(job.salary_max)}${suffix}`;
    }
    return "Gaji dirahasiakan";
}

function formatRelativeDate(isoDate: string): string {
    const timestamp = new Date(isoDate).getTime();
    if (Number.isNaN(timestamp)) return "";
    const diffMs = Date.now() - timestamp;
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours < 1) return "Baru saja";
    if (diffHours < 24) return `${diffHours} jam lalu`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return "Kemarin";
    if (diffDays < 7) return `${diffDays} hari lalu`;
    return shortDateFormatter.format(new Date(timestamp));
}

function formatStartDate(dateStr: string): string {
    const parsed = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return dateStr;
    return shortDateFormatter.format(parsed);
}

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
                    {formatSalary(job)}
                </p>

                <p className="line-clamp-2 text-sm text-gray-600">
                    {job.description}
                </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs text-gray-500">
                <div className="flex flex-wrap items-center gap-3">
                    <span>Butuh {job.workers_needed} orang</span>
                    {job.start_date && (
                        <span>Mulai {formatStartDate(job.start_date)}</span>
                    )}
                </div>
                <span suppressHydrationWarning>
                    {formatRelativeDate(job.created_at)}
                </span>
            </div>
        </article>
    );
}
