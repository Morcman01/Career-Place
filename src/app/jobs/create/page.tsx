"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    JOB_TYPE_OPTIONS,
    SALARY_PERIOD_OPTIONS,
    type JobCategory,
} from "@/app/lib/jobs/constants";

const inputClass =
    "w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900";

export default function CreateJobPage() {
    const router = useRouter();
    const [categories, setCategories] = useState<JobCategory[]>([]);

    const [title, setTitle] = useState("");
    const [categoryId, setCategoryId] = useState("");
    const [jobType, setJobType] = useState("");
    const [description, setDescription] = useState("");
    const [salaryMin, setSalaryMin] = useState("");
    const [salaryMax, setSalaryMax] = useState("");
    const [salaryPeriod, setSalaryPeriod] = useState("");
    const [workersNeeded, setWorkersNeeded] = useState("1");
    const [province, setProvince] = useState("");
    const [city, setCity] = useState("");
    const [address, setAddress] = useState("");
    const [startDate, setStartDate] = useState("");
    const [expiresAt, setExpiresAt] = useState("");
    const [isUrgent, setIsUrgent] = useState(false);

    const [errors, setErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState("");
    const [success, setSuccess] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        fetch("/api/job-categories", { signal: controller.signal })
            .then((res) => {
                if (res.status === 401) {
                    router.replace("/login");
                    return null;
                }
                return res.ok ? res.json() : null;
            })
            .then((data) => {
                if (Array.isArray(data?.categories)) {
                    setCategories(data.categories);
                }
            })
            .catch(() => {});
        return () => controller.abort();
    }, [router]);

    function validate() {
        const e: Record<string, string> = {};
        const trimmedTitle = title.trim();
        if (trimmedTitle.length < 3) {
            e.title = "Judul lowongan minimal 3 karakter.";
        } else if (trimmedTitle.length > 150) {
            e.title = "Judul lowongan maksimal 150 karakter.";
        }
        if (!jobType) {
            e.jobType = "Pilih jenis pekerjaan.";
        }
        if (description.trim().length < 10) {
            e.description = "Deskripsi pekerjaan minimal 10 karakter.";
        }
        const trimmedMin = salaryMin.trim();
        const trimmedMax = salaryMax.trim();
        if (
            trimmedMin &&
            (!Number.isInteger(Number(trimmedMin)) || Number(trimmedMin) < 0)
        ) {
            e.salaryMin = "Gaji minimum harus angka bulat non-negatif.";
        }
        if (
            trimmedMax &&
            (!Number.isInteger(Number(trimmedMax)) || Number(trimmedMax) < 0)
        ) {
            e.salaryMax = "Gaji maksimum harus angka bulat non-negatif.";
        }
        if (
            trimmedMin &&
            trimmedMax &&
            !e.salaryMin &&
            !e.salaryMax &&
            Number(trimmedMax) < Number(trimmedMin)
        ) {
            e.salaryMax =
                "Gaji maksimum tidak boleh lebih kecil dari gaji minimum.";
        }
        const workersNum = Number(workersNeeded.trim());
        if (!workersNeeded.trim() || !Number.isInteger(workersNum) || workersNum < 1) {
            e.workersNeeded = "Jumlah pekerja dibutuhkan minimal 1.";
        }
        if (!province.trim()) {
            e.province = "Provinsi wajib diisi.";
        }
        if (!city.trim()) {
            e.city = "Kota atau kabupaten wajib diisi.";
        }
        if (expiresAt) {
            const parsedExpires = new Date(expiresAt);
            if (Number.isNaN(parsedExpires.getTime())) {
                e.expiresAt = "Format tanggal kedaluwarsa tidak valid.";
            } else if (parsedExpires.getTime() <= Date.now()) {
                e.expiresAt = "Tanggal kedaluwarsa harus di masa depan.";
            }
        }
        return e;
    }

    async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        setFormError("");
        setSuccess("");

        const found = validate();
        setErrors(found);
        if (Object.keys(found).length > 0) return;

        let normalizedExpiresAt: string | null = null;
        if (expiresAt) {
            const parsedExpires = new Date(expiresAt);
            if (Number.isNaN(parsedExpires.getTime())) {
                setErrors({
                    expiresAt: "Format tanggal kedaluwarsa tidak valid.",
                });
                return;
            }
            normalizedExpiresAt = parsedExpires.toISOString();
        }

        setLoading(true);
        try {
            const res = await fetch("/api/jobs", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: title.trim(),
                    categoryId: categoryId ? Number(categoryId) : null,
                    jobType,
                    description: description.trim(),
                    salaryMin: salaryMin.trim() ? Number(salaryMin.trim()) : null,
                    salaryMax: salaryMax.trim() ? Number(salaryMax.trim()) : null,
                    salaryPeriod: salaryPeriod || null,
                    workersNeeded: Number(workersNeeded.trim()),
                    province: province.trim(),
                    city: city.trim(),
                    address: address.trim() || null,
                    startDate: startDate || null,
                    expiresAt: normalizedExpiresAt,
                    isUrgent,
                }),
            });

            if (res.status === 401) {
                router.push("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));

            if (res.status === 403 && data.code === "PROFILE_INCOMPLETE") {
                router.push("/onboarding");
                return;
            }

            if (!res.ok) {
                if (data.fieldErrors) {
                    setErrors(data.fieldErrors);
                }
                setFormError(data.error ?? "Gagal membuat lowongan.");
                setLoading(false);
                return;
            }

            setSuccess(
                typeof data.notice === "string" && data.notice
                    ? data.notice
                    : "Lowongan kerja berhasil dibuat!"
            );
            setTitle("");
            setCategoryId("");
            setJobType("");
            setDescription("");
            setSalaryMin("");
            setSalaryMax("");
            setSalaryPeriod("");
            setWorkersNeeded("1");
            setProvince("");
            setCity("");
            setAddress("");
            setStartDate("");
            setExpiresAt("");
            setIsUrgent(false);
            setErrors({});
            setLoading(false);
        } catch {
            setFormError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setLoading(false);
        }
    }

    return (
        <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
            <form
                onSubmit={handleSubmit}
                noValidate
                className="w-full max-w-lg space-y-4 rounded-xl bg-white p-6 shadow"
            >
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900">
                            Buat Lowongan Kerja
                        </h1>
                        <p className="text-sm text-gray-600">
                            Isi detail pekerjaan yang ingin kamu publikasikan.
                        </p>
                    </div>
                    <Link
                        href="/"
                        className="text-sm text-blue-600 hover:underline"
                    >
                        Kembali
                    </Link>
                </div>

                <div className="space-y-1">
                    <label htmlFor="title" className="text-sm font-medium text-gray-700">
                        Judul lowongan
                    </label>
                    <input
                        id="title"
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Contoh: Barista Paruh Waktu"
                        className={inputClass}
                    />
                    {errors.title && (
                        <p className="text-sm text-red-600">{errors.title}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                        <label htmlFor="categoryId" className="text-sm font-medium text-gray-700">
                            Kategori (opsional)
                        </label>
                        <select
                            id="categoryId"
                            value={categoryId}
                            onChange={(e) => setCategoryId(e.target.value)}
                            className={inputClass}
                        >
                            <option value="">Pilih kategori...</option>
                            {categories.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                    {cat.name}
                                </option>
                            ))}
                        </select>
                        {errors.categoryId && (
                            <p className="text-sm text-red-600">{errors.categoryId}</p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="jobType" className="text-sm font-medium text-gray-700">
                            Jenis pekerjaan
                        </label>
                        <select
                            id="jobType"
                            value={jobType}
                            onChange={(e) => setJobType(e.target.value)}
                            className={inputClass}
                        >
                            <option value="">Pilih...</option>
                            {JOB_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                        {errors.jobType && (
                            <p className="text-sm text-red-600">{errors.jobType}</p>
                        )}
                    </div>
                </div>

                <div className="space-y-1">
                    <label htmlFor="description" className="text-sm font-medium text-gray-700">
                        Deskripsi pekerjaan
                    </label>
                    <textarea
                        id="description"
                        rows={4}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Jelaskan tugas, syarat, dan jam kerja..."
                        className={inputClass}
                    />
                    {errors.description && (
                        <p className="text-sm text-red-600">{errors.description}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                        <label htmlFor="salaryMin" className="text-sm font-medium text-gray-700">
                            Gaji min (Rp)
                        </label>
                        <input
                            id="salaryMin"
                            type="number"
                            min={0}
                            value={salaryMin}
                            onChange={(e) => setSalaryMin(e.target.value)}
                            placeholder="100000"
                            className={inputClass}
                        />
                        {errors.salaryMin && (
                            <p className="text-sm text-red-600">{errors.salaryMin}</p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="salaryMax" className="text-sm font-medium text-gray-700">
                            Gaji max (Rp)
                        </label>
                        <input
                            id="salaryMax"
                            type="number"
                            min={0}
                            value={salaryMax}
                            onChange={(e) => setSalaryMax(e.target.value)}
                            placeholder="200000"
                            className={inputClass}
                        />
                        {errors.salaryMax && (
                            <p className="text-sm text-red-600">{errors.salaryMax}</p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="salaryPeriod" className="text-sm font-medium text-gray-700">
                            Periode gaji
                        </label>
                        <select
                            id="salaryPeriod"
                            value={salaryPeriod}
                            onChange={(e) => setSalaryPeriod(e.target.value)}
                            className={inputClass}
                        >
                            <option value="">Pilih...</option>
                            {SALARY_PERIOD_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                        {errors.salaryPeriod && (
                            <p className="text-sm text-red-600">{errors.salaryPeriod}</p>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                        <label htmlFor="province" className="text-sm font-medium text-gray-700">
                            Provinsi
                        </label>
                        <input
                            id="province"
                            type="text"
                            value={province}
                            onChange={(e) => setProvince(e.target.value)}
                            className={inputClass}
                        />
                        {errors.province && (
                            <p className="text-sm text-red-600">{errors.province}</p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="city" className="text-sm font-medium text-gray-700">
                            Kota/Kabupaten
                        </label>
                        <input
                            id="city"
                            type="text"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            className={inputClass}
                        />
                        {errors.city && (
                            <p className="text-sm text-red-600">{errors.city}</p>
                        )}
                    </div>
                </div>

                <div className="space-y-1">
                    <label htmlFor="address" className="text-sm font-medium text-gray-700">
                        Alamat lengkap (opsional)
                    </label>
                    <input
                        id="address"
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className={inputClass}
                    />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                        <label htmlFor="workersNeeded" className="text-sm font-medium text-gray-700">
                            Pekerja dibutuhkan
                        </label>
                        <input
                            id="workersNeeded"
                            type="number"
                            min={1}
                            value={workersNeeded}
                            onChange={(e) => setWorkersNeeded(e.target.value)}
                            className={inputClass}
                        />
                        {errors.workersNeeded && (
                            <p className="text-sm text-red-600">{errors.workersNeeded}</p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="startDate" className="text-sm font-medium text-gray-700">
                            Tanggal mulai
                        </label>
                        <input
                            id="startDate"
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className={inputClass}
                        />
                        {errors.startDate && (
                            <p className="text-sm text-red-600">{errors.startDate}</p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="expiresAt" className="text-sm font-medium text-gray-700">
                            Berlaku hingga
                        </label>
                        <input
                            id="expiresAt"
                            type="datetime-local"
                            value={expiresAt}
                            onChange={(e) => setExpiresAt(e.target.value)}
                            className={inputClass}
                        />
                        {errors.expiresAt && (
                            <p className="text-sm text-red-600">{errors.expiresAt}</p>
                        )}
                    </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                        type="checkbox"
                        checked={isUrgent}
                        onChange={(e) => setIsUrgent(e.target.checked)}
                        className="h-4 w-4 rounded border-gray-300"
                    />
                    Lowongan mendesak (Urgent)
                </label>

                {formError && <p className="text-sm text-red-600">{formError}</p>}
                {success && <p className="text-sm text-green-600">{success}</p>}

                <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-blue-600 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                    {loading ? "Menyimpan..." : "Publikasikan Lowongan"}
                </button>
            </form>
        </main>
    );
}
