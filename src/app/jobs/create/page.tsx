"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Antennae from "@/app/components/Antennae";
import BrandLogo from "@/app/components/BrandLogo";
import {
    JOB_TYPE_OPTIONS,
    SALARY_PERIOD_OPTIONS,
    type JobCategory,
} from "@/app/lib/jobs/constants";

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
        <div className="page-shell">
            <header className="site-header static-header">
                <div className="container nav-wrap">
                    <BrandLogo />
                    <Link href="/" className="back-link">
                        ← Kembali ke Loker
                    </Link>
                </div>
            </header>

            <main className="auth-main">
                <section
                    className="auth-card form-card wide"
                    aria-label="Formulir Buat Lowongan Kerja"
                >
                    <Antennae />

                    <div className="auth-header">
                        <h1>
                            Buat <em>Loker</em> Baru
                        </h1>
                        <p>
                            Isi detail pekerjaan yang ingin kamu publikasikan.
                        </p>
                    </div>

                    <form className="auth-form" onSubmit={handleSubmit} noValidate>
                        <h2 className="form-section-title">Detail Lowongan</h2>

                        <div className="field-group">
                            <label htmlFor="title">Judul Lowongan</label>
                            <input
                                id="title"
                                type="text"
                                placeholder="Contoh: Barista Paruh Waktu"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                className="field-input"
                            />
                            {errors.title && (
                                <p className="field-error">{errors.title}</p>
                            )}
                        </div>

                        <div className="form-grid-2">
                            <div className="field-group">
                                <label htmlFor="categoryId">
                                    Kategori (opsional)
                                </label>
                                <select
                                    id="categoryId"
                                    value={categoryId}
                                    onChange={(e) =>
                                        setCategoryId(e.target.value)
                                    }
                                    className="field-input"
                                >
                                    <option value="">Pilih kategori...</option>
                                    {categories.map((cat) => (
                                        <option key={cat.id} value={cat.id}>
                                            {cat.name}
                                        </option>
                                    ))}
                                </select>
                                {errors.categoryId && (
                                    <p className="field-error">
                                        {errors.categoryId}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="jobType">
                                    Jenis Pekerjaan
                                </label>
                                <select
                                    id="jobType"
                                    value={jobType}
                                    onChange={(e) => setJobType(e.target.value)}
                                    className="field-input"
                                >
                                    <option value="">Pilih...</option>
                                    {JOB_TYPE_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                                {errors.jobType && (
                                    <p className="field-error">
                                        {errors.jobType}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="field-group">
                            <label htmlFor="description">
                                Deskripsi Pekerjaan
                            </label>
                            <textarea
                                id="description"
                                rows={4}
                                placeholder="Jelaskan tugas, syarat, dan jam kerja..."
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                className="field-input"
                            />
                            {errors.description && (
                                <p className="field-error">
                                    {errors.description}
                                </p>
                            )}
                        </div>

                        <h2 className="form-section-title">
                            Upah & Kebutuhan
                        </h2>

                        <div className="form-grid-3">
                            <div className="field-group">
                                <label htmlFor="salaryMin">Gaji Min (Rp)</label>
                                <input
                                    id="salaryMin"
                                    type="number"
                                    min={0}
                                    placeholder="100000"
                                    value={salaryMin}
                                    onChange={(e) =>
                                        setSalaryMin(e.target.value)
                                    }
                                    className="field-input"
                                />
                                {errors.salaryMin && (
                                    <p className="field-error">
                                        {errors.salaryMin}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="salaryMax">Gaji Max (Rp)</label>
                                <input
                                    id="salaryMax"
                                    type="number"
                                    min={0}
                                    placeholder="200000"
                                    value={salaryMax}
                                    onChange={(e) =>
                                        setSalaryMax(e.target.value)
                                    }
                                    className="field-input"
                                />
                                {errors.salaryMax && (
                                    <p className="field-error">
                                        {errors.salaryMax}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="salaryPeriod">
                                    Periode Gaji
                                </label>
                                <select
                                    id="salaryPeriod"
                                    value={salaryPeriod}
                                    onChange={(e) =>
                                        setSalaryPeriod(e.target.value)
                                    }
                                    className="field-input"
                                >
                                    <option value="">Pilih...</option>
                                    {SALARY_PERIOD_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                                {errors.salaryPeriod && (
                                    <p className="field-error">
                                        {errors.salaryPeriod}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="form-grid-3">
                            <div className="field-group">
                                <label htmlFor="workersNeeded">
                                    Pekerja Dibutuhkan
                                </label>
                                <input
                                    id="workersNeeded"
                                    type="number"
                                    min={1}
                                    value={workersNeeded}
                                    onChange={(e) =>
                                        setWorkersNeeded(e.target.value)
                                    }
                                    className="field-input"
                                />
                                {errors.workersNeeded && (
                                    <p className="field-error">
                                        {errors.workersNeeded}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="startDate">
                                    Tanggal Mulai
                                </label>
                                <input
                                    id="startDate"
                                    type="date"
                                    value={startDate}
                                    onChange={(e) =>
                                        setStartDate(e.target.value)
                                    }
                                    className="field-input"
                                />
                                {errors.startDate && (
                                    <p className="field-error">
                                        {errors.startDate}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="expiresAt">
                                    Berlaku Hingga
                                </label>
                                <input
                                    id="expiresAt"
                                    type="datetime-local"
                                    value={expiresAt}
                                    onChange={(e) =>
                                        setExpiresAt(e.target.value)
                                    }
                                    className="field-input"
                                />
                                {errors.expiresAt && (
                                    <p className="field-error">
                                        {errors.expiresAt}
                                    </p>
                                )}
                            </div>
                        </div>

                        <label className="check-row">
                            <input
                                type="checkbox"
                                checked={isUrgent}
                                onChange={(e) =>
                                    setIsUrgent(e.target.checked)
                                }
                            />
                            Lowongan mendesak (Urgent)
                        </label>

                        <h2 className="form-section-title">Lokasi Kerja</h2>

                        <div className="form-grid-2">
                            <div className="field-group">
                                <label htmlFor="province">Provinsi</label>
                                <input
                                    id="province"
                                    type="text"
                                    placeholder="Contoh: Jawa Timur"
                                    value={province}
                                    onChange={(e) =>
                                        setProvince(e.target.value)
                                    }
                                    className="field-input"
                                />
                                {errors.province && (
                                    <p className="field-error">
                                        {errors.province}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="city">
                                    Kota / Kabupaten
                                </label>
                                <input
                                    id="city"
                                    type="text"
                                    placeholder="Contoh: Surabaya"
                                    value={city}
                                    onChange={(e) => setCity(e.target.value)}
                                    className="field-input"
                                />
                                {errors.city && (
                                    <p className="field-error">
                                        {errors.city}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="field-group">
                            <label htmlFor="address">
                                Alamat Lengkap (opsional)
                            </label>
                            <input
                                id="address"
                                type="text"
                                placeholder="Contoh: Jl. Prawirotaman II No. 14"
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                className="field-input"
                            />
                        </div>

                        {formError && (
                            <p className="form-error" role="alert">
                                {formError}
                            </p>
                        )}
                        {success && <p className="form-info">{success}</p>}

                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary btn-block"
                        >
                            {loading
                                ? "Menyimpan..."
                                : "Publikasikan Lowongan"}
                        </button>
                    </form>
                </section>
            </main>
        </div>
    );
}
