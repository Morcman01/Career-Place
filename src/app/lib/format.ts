import { getSalaryPeriodLabel } from "@/app/lib/jobs/constants";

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

const longDateUtcFormatter = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
});

export function formatRupiah(amount: number): string {
    return rupiahFormatter.format(amount);
}

export function formatSalaryRange(
    salaryMin: number | null,
    salaryMax: number | null,
    salaryPeriod: string | null
): string {
    const period = getSalaryPeriodLabel(salaryPeriod);
    const suffix = period ? ` / ${period}` : "";

    if (salaryMin !== null && salaryMax !== null) {
        if (salaryMin === salaryMax) {
            return `${formatRupiah(salaryMin)}${suffix}`;
        }
        return `${formatRupiah(salaryMin)} - ${formatRupiah(salaryMax)}${suffix}`;
    }
    if (salaryMin !== null) {
        return `Mulai ${formatRupiah(salaryMin)}${suffix}`;
    }
    if (salaryMax !== null) {
        return `Hingga ${formatRupiah(salaryMax)}${suffix}`;
    }
    return "Gaji dirahasiakan";
}

export function formatShortDate(
    isoOrDate: string | null | undefined,
    fallback = "-"
): string {
    if (!isoOrDate) return fallback;
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
        ? `${isoOrDate}T00:00:00`
        : isoOrDate;
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return isoOrDate;
    return shortDateFormatter.format(date);
}

export function formatLongIsoDate(
    isoDate: string | null | undefined,
    fallback = "-"
): string {
    if (!isoDate) return fallback;
    const parts = isoDate.split("-").map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) {
        return isoDate;
    }
    const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    if (Number.isNaN(date.getTime())) return isoDate;
    return longDateUtcFormatter.format(date);
}

export function formatRelativeDate(isoDate: string): string {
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
