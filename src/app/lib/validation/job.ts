import {
    JOB_TYPE_OPTIONS,
    SALARY_PERIOD_OPTIONS,
} from "@/app/lib/jobs/constants";

export type CreateJobListingInput = {
    category_id: number | null;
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
    expires_at: string | null;
};

type ValidationResult =
    | { ok: true; data: CreateJobListingInput }
    | { ok: false; fieldErrors: Record<string, string> };

const ALLOWED_JOB_TYPES = new Set<string>(
    JOB_TYPE_OPTIONS.map((opt) => opt.value)
);
const ALLOWED_SALARY_PERIODS = new Set<string>(
    SALARY_PERIOD_OPTIONS.map((opt) => opt.value)
);

function isEmpty(value: unknown): boolean {
    if (value === undefined || value === null) return true;
    if (typeof value === "string" && value.trim() === "") return true;
    return false;
}

function parseOptionalInt(value: unknown): number | null | "invalid" {
    if (isEmpty(value)) return null;
    if (typeof value !== "number" && typeof value !== "string") return "invalid";
    const num = typeof value === "number" ? value : Number(value.trim());
    if (!Number.isFinite(num) || !Number.isInteger(num)) return "invalid";
    return num;
}

function parseOptionalFloat(value: unknown): number | null | "invalid" {
    if (isEmpty(value)) return null;
    if (typeof value !== "number" && typeof value !== "string") return "invalid";
    const num = typeof value === "number" ? value : Number(value.trim());
    if (!Number.isFinite(num)) return "invalid";
    return num;
}

export function isValidIsoDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) return false;
    return parsed.toISOString().slice(0, 10) === value;
}

