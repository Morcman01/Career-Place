"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Antennae from "@/app/components/Antennae";
import BrandLogo from "@/app/components/BrandLogo";
import SkillPicker from "@/app/components/SkillPicker";
import type { SkillItem } from "@/app/lib/skills/constants";
import {
    BIO_MAX_LENGTH,
    validateOnboardingProfileInput,
} from "@/app/lib/validation/profile";

export default function OnboardingPage() {
    const router = useRouter();
    const [fullName, setFullName] = useState("");
    const [birthDate, setBirthDate] = useState("");
    const [gender, setGender] = useState("");
    const [province, setProvince] = useState("");
    const [city, setCity] = useState("");
    const [phone, setPhone] = useState("");
    const [bio, setBio] = useState("");
    const [skillsCatalog, setSkillsCatalog] = useState<SkillItem[]>([]);
    const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);
    const [loadingSkills, setLoadingSkills] = useState(true);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        fetch("/api/profile/onboarding", { signal: controller.signal })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (typeof data?.fullName === "string" && data.fullName) {
                    setFullName((prev) => prev || data.fullName);
                }
                if (typeof data?.bio === "string" && data.bio) {
                    setBio((prev) => prev || data.bio);
                }
                if (Array.isArray(data?.skillsCatalog)) {
                    setSkillsCatalog(data.skillsCatalog as SkillItem[]);
                }
                if (Array.isArray(data?.selectedSkillIds)) {
                    setSelectedSkillIds(
                        (data.selectedSkillIds as unknown[]).filter(
                            (id): id is number => typeof id === "number"
                        )
                    );
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoadingSkills(false);
                }
            });
        return () => controller.abort();
    }, []);

    async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        setFormError("");

        const validation = validateOnboardingProfileInput({
            fullName,
            birthDate,
            gender,
            province,
            city,
            phone,
            bio,
            skillIds: selectedSkillIds,
        });
        if (!validation.ok) {
            setErrors(validation.fieldErrors);
            return;
        }
        setErrors({});

        setLoading(true);
        try {
            const res = await fetch("/api/profile/onboarding", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(validation.data),
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                if (data.fieldErrors) {
                    setErrors(data.fieldErrors);
                }
                if (data.error) {
                    setFormError(data.error);
                }
                setLoading(false);
                return;
            }

            router.replace("/");
            router.refresh();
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
                    className="auth-card form-card"
                    aria-label="Formulir Onboarding Domisili"
                >
                    <Antennae />

                    <div className="auth-header">
                        <h1>
                            Lengkapi <em>profilmu</em>
                        </h1>
                        <p>
                            Isi data berikut sebelum mulai memakai Careerplace.
                            Domisili dipakai untuk tab Loker Terdekat.
                        </p>
                    </div>

                    <form className="auth-form" onSubmit={handleSubmit} noValidate>
                        <div className="field-group">
                            <label htmlFor="fullName">Nama Lengkap</label>
                            <input
                                id="fullName"
                                type="text"
                                autoComplete="name"
                                placeholder="Contoh: Raka Mahendra"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                className="field-input"
                            />
                            {errors.fullName && (
                                <p className="field-error">{errors.fullName}</p>
                            )}
                        </div>

                        <div className="form-grid-2">
                            <div className="field-group">
                                <label htmlFor="birthDate">Tanggal Lahir</label>
                                <input
                                    id="birthDate"
                                    type="date"
                                    value={birthDate}
                                    onChange={(e) => setBirthDate(e.target.value)}
                                    className="field-input"
                                />
                                {errors.birthDate && (
                                    <p className="field-error">
                                        {errors.birthDate}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="gender">Jenis Kelamin</label>
                                <select
                                    id="gender"
                                    value={gender}
                                    onChange={(e) => setGender(e.target.value)}
                                    className="field-input"
                                >
                                    <option value="">Pilih...</option>
                                    <option value="male">Laki-laki</option>
                                    <option value="female">Perempuan</option>
                                </select>
                                {errors.gender && (
                                    <p className="field-error">{errors.gender}</p>
                                )}
                            </div>
                        </div>

                        <div className="form-grid-2">
                            <div className="field-group">
                                <label htmlFor="province">Provinsi</label>
                                <input
                                    id="province"
                                    type="text"
                                    placeholder="Contoh: Jawa Timur"
                                    value={province}
                                    onChange={(e) => setProvince(e.target.value)}
                                    className="field-input"
                                />
                                {errors.province && (
                                    <p className="field-error">
                                        {errors.province}
                                    </p>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="city">Kota / Kabupaten</label>
                                <input
                                    id="city"
                                    type="text"
                                    placeholder="Contoh: Surabaya"
                                    value={city}
                                    onChange={(e) => setCity(e.target.value)}
                                    className="field-input"
                                />
                                {errors.city && (
                                    <p className="field-error">{errors.city}</p>
                                )}
                            </div>
                        </div>

                        <div className="field-group">
                            <label htmlFor="phone">No. HP</label>
                            <input
                                id="phone"
                                type="tel"
                                placeholder="081234567890"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                className="field-input"
                            />
                            {errors.phone && (
                                <p className="field-error">{errors.phone}</p>
                            )}
                        </div>

                        <div className="field-group">
                            <div className="flex items-center justify-between gap-2">
                                <label htmlFor="bio">
                                    Biodata / Deskripsi Diri{" "}
                                    <span className="font-normal text-[#71717A]">
                                        (Opsional)
                                    </span>
                                </label>
                                <span
                                    className={`text-xs ${
                                        bio.length > BIO_MAX_LENGTH
                                            ? "font-semibold text-[#C81E1E]"
                                            : "text-[#71717A]"
                                    }`}
                                >
                                    {bio.length}/{BIO_MAX_LENGTH}
                                </span>
                            </div>
                            <textarea
                                id="bio"
                                rows={3}
                                maxLength={BIO_MAX_LENGTH}
                                placeholder="Ceritakan singkat tentang dirimu, pengalaman kerja, atau jadwal shift yang kamu cari..."
                                value={bio}
                                onChange={(e) => setBio(e.target.value)}
                                className="field-input min-h-[88px] resize-y"
                            />
                            <p className="field-hint">
                                Akan ditampilkan di halaman profilmu supaya
                                pemberi kerja lebih mudah mengenalmu.
                            </p>
                            {errors.bio && (
                                <p className="field-error">{errors.bio}</p>
                            )}
                        </div>

                        <div className="field-group">
                            <span className="text-[13.5px] font-semibold text-[#18181B]">
                                Keahlian / Skill{" "}
                                <span className="font-normal text-[#71717A]">
                                    (Opsional, maks. 5)
                                </span>
                            </span>
                            <SkillPicker
                                catalog={skillsCatalog}
                                selectedIds={selectedSkillIds}
                                onChange={setSelectedSkillIds}
                                disabled={loading}
                                loading={loadingSkills}
                                error={errors.skillIds}
                            />
                        </div>

                        {formError && (
                            <p className="form-error" role="alert">
                                {formError}
                            </p>
                        )}

                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary btn-block"
                        >
                            {loading ? "Menyimpan..." : "Simpan dan lanjut"}
                        </button>
                    </form>
                </section>
            </main>
        </div>
    );
}
