import { isValidIsoDate } from "@/app/lib/validation/job";

export type OnboardingProfilePayload = {
    fullName: string;
    birthDate: string;
    gender: "male" | "female";
    province: string;
    city: string;
    phone: string;
};

export type OnboardingProfileValidationResult =
    | { ok: true; data: OnboardingProfilePayload }
    | { ok: false; fieldErrors: Record<string, string> };

const MIN_BIRTH_DATE_MS = Date.UTC(1900, 0, 1);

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
        },
    };
}
