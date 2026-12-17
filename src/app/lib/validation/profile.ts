import { isValidIsoDate } from "@/app/lib/validation/job";
import { validateSkillIdsInput } from "@/app/lib/skills/constants";

export type OnboardingProfilePayload = {
    fullName: string;
    birthDate: string;
    gender: "male" | "female";
    province: string;
    city: string;
    phone: string;
    bio?: string;
    skillIds?: number[];
};

export type OnboardingProfileValidationResult =
    | { ok: true; data: OnboardingProfilePayload }
    | { ok: false; fieldErrors: Record<string, string> };

const MIN_BIRTH_DATE_MS = Date.UTC(1900, 0, 1);

export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,30}$/;
export const USERNAME_CHANGE_COOLDOWN_DAYS = 14;
export const USERNAME_CHANGE_COOLDOWN_MS =
    USERNAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
export const BIO_MAX_LENGTH = 500;

export function validateBioInput(
    raw: unknown
): { ok: true; bio: string } | { ok: false; error: string } {
    if (raw === undefined || raw === null) {
        return { ok: true, bio: "" };
    }
    if (typeof raw !== "string") {
        return {
            ok: false,
            error: "Format biodata tidak valid.",
        };
    }
    const normalized = raw.replace(/\r\n/g, "\n").trim();
    if (normalized.length > BIO_MAX_LENGTH) {
        return {
            ok: false,
            error: `Biodata / deskripsi diri maksimal ${BIO_MAX_LENGTH} karakter.`,
        };
    }
    return { ok: true, bio: normalized };
}

export function validateUsernameInput(
    raw: unknown
): { ok: true; username: string } | { ok: false; error: string } {
    const username = typeof raw === "string" ? raw.trim() : "";
    if (username.length < 3 || username.length > 30) {
        return {
            ok: false,
            error: "Username harus terdiri dari 3 sampai 30 karakter.",
        };
    }
    if (!USERNAME_RE.test(username)) {
        return {
            ok: false,
            error: "Username hanya boleh berisi huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).",
        };
    }
    return { ok: true, username };
}

export function getUsernameChangeCooldown(
    usernameChangedAt: string | null | undefined,
    nowMs = Date.now()
): {
    canChange: boolean;
    nextAllowedAt: string | null;
    remainingDays: number;
} {
    if (!usernameChangedAt) {
        return { canChange: true, nextAllowedAt: null, remainingDays: 0 };
    }
    const lastMs = new Date(usernameChangedAt).getTime();
    if (Number.isNaN(lastMs)) {
        return { canChange: true, nextAllowedAt: null, remainingDays: 0 };
    }
    const nextMs = lastMs + USERNAME_CHANGE_COOLDOWN_MS;
    if (nowMs >= nextMs) {
        return { canChange: true, nextAllowedAt: null, remainingDays: 0 };
    }
    const remainingDays = Math.max(
        1,
        Math.ceil((nextMs - nowMs) / (24 * 60 * 60 * 1000))
    );
    return {
        canChange: false,
        nextAllowedAt: new Date(nextMs).toISOString(),
        remainingDays,
    };
}

export function validateOnboardingProfileInput(
    body: Record<string, unknown> | null | undefined
): OnboardingProfileValidationResult {
    const fullName =
        typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const birthDate =
        typeof body?.birthDate === "string" ? body.birthDate.trim() : "";
    const gender = typeof body?.gender === "string" ? body.gender : "";
    const province =
        typeof body?.province === "string" ? body.province.trim() : "";
    const city = typeof body?.city === "string" ? body.city.trim() : "";
    const rawPhone = typeof body?.phone === "string" ? body.phone : "";
    const phone = rawPhone.replace(/[\s-]/g, "");

    const fieldErrors: Record<string, string> = {};

    if (fullName.length < 3) {
        fieldErrors.fullName = "Nama lengkap minimal 3 karakter.";
    } else if (fullName.length > 100) {
        fieldErrors.fullName = "Nama lengkap maksimal 100 karakter.";
    }

    if (!birthDate) {
        fieldErrors.birthDate = "Tanggal lahir wajib diisi.";
    } else if (!isValidIsoDate(birthDate)) {
        fieldErrors.birthDate = "Format tanggal lahir tidak valid.";
    } else {
        const birthMs = new Date(`${birthDate}T00:00:00.000Z`).getTime();
        if (birthMs > Date.now()) {
            fieldErrors.birthDate = "Tanggal lahir tidak boleh di masa depan.";
        } else if (birthMs < MIN_BIRTH_DATE_MS) {
            fieldErrors.birthDate = "Tanggal lahir tidak valid.";
        }
    }

    if (gender !== "male" && gender !== "female") {
        fieldErrors.gender = "Pilih jenis kelamin.";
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

    if (!/^(\+62|62|0)8\d{8,12}$/.test(phone)) {
        fieldErrors.phone = "Nomor HP tidak valid. Contoh: 081234567890";
    }

    let bio: string | undefined;
    if (body && "bio" in body && body.bio !== undefined) {
        const bioValidation = validateBioInput(body.bio);
        if (!bioValidation.ok) {
            fieldErrors.bio = bioValidation.error;
        } else {
            bio = bioValidation.bio;
        }
    }

    let skillIds: number[] | undefined;
    if (body && "skillIds" in body && body.skillIds !== undefined) {
        const skillsValidation = validateSkillIdsInput(body.skillIds);
        if (!skillsValidation.ok) {
            fieldErrors.skillIds = skillsValidation.error;
        } else {
            skillIds = skillsValidation.skillIds;
        }
    }

    if (Object.keys(fieldErrors).length > 0) {
        return { ok: false, fieldErrors };
    }

    return {
        ok: true,
        data: {
            fullName,
            birthDate,
            gender: gender as "male" | "female",
            province,
            city,
            phone,
            ...(bio !== undefined ? { bio } : {}),
            ...(skillIds !== undefined ? { skillIds } : {}),
        },
    };
}
