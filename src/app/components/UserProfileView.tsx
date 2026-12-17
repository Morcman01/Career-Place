"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLogo from "@/app/components/BrandLogo";
import SkillPicker from "@/app/components/SkillPicker";
import UserAvatar from "@/app/components/UserAvatar";
import UserProfileMenu from "@/app/components/UserProfileMenu";
import { prepareAvatarFile } from "@/app/lib/images/avatar";
import { formatLongIsoDate, formatShortDate } from "@/app/lib/format";
import { MAX_USER_SKILLS, type SkillItem } from "@/app/lib/skills/constants";
import type { UserProfileDetails } from "@/app/lib/supabase/profile";
import {
    BIO_MAX_LENGTH,
    getUsernameChangeCooldown,
    validateBioInput,
    validateOnboardingProfileInput,
    validateUsernameInput,
} from "@/app/lib/validation/profile";

type UserProfileViewProps = {
    initialProfile: UserProfileDetails | null;
    initialError: string;
    isStaff?: boolean;
    skillsCatalog?: SkillItem[];
};

type ProfileFormState = {
    fullName: string;
    birthDate: string;
    gender: "male" | "female" | "";
    province: string;
    city: string;
    phone: string;
};

const inputClass =
    "w-full rounded-lg border border-[#D6CFC9] bg-white px-3 py-2 text-sm text-[#18181B] focus:border-[#C81E1E] focus:outline-none";

function formatGenderLabel(gender: "male" | "female" | ""): string {
    if (gender === "male") return "Laki-laki";
    if (gender === "female") return "Perempuan";
    return "-";
}

function toFormState(profile: UserProfileDetails | null): ProfileFormState {
    return {
        fullName: profile?.fullName ?? "",
        birthDate: profile?.birthDate ?? "",
        gender: profile?.gender ?? "",
        province: profile?.province ?? "",
        city: profile?.city ?? "",
        phone: profile?.phone ?? "",
    };
}

