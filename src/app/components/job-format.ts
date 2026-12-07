import type { JobListingItem } from "@/app/lib/jobs/constants";

const PERIOD_UNITS: Record<string, string> = {
  hourly: "/ jam",
  daily: "/ hari",
  weekly: "/ minggu",
  monthly: "/ bulan",
  project: "/ proyek",
};

const MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function shortRupiah(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    const display = Number.isInteger(millions)
      ? String(millions)
      : millions.toFixed(1).replace(".", ",");
    return `Rp ${display}jt`;
  }
  if (value >= 1000) {
    return `Rp ${Math.round(value / 1000)}rb`;
  }
  return `Rp ${value}`;
}

export function formatWageShort(
  job: Pick<JobListingItem, "salary_min" | "salary_max" | "salary_period">
): { main: string; unit: string } {
  const unit = job.salary_period ? PERIOD_UNITS[job.salary_period] ?? "" : "";
  const { salary_min: min, salary_max: max } = job;

  if (min !== null && max !== null) {
    if (min === max) {
      return { main: shortRupiah(min), unit };
    }
    return {
      main: `${shortRupiah(min)}–${shortRupiah(max).replace("Rp ", "")}`,
      unit,
    };
  }
  if (min !== null) {
    return { main: `Mulai ${shortRupiah(min)}`, unit };
  }
  if (max !== null) {
    return { main: `Hingga ${shortRupiah(max)}`, unit };
  }
  return { main: "Upah dirahasiakan", unit: "" };
}

export function formatDateId(isoDate: string | null): string {
  if (!isoDate) return "-";
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return `${parsed.getDate()} ${MONTHS_ID[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

export function formatDistanceKm(distanceKm: number): string {
  const rounded =
    distanceKm < 10
      ? distanceKm.toFixed(1).replace(".", ",")
      : String(Math.round(distanceKm));
  return `${rounded} km`;
}