export function validateCreateJobListing(
    raw: Record<string, unknown> | null
): ValidationResult {
    const body = raw ?? {};
    const fieldErrors: Record<string, string> = {};

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description =
        typeof body.description === "string" ? body.description.trim() : "";
    const rawJobType = body.jobType ?? body.job_type;
    const jobType = typeof rawJobType === "string" ? rawJobType.trim() : "";
    const province =
        typeof body.province === "string" ? body.province.trim() : "";
    const city = typeof body.city === "string" ? body.city.trim() : "";
    const address =
        typeof body.address === "string" && body.address.trim()
            ? body.address.trim()
            : null;
    const rawSalaryPeriod = body.salaryPeriod ?? body.salary_period;
    const salaryPeriod =
        typeof rawSalaryPeriod === "string" && rawSalaryPeriod.trim()
            ? rawSalaryPeriod.trim()
            : null;

    if (title.length < 3) {
        fieldErrors.title = "Judul lowongan minimal 3 karakter.";
    } else if (title.length > 150) {
        fieldErrors.title = "Judul lowongan maksimal 150 karakter.";
    }

    if (description.length < 10) {
        fieldErrors.description = "Deskripsi pekerjaan minimal 10 karakter.";
    } else if (description.length > 5000) {
        fieldErrors.description = "Deskripsi pekerjaan maksimal 5000 karakter.";
    }

    if (!jobType) {
        fieldErrors.jobType = "Jenis pekerjaan wajib diisi.";
    } else if (!ALLOWED_JOB_TYPES.has(jobType)) {
        fieldErrors.jobType = "Jenis pekerjaan tidak valid.";
    }

    if (salaryPeriod && !ALLOWED_SALARY_PERIODS.has(salaryPeriod)) {
        fieldErrors.salaryPeriod = "Periode gaji tidak valid.";
    }

    if (!province) {
        fieldErrors.province = "Provinsi wajib diisi.";
    } else if (province.length > 100) {
        fieldErrors.province = "Provinsi maksimal 100 karakter.";
    }

    if (!city) {
        fieldErrors.city = "Kota atau kabupaten wajib diisi.";
    } else if (city.length > 100) {
        fieldErrors.city = "Kota atau kabupaten maksimal 100 karakter.";
    }

    if (address && address.length > 300) {
        fieldErrors.address = "Alamat lengkap maksimal 300 karakter.";
    }

    const categoryId = parseOptionalInt(body.categoryId ?? body.category_id);
    if (categoryId === "invalid" || (categoryId !== null && categoryId <= 0)) {
        fieldErrors.categoryId = "Kategori pekerjaan tidak valid.";
    }

    const MAX_SALARY = 1_000_000_000;
    const salaryMin = parseOptionalInt(body.salaryMin ?? body.salary_min);
    if (
        salaryMin === "invalid" ||
        (salaryMin !== null && (salaryMin < 0 || salaryMin > MAX_SALARY))
    ) {
        fieldErrors.salaryMin =
            "Gaji minimum harus berupa angka bulat antara 0 dan 1.000.000.000.";
    }

    const salaryMax = parseOptionalInt(body.salaryMax ?? body.salary_max);
    if (
        salaryMax === "invalid" ||
        (salaryMax !== null && (salaryMax < 0 || salaryMax > MAX_SALARY))
    ) {
        fieldErrors.salaryMax =
            "Gaji maksimum harus berupa angka bulat antara 0 dan 1.000.000.000.";
    }

    if (
        typeof salaryMin === "number" &&
        typeof salaryMax === "number" &&
        salaryMax < salaryMin
    ) {
        fieldErrors.salaryMax =
            "Gaji maksimum tidak boleh lebih kecil dari gaji minimum.";
    }

    const rawWorkersNeeded = body.workersNeeded ?? body.workers_needed;
    const parsedWorkers = isEmpty(rawWorkersNeeded)
        ? 1
        : parseOptionalInt(rawWorkersNeeded);
    if (
        parsedWorkers === "invalid" ||
        parsedWorkers === null ||
        parsedWorkers < 1 ||
        parsedWorkers > 1000
    ) {
        fieldErrors.workersNeeded =
            "Jumlah pekerja dibutuhkan harus antara 1 dan 1000.";
    }

    const latitude = parseOptionalFloat(body.latitude);
    const longitude = parseOptionalFloat(body.longitude);

    if (
        latitude === "invalid" ||
        (latitude !== null && (latitude < -90 || latitude > 90))
    ) {
        fieldErrors.latitude = "Latitude harus berada di antara -90 dan 90.";
    }
    if (
        longitude === "invalid" ||
        (longitude !== null && (longitude < -180 || longitude > 180))
    ) {
        fieldErrors.longitude =
            "Longitude harus berada di antara -180 dan 180.";
    }
    if (
        latitude !== "invalid" &&
        longitude !== "invalid" &&
        (latitude === null) !== (longitude === null)
    ) {
        if (latitude === null) {
            fieldErrors.latitude =
                "Latitude wajib diisi jika longitude diisi.";
        } else {
            fieldErrors.longitude =
                "Longitude wajib diisi jika latitude diisi.";
        }
    }

    const rawIsUrgent = body.isUrgent ?? body.is_urgent;
    let isUrgent = false;
    if (!isEmpty(rawIsUrgent)) {
        if (typeof rawIsUrgent === "boolean") {
            isUrgent = rawIsUrgent;
        } else {
            fieldErrors.isUrgent = "Field urgent harus berupa boolean.";
        }
    }

    const rawStartDate = body.startDate ?? body.start_date;
    let startDate: string | null = null;
    if (!isEmpty(rawStartDate)) {
        if (
            typeof rawStartDate === "string" &&
            isValidIsoDate(rawStartDate.trim())
        ) {
            startDate = rawStartDate.trim();
        } else {
            fieldErrors.startDate =
                "Format tanggal mulai tidak valid (YYYY-MM-DD).";
        }
    }

    const rawExpiresAt = body.expiresAt ?? body.expires_at;
    let expiresAt: string | null = null;
    if (!isEmpty(rawExpiresAt)) {
        if (typeof rawExpiresAt === "string") {
            const parsed = new Date(rawExpiresAt);
            if (Number.isNaN(parsed.getTime())) {
                fieldErrors.expiresAt =
                    "Format tanggal kedaluwarsa tidak valid.";
            } else if (parsed.getTime() <= Date.now()) {
                fieldErrors.expiresAt =
                    "Tanggal kedaluwarsa harus di masa depan.";
            } else {
                expiresAt = parsed.toISOString();
            }
        } else {
            fieldErrors.expiresAt = "Format tanggal kedaluwarsa tidak valid.";
        }
    }

    if (Object.keys(fieldErrors).length > 0) {
        return { ok: false, fieldErrors };
    }

    return {
        ok: true,
        data: {
            category_id: categoryId === "invalid" ? null : categoryId,
            title,
            description,
            job_type: jobType,
            salary_min: salaryMin === "invalid" ? null : salaryMin,
            salary_max: salaryMax === "invalid" ? null : salaryMax,
            salary_period: salaryPeriod,
            workers_needed:
                typeof parsedWorkers === "number" ? parsedWorkers : 1,
            province,
            city,
            address,
            latitude: latitude === "invalid" ? null : latitude,
            longitude: longitude === "invalid" ? null : longitude,
            is_urgent: isUrgent,
            start_date: startDate,
            expires_at: expiresAt,
        },
    };
}