export default function UserProfileView({
    initialProfile,
    initialError,
    isStaff = false,
    skillsCatalog = [],
}: UserProfileViewProps) {
    const router = useRouter();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [profile, setProfile] = useState<UserProfileDetails | null>(
        initialProfile
    );
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [avatarError, setAvatarError] = useState("");
    const [avatarSuccess, setAvatarSuccess] = useState("");

    // Username change modal state
    const [usernameModalStep, setUsernameModalStep] = useState<
        "closed" | "input" | "confirm"
    >("closed");
    const [usernameDraft, setUsernameDraft] = useState("");
    const [usernameError, setUsernameError] = useState("");
    const [usernameSuccess, setUsernameSuccess] = useState("");
    const [savingUsername, setSavingUsername] = useState(false);

    const [isEditing, setIsEditing] = useState(false);
    const [form, setForm] = useState<ProfileFormState>(() =>
        toFormState(initialProfile)
    );
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");
    const [saving, setSaving] = useState(false);

    // Bio edit state
    const [isEditingBio, setIsEditingBio] = useState(false);
    const [bioDraft, setBioDraft] = useState(() => initialProfile?.bio ?? "");
    const [savingBio, setSavingBio] = useState(false);
    const [bioError, setBioError] = useState("");
    const [bioSuccess, setBioSuccess] = useState("");

    function handleStartEditBio() {
        setBioDraft(profile?.bio ?? "");
        setBioError("");
        setBioSuccess("");
        setIsEditingBio(true);
    }

    function handleCancelEditBio() {
        setBioDraft(profile?.bio ?? "");
        setBioError("");
        setIsEditingBio(false);
    }

    async function handleSaveBio(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (savingBio) return;
        setBioError("");
        setBioSuccess("");

        const validation = validateBioInput(bioDraft);
        if (!validation.ok) {
            setBioError(validation.error);
            return;
        }

        setSavingBio(true);
        try {
            const res = await fetch("/api/profile/bio", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ bio: validation.bio }),
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setBioError(data.error ?? "Gagal menyimpan biodata.");
                setSavingBio(false);
                return;
            }

            const savedBio =
                typeof data.bio === "string" ? data.bio : validation.bio;
            setProfile((prev) => (prev ? { ...prev, bio: savedBio } : prev));
            setBioDraft(savedBio);
            setIsEditingBio(false);
            setBioSuccess("Biodata berhasil diperbarui.");
            setSavingBio(false);
            router.refresh();
        } catch {
            setBioError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSavingBio(false);
        }
    }

    // Skills edit state
    const [isEditingSkills, setIsEditingSkills] = useState(false);
    const [skillDraftIds, setSkillDraftIds] = useState<number[]>(() =>
        (initialProfile?.skills ?? []).map((s) => s.id)
    );
    const [savingSkills, setSavingSkills] = useState(false);
    const [skillsError, setSkillsError] = useState("");
    const [skillsSuccess, setSkillsSuccess] = useState("");

    function handleStartEditSkills() {
        setSkillDraftIds((profile?.skills ?? []).map((s) => s.id));
        setSkillsError("");
        setSkillsSuccess("");
        setIsEditingSkills(true);
    }

    function handleCancelEditSkills() {
        setSkillDraftIds((profile?.skills ?? []).map((s) => s.id));
        setSkillsError("");
        setIsEditingSkills(false);
    }

    async function handleSaveSkills() {
        if (savingSkills) return;
        setSkillsError("");
        setSkillsSuccess("");
        setSavingSkills(true);

        try {
            const res = await fetch("/api/profile/skills", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ skillIds: skillDraftIds }),
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setSkillsError(data.error ?? "Gagal menyimpan keahlian.");
                setSavingSkills(false);
                return;
            }

            const nextSkills: SkillItem[] = Array.isArray(data.skills)
                ? data.skills
                : [];
            setProfile((prev) => (prev ? { ...prev, skills: nextSkills } : prev));
            setSkillDraftIds(nextSkills.map((s) => s.id));
            setIsEditingSkills(false);
            setSkillsSuccess("Daftar keahlian berhasil diperbarui.");
            setSavingSkills(false);
            router.refresh();
        } catch {
            setSkillsError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSavingSkills(false);
        }
    }

    function handleStartEdit() {
        setForm(toFormState(profile));
        setFieldErrors({});
        setFormError("");
        setSuccessMessage("");
        setIsEditing(true);
    }

    function handleCancelEdit() {
        setForm(toFormState(profile));
        setFieldErrors({});
        setFormError("");
        setIsEditing(false);
    }

    const usernameCooldown = getUsernameChangeCooldown(
        profile?.usernameChangedAt
    );

    function handleOpenUsernameModal() {
        if (!profile || !usernameCooldown.canChange) return;
        setUsernameDraft(profile.username);
        setUsernameError("");
        setUsernameSuccess("");
        setUsernameModalStep("input");
    }

    function handleCloseUsernameModal() {
        if (savingUsername) return;
        setUsernameModalStep("closed");
        setUsernameError("");
    }

    function handleContinueUsernameConfirm(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        setUsernameError("");

        const validation = validateUsernameInput(usernameDraft);
        if (!validation.ok) {
            setUsernameError(validation.error);
            return;
        }
        if (profile && validation.username === profile.username) {
            setUsernameError(
                "Username baru harus berbeda dari username saat ini."
            );
            return;
        }
        setUsernameDraft(validation.username);
        setUsernameModalStep("confirm");
    }

    async function handleConfirmUsernameChange() {
        if (savingUsername) return;
        setUsernameError("");
        setSavingUsername(true);

        try {
            const res = await fetch("/api/profile/username", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: usernameDraft }),
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setUsernameError(data.error ?? "Gagal mengubah username.");
                setSavingUsername(false);
                if (res.status === 409 || res.status === 400) {
                    setUsernameModalStep("input");
                }
                return;
            }

            setProfile((prev) =>
                prev
                    ? {
                          ...prev,
                          username: data.username ?? usernameDraft,
                          usernameChangedAt:
                              data.usernameChangedAt ??
                              new Date().toISOString(),
                      }
                    : prev
            );
            setUsernameModalStep("closed");
            setUsernameSuccess("Username berhasil diubah.");
            setSavingUsername(false);
            router.refresh();
        } catch {
            setUsernameError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSavingUsername(false);
        }
    }

    async function handleAvatarChange(ev: ChangeEvent<HTMLInputElement>) {
        const selected = ev.target.files?.[0];
        ev.target.value = "";
        if (!selected || uploadingAvatar) return;

        setAvatarError("");
        setAvatarSuccess("");
        setUploadingAvatar(true);

        try {
            const preparedFile = await prepareAvatarFile(selected);
            const formData = new FormData();
            formData.append("avatar", preparedFile);

            const res = await fetch("/api/profile/avatar", {
                method: "POST",
                body: formData,
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));
            if (!res.ok || typeof data.avatarUrl !== "string") {
                setAvatarError(data.error ?? "Gagal mengubah foto profil.");
                setUploadingAvatar(false);
                return;
            }

            setProfile((prev) =>
                prev ? { ...prev, avatarUrl: data.avatarUrl } : prev
            );
            setAvatarSuccess("Foto profil berhasil diperbarui.");
            setUploadingAvatar(false);
            router.refresh();
        } catch (err) {
            setAvatarError(
                err instanceof Error
                    ? err.message
                    : "Terjadi kesalahan saat mengunggah foto profil."
            );
            setUploadingAvatar(false);
        }
    }

    async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        setFormError("");
        setSuccessMessage("");

        const validation = validateOnboardingProfileInput(form);
        if (!validation.ok) {
            setFieldErrors(validation.fieldErrors);
            return;
        }
        setFieldErrors({});

        setSaving(true);
        try {
            const res = await fetch("/api/profile/me", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(validation.data),
            });

            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                if (data.fieldErrors && typeof data.fieldErrors === "object") {
                    setFieldErrors(data.fieldErrors);
                }
                setFormError(data.error ?? "Gagal menyimpan perubahan profil.");
                setSaving(false);
                return;
            }

            if (data.profile) {
                setProfile(data.profile);
                setForm(toFormState(data.profile));
            } else if (profile) {
                const updated: UserProfileDetails = {
                    ...profile,
                    ...validation.data,
                };
                setProfile(updated);
                setForm(toFormState(updated));
            }

            setIsEditing(false);
            setSuccessMessage("Informasi profil berhasil diperbarui.");
            setSaving(false);
            router.refresh();
        } catch {
            setFormError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSaving(false);
        }
    }

    const displayUsername = profile?.username || "Pengguna";

    return (
        <div className="page-shell">
            <header className="site-header">
                <div className="container nav-wrap">
                    <BrandLogo />

                    <div className="header-actions">
                        <Link href="/" className="back-link">
                            ← Kembali ke Loker
                        </Link>
                        <UserProfileMenu
                            username={displayUsername}
                            avatarUrl={profile?.avatarUrl ?? null}
                            isStaff={isStaff}
                        />
                    </div>
                </div>
            </header>

            <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
                {initialError || !profile ? (
                    <div className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-6 text-center">
                        <p className="text-sm text-[#C81E1E]">
                            {initialError || "Data profil tidak dapat dimuat."}
                        </p>
                        <Link
                            href="/"
                            className="mt-3 inline-block rounded-lg border border-red-300 bg-white px-4 py-1.5 text-sm font-medium text-[#C81E1E] hover:bg-red-100"
                        >
                            Kembali ke Beranda
                        </Link>
                    </div>
                ) : (
                    <>
                        {/* Profile Identity Header */}
                        <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
                                <div className="relative inline-block shrink-0">
                                    <UserAvatar
                                        name={profile.fullName || profile.username}
                                        avatarUrl={profile.avatarUrl}
                                        size="lg"
                                    />
                                    {uploadingAvatar && (
                                        <div
                                            aria-label="Mengunggah foto profil"
                                            className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40"
                                        >
                                            <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                        </div>
                                    )}
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        onChange={handleAvatarChange}
                                        className="hidden"
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            fileInputRef.current?.click()
                                        }
                                        disabled={uploadingAvatar}
                                        title="Ubah foto profil"
                                        aria-label="Ubah foto profil"
                                        className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#C81E1E] text-white shadow-sm transition hover:bg-[#A31616] disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        <svg
                                            className="h-3.5 w-3.5"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            stroke="currentColor"
                                            strokeWidth={2}
                                            aria-hidden="true"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                d="M3 9a2 2 0 012-2h2l1.5-2h7L17 7h2a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
                                            />
                                            <circle cx="12" cy="13" r="3" />
                                        </svg>
                                    </button>
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
                                        <h1 className="truncate text-2xl font-bold text-[#18181B]">
                                            {profile.username}
                                        </h1>
                                        <button
                                            type="button"
                                            onClick={handleOpenUsernameModal}
                                            disabled={!usernameCooldown.canChange}
                                            title={
                                                usernameCooldown.canChange
                                                    ? "Ubah username"
                                                    : `Dapat diubah kembali pada ${formatShortDate(usernameCooldown.nextAllowedAt)}`
                                            }
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-2.5 py-1 text-xs font-medium text-[#52525B] transition hover:bg-[#FAF9F7] disabled:cursor-not-allowed disabled:bg-[#F4F2EE] disabled:text-[#71717A]"
                                        >
                                            Ubah Username
                                        </button>
                                    </div>
                                    <p className="mt-0.5 text-sm text-[#71717A]">
                                        {profile.fullName || "Nama lengkap belum diisi"}
                                    </p>
                                    {profile.email && (
                                        <p className="mt-1 text-xs text-[#71717A]">
                                            {profile.email}
                                        </p>
                                    )}
                                    {profile.bio && (
                                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#3F3F46]">
                                            {profile.bio}
                                        </p>
                                    )}
                                    {profile.skills.length > 0 && (
                                        <div
                                            className="mt-2.5 flex flex-wrap justify-center gap-1.5 sm:justify-start"
                                            aria-label="Keahlian pengguna"
                                        >
                                            {profile.skills.map((skill) => (
                                                <span
                                                    key={skill.id}
                                                    className="inline-flex items-center rounded-full border border-[rgba(200,30,30,0.22)] bg-[#FDF2F2] px-2.5 py-0.5 text-[11px] font-medium text-[#C81E1E]"
                                                >
                                                    {skill.name}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                    {!usernameCooldown.canChange && (
                                        <p className="mt-1.5 text-xs text-amber-700">
                                            Username dapat diubah kembali pada{" "}
                                            {formatShortDate(
                                                usernameCooldown.nextAllowedAt
                                            )}{" "}
                                            ({usernameCooldown.remainingDays}{" "}
                                            hari lagi).
                                        </p>
                                    )}
                                </div>
                            </div>

                            {avatarError && (
                                <p className="mt-3 text-xs text-[#C81E1E]">
                                    {avatarError}
                                </p>
                            )}
                            {avatarSuccess && (
                                <p className="mt-3 text-xs text-green-600">
                                    {avatarSuccess}
                                </p>
                            )}
                            {usernameSuccess && (
                                <p className="mt-3 text-xs text-green-600">
                                    {usernameSuccess}
                                </p>
                            )}
                        </section>

                        {/* Bio / Self-Description Section */}
                        <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2DE] pb-4">
                                <div>
                                    <h2 className="text-base font-semibold text-[#18181B]">
                                        Biodata / Deskripsi Diri
                                    </h2>
                                    <p className="text-xs text-[#71717A]">
                                        Perkenalan singkat yang ditampilkan di
                                        halaman profilmu untuk pemberi kerja.
                                    </p>
                                </div>
                                {!isEditingBio && (
                                    <button
                                        type="button"
                                        onClick={handleStartEditBio}
                                        className="rounded-lg border border-[#D6CFC9] bg-white px-3.5 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                    >
                                        {profile.bio
                                            ? "Ubah Biodata"
                                            : "Tambah Biodata"}
                                    </button>
                                )}
                            </div>

                            {bioSuccess && (
                                <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm text-green-700">
                                    {bioSuccess}
                                </div>
                            )}

                            {!isEditingBio ? (
                                profile.bio ? (
                                    <p className="whitespace-pre-line text-sm leading-relaxed text-[#3F3F46]">
                                        {profile.bio}
                                    </p>
                                ) : (
                                    <p className="text-sm text-[#71717A]">
                                        Belum ada biodata. Tambahkan deskripsi
                                        singkat tentang pengalaman, minat, atau
                                        ketersediaan kerjamu.
                                    </p>
                                )
                            ) : (
                                <form
                                    onSubmit={handleSaveBio}
                                    noValidate
                                    className="space-y-3"
                                >
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <label
                                                htmlFor="profile-bio"
                                                className="text-sm font-medium text-[#52525B]"
                                            >
                                                Tentang dirimu
                                            </label>
                                            <span
                                                className={`text-xs ${
                                                    bioDraft.length >
                                                    BIO_MAX_LENGTH
                                                        ? "font-semibold text-[#C81E1E]"
                                                        : "text-[#71717A]"
                                                }`}
                                            >
                                                {bioDraft.length}/
                                                {BIO_MAX_LENGTH}
                                            </span>
                                        </div>
                                        <textarea
                                            id="profile-bio"
                                            rows={4}
                                            maxLength={BIO_MAX_LENGTH}
                                            value={bioDraft}
                                            onChange={(e) =>
                                                setBioDraft(e.target.value)
                                            }
                                            placeholder="Ceritakan singkat tentang dirimu, pengalaman kerja, atau jadwal shift yang kamu cari..."
                                            className={`${inputClass} min-h-[104px] resize-y`}
                                        />
                                        <p className="text-xs text-[#71717A]">
                                            Kosongkan lalu simpan jika ingin
                                            menghapus biodata.
                                        </p>
                                    </div>

                                    {bioError && (
                                        <p
                                            className="text-xs text-[#C81E1E]"
                                            role="alert"
                                        >
                                            {bioError}
                                        </p>
                                    )}

                                    <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-4">
                                        <button
                                            type="button"
                                            onClick={handleCancelEditBio}
                                            disabled={savingBio}
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={savingBio}
                                            className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                                        >
                                            {savingBio
                                                ? "Menyimpan..."
                                                : "Simpan Biodata"}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </section>

                        {/* Onboarding Information Section */}
                        <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2DE] pb-4">
                                <div>
                                    <h2 className="text-base font-semibold text-[#18181B]">
                                        Informasi Pribadi
                                    </h2>
                                    <p className="text-xs text-[#71717A]">
                                        Data diri yang kamu masukkan saat melengkapi profil.
                                    </p>
                                </div>
                                {!isEditing && (
                                    <button
                                        type="button"
                                        onClick={handleStartEdit}
                                        className="rounded-lg border border-[#D6CFC9] bg-white px-3.5 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                    >
                                        Ubah Informasi
                                    </button>
                                )}
                            </div>

                            {successMessage && (
                                <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm text-green-700">
                                    {successMessage}
                                </div>
                            )}

                            {!isEditing ? (
                                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div>
                                        <dt className="text-xs font-medium text-[#71717A]">
                                            Nama Lengkap
                                        </dt>
                                        <dd className="mt-1 text-sm text-[#18181B]">
                                            {profile.fullName || "-"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-[#71717A]">
                                            Tanggal Lahir
                                        </dt>
                                        <dd className="mt-1 text-sm text-[#18181B]">
                                            {formatLongIsoDate(profile.birthDate)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-[#71717A]">
                                            Jenis Kelamin
                                        </dt>
                                        <dd className="mt-1 text-sm text-[#18181B]">
                                            {formatGenderLabel(profile.gender)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-[#71717A]">
                                            No. HP
                                        </dt>
                                        <dd className="mt-1 text-sm text-[#18181B]">
                                            {profile.phone || "-"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-[#71717A]">
                                            Provinsi
                                        </dt>
                                        <dd className="mt-1 text-sm text-[#18181B]">
                                            {profile.province || "-"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-[#71717A]">
                                            Kota/Kabupaten
                                        </dt>
                                        <dd className="mt-1 text-sm text-[#18181B]">
                                            {profile.city || "-"}
                                        </dd>
                                    </div>
                                </dl>
                            ) : (
                                <form
                                    onSubmit={handleSubmit}
                                    noValidate
                                    className="space-y-4"
                                >
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div className="space-y-1 sm:col-span-2">
                                            <label
                                                htmlFor="profile-fullName"
                                                className="text-sm font-medium text-[#52525B]"
                                            >
                                                Nama lengkap
                                            </label>
                                            <input
                                                id="profile-fullName"
                                                type="text"
                                                value={form.fullName}
                                                onChange={(e) =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        fullName: e.target.value,
                                                    }))
                                                }
                                                className={inputClass}
                                            />
                                            {fieldErrors.fullName && (
                                                <p className="text-xs text-[#C81E1E]">
                                                    {fieldErrors.fullName}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-birthDate"
                                                className="text-sm font-medium text-[#52525B]"
                                            >
                                                Tanggal lahir
                                            </label>
                                            <input
                                                id="profile-birthDate"
                                                type="date"
                                                value={form.birthDate}
                                                onChange={(e) =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        birthDate: e.target.value,
                                                    }))
                                                }
                                                className={inputClass}
                                            />
                                            {fieldErrors.birthDate && (
                                                <p className="text-xs text-[#C81E1E]">
                                                    {fieldErrors.birthDate}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-gender"
                                                className="text-sm font-medium text-[#52525B]"
                                            >
                                                Jenis kelamin
                                            </label>
                                            <select
                                                id="profile-gender"
                                                value={form.gender}
                                                onChange={(e) =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        gender: e.target.value as
                                                            | "male"
                                                            | "female"
                                                            | "",
                                                    }))
                                                }
                                                className={inputClass}
                                            >
                                                <option value="">Pilih...</option>
                                                <option value="male">Laki-laki</option>
                                                <option value="female">Perempuan</option>
                                            </select>
                                            {fieldErrors.gender && (
                                                <p className="text-xs text-[#C81E1E]">
                                                    {fieldErrors.gender}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-province"
                                                className="text-sm font-medium text-[#52525B]"
                                            >
                                                Provinsi
                                            </label>
                                            <input
                                                id="profile-province"
                                                type="text"
                                                value={form.province}
                                                onChange={(e) =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        province: e.target.value,
                                                    }))
                                                }
                                                className={inputClass}
                                            />
                                            {fieldErrors.province && (
                                                <p className="text-xs text-[#C81E1E]">
                                                    {fieldErrors.province}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-city"
                                                className="text-sm font-medium text-[#52525B]"
                                            >
                                                Kota/Kabupaten
                                            </label>
                                            <input
                                                id="profile-city"
                                                type="text"
                                                value={form.city}
                                                onChange={(e) =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        city: e.target.value,
                                                    }))
                                                }
                                                className={inputClass}
                                            />
                                            {fieldErrors.city && (
                                                <p className="text-xs text-[#C81E1E]">
                                                    {fieldErrors.city}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1 sm:col-span-2">
                                            <label
                                                htmlFor="profile-phone"
                                                className="text-sm font-medium text-[#52525B]"
                                            >
                                                No. HP
                                            </label>
                                            <input
                                                id="profile-phone"
                                                type="tel"
                                                value={form.phone}
                                                onChange={(e) =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        phone: e.target.value,
                                                    }))
                                                }
                                                placeholder="081234567890"
                                                className={inputClass}
                                            />
                                            {fieldErrors.phone && (
                                                <p className="text-xs text-[#C81E1E]">
                                                    {fieldErrors.phone}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {formError && (
                                        <p className="text-sm text-[#C81E1E]">
                                            {formError}
                                        </p>
                                    )}

                                    <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-4">
                                        <button
                                            type="button"
                                            onClick={handleCancelEdit}
                                            disabled={saving}
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={saving}
                                            className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                                        >
                                            {saving
                                                ? "Menyimpan..."
                                                : "Simpan Perubahan"}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </section>

                        {/* Skills Section */}
                        <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2DE] pb-4">
                                <div>
                                    <h2 className="text-base font-semibold text-[#18181B]">
                                        Keahlian ({profile.skills.length}/
                                        {MAX_USER_SKILLS})
                                    </h2>
                                    <p className="text-xs text-[#71717A]">
                                        Keahlian yang ditampilkan di profilmu
                                        agar pemberi kerja mudah mengenal
                                        kemampuanmu.
                                    </p>
                                </div>
                                {!isEditingSkills && (
                                    <button
                                        type="button"
                                        onClick={handleStartEditSkills}
                                        className="rounded-lg border border-[#D6CFC9] bg-white px-3.5 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                    >
                                        {profile.skills.length > 0
                                            ? "Ubah Keahlian"
                                            : "Tambah Keahlian"}
                                    </button>
                                )}
                            </div>

                            {skillsSuccess && (
                                <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm text-green-700">
                                    {skillsSuccess}
                                </div>
                            )}

                            {!isEditingSkills ? (
                                profile.skills.length === 0 ? (
                                    <p className="text-sm text-[#71717A]">
                                        Belum ada keahlian yang dipilih. Kamu
                                        bisa menambahkan hingga{" "}
                                        {MAX_USER_SKILLS} keahlian.
                                    </p>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {profile.skills.map((skill) => (
                                            <span
                                                key={skill.id}
                                                title={skill.category}
                                                className="inline-flex items-center rounded-full border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-1 text-xs font-medium text-[#C81E1E]"
                                            >
                                                {skill.name}
                                            </span>
                                        ))}
                                    </div>
                                )
                            ) : (
                                <div className="space-y-4">
                                    <SkillPicker
                                        catalog={skillsCatalog}
                                        selectedIds={skillDraftIds}
                                        onChange={setSkillDraftIds}
                                        disabled={savingSkills}
                                        error={skillsError}
                                    />
                                    <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-4">
                                        <button
                                            type="button"
                                            onClick={handleCancelEditSkills}
                                            disabled={savingSkills}
                                            className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleSaveSkills}
                                            disabled={savingSkills}
                                            className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                                        >
                                            {savingSkills
                                                ? "Menyimpan..."
                                                : "Simpan Keahlian"}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </section>

                        {/* KTP Verification Section (UI-only placeholder) */}
                        <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E2DE] pb-4">
                                <div>
                                    <h2 className="text-base font-semibold text-[#18181B]">
                                        Verifikasi KTP
                                    </h2>
                                    <p className="mt-0.5 text-xs text-[#71717A]">
                                        Verifikasi identitas dengan KTP untuk meningkatkan kepercayaan akunmu di CareerPlace.
                                    </p>
                                </div>
                                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                                    Belum Terverifikasi
                                </span>
                            </div>

                            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Status Saat Ini
                                    </dt>
                                    <dd className="mt-1 text-sm text-[#18181B]">
                                        Belum Terverifikasi
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-[#71717A]">
                                        Dokumen KTP
                                    </dt>
                                    <dd className="mt-1 text-sm text-[#71717A]">
                                        Belum diunggah
                                    </dd>
                                </div>
                            </dl>

                            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[#E7E2DE] bg-[#FAF9F7] px-4 py-3">
                                <p className="text-xs text-[#71717A]">
                                    Fitur pengunggahan dan verifikasi KTP belum tersedia saat ini.
                                </p>
                                <button
                                    type="button"
                                    disabled
                                    className="cursor-not-allowed rounded-lg bg-gray-200 px-3.5 py-2 text-xs font-medium text-[#71717A]"
                                >
                                    Ajukan Verifikasi KTP
                                </button>
                            </div>
                        </section>
                    </>
                )}
            </main>

            {/* Change Username & Confirmation Modal */}
            {usernameModalStep !== "closed" && profile && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="username-modal-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
                >
                    <div className="w-full max-w-md rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-xl">
                        {usernameModalStep === "input" ? (
                            <form
                                onSubmit={handleContinueUsernameConfirm}
                                noValidate
                                className="space-y-4"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <h3
                                            id="username-modal-title"
                                            className="text-base font-semibold text-[#18181B]"
                                        >
                                            Ubah Username
                                        </h3>
                                        <p className="mt-1 text-xs text-[#71717A]">
                                            Username hanya dapat diubah 1 kali setiap 2 minggu.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleCloseUsernameModal}
                                        className="text-xs text-[#71717A] hover:text-[#52525B]"
                                    >
                                        Tutup
                                    </button>
                                </div>

                                <div className="space-y-1">
                                    <label
                                        htmlFor="new-username"
                                        className="text-xs font-medium text-[#52525B]"
                                    >
                                        Username baru
                                    </label>
                                    <input
                                        id="new-username"
                                        type="text"
                                        maxLength={30}
                                        value={usernameDraft}
                                        onChange={(e) =>
                                            setUsernameDraft(e.target.value)
                                        }
                                        placeholder="contoh: budi.santoso"
                                        autoFocus
                                        className={inputClass}
                                    />
                                    <p className="text-[11px] text-[#71717A]">
                                        3–30 karakter: huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).
                                    </p>
                                </div>

                                {usernameError && (
                                    <p className="text-xs text-[#C81E1E]">
                                        {usernameError}
                                    </p>
                                )}

                                <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-3">
                                    <button
                                        type="button"
                                        onClick={handleCloseUsernameModal}
                                        className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616]"
                                    >
                                        Lanjutkan
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="space-y-4">
                                <div>
                                    <h3
                                        id="username-modal-title"
                                        className="text-base font-semibold text-[#18181B]"
                                    >
                                        Konfirmasi Perubahan Username
                                    </h3>
                                    <p className="mt-2 text-sm text-[#52525B]">
                                        Apakah kamu yakin ingin mengubah username dari{" "}
                                        <span className="font-semibold text-[#18181B]">
                                            {profile.username}
                                        </span>{" "}
                                        menjadi{" "}
                                        <span className="font-semibold text-[#C81E1E]">
                                            {usernameDraft}
                                        </span>
                                        ?
                                    </p>
                                </div>

                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                                    Setelah menekan <strong>Ya, Ubah Username</strong>, kamu tidak akan bisa mengganti username lagi selama{" "}
                                    <strong>2 minggu (14 hari)</strong>.
                                </div>

                                {usernameError && (
                                    <p className="text-xs text-[#C81E1E]">
                                        {usernameError}
                                    </p>
                                )}

                                <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-3">
                                    <button
                                        type="button"
                                        disabled={savingUsername}
                                        onClick={() => {
                                            setUsernameError("");
                                            setUsernameModalStep("input");
                                        }}
                                        className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                                    >
                                        Kembali
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingUsername}
                                        onClick={handleConfirmUsernameChange}
                                        className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                                    >
                                        {savingUsername
                                            ? "Menyimpan..."
                                            : "Ya, Ubah Username"}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
