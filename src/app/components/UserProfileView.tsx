"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";
import UserProfileMenu from "@/app/components/UserProfileMenu";
import { prepareAvatarFile } from "@/app/lib/images/avatar";
import { formatLongIsoDate, formatShortDate } from "@/app/lib/format";
import type { UserProfileDetails } from "@/app/lib/supabase/profile";
import {
    getUsernameChangeCooldown,
    validateOnboardingProfileInput,
    validateUsernameInput,
} from "@/app/lib/validation/profile";

type UserProfileViewProps = {
    initialProfile: UserProfileDetails | null;
    initialError: string;
    isStaff?: boolean;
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
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none";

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
        <div className="min-h-screen bg-gray-50">
            <header className="border-b border-gray-200 bg-white">
                <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
                    <div className="flex items-center gap-4">
                        <Link
                            href="/"
                            className="text-xl font-bold text-gray-900 hover:text-blue-600"
                        >
                            CareerPlace
                        </Link>
                        <span className="text-gray-300">/</span>
                        <span className="text-sm font-medium text-gray-600">
                            Profil Pengguna
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <Link
                            href="/"
                            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                        >
                            Beranda
                        </Link>
                        <UserProfileMenu
                            username={displayUsername}
                            avatarUrl={profile?.avatarUrl ?? null}
                            isStaff={isStaff}
                        />
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
                {initialError || !profile ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
                        <p className="text-sm text-red-700">
                            {initialError || "Data profil tidak dapat dimuat."}
                        </p>
                        <Link
                            href="/"
                            className="mt-3 inline-block rounded-lg border border-red-300 bg-white px-4 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100"
                        >
                            Kembali ke Beranda
                        </Link>
                    </div>
                ) : (
                    <>
                        {/* Profile Identity Header */}
                        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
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
                                        className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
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
                                        <h1 className="truncate text-2xl font-bold text-gray-900">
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
                                            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
                                        >
                                            Ubah Username
                                        </button>
                                    </div>
                                    <p className="mt-0.5 text-sm text-gray-500">
                                        {profile.fullName || "Nama lengkap belum diisi"}
                                    </p>
                                    {profile.email && (
                                        <p className="mt-1 text-xs text-gray-400">
                                            {profile.email}
                                        </p>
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
                                <p className="mt-3 text-xs text-red-600">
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

                        {/* Onboarding Information Section */}
                        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
                            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                                <div>
                                    <h2 className="text-base font-semibold text-gray-900">
                                        Informasi Pribadi
                                    </h2>
                                    <p className="text-xs text-gray-500">
                                        Data diri yang kamu masukkan saat melengkapi profil.
                                    </p>
                                </div>
                                {!isEditing && (
                                    <button
                                        type="button"
                                        onClick={handleStartEdit}
                                        className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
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
                                        <dt className="text-xs font-medium text-gray-500">
                                            Nama Lengkap
                                        </dt>
                                        <dd className="mt-1 text-sm text-gray-900">
                                            {profile.fullName || "-"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-gray-500">
                                            Tanggal Lahir
                                        </dt>
                                        <dd className="mt-1 text-sm text-gray-900">
                                            {formatLongIsoDate(profile.birthDate)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-gray-500">
                                            Jenis Kelamin
                                        </dt>
                                        <dd className="mt-1 text-sm text-gray-900">
                                            {formatGenderLabel(profile.gender)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-gray-500">
                                            No. HP
                                        </dt>
                                        <dd className="mt-1 text-sm text-gray-900">
                                            {profile.phone || "-"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-gray-500">
                                            Provinsi
                                        </dt>
                                        <dd className="mt-1 text-sm text-gray-900">
                                            {profile.province || "-"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-gray-500">
                                            Kota/Kabupaten
                                        </dt>
                                        <dd className="mt-1 text-sm text-gray-900">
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
                                                className="text-sm font-medium text-gray-700"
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
                                                <p className="text-xs text-red-600">
                                                    {fieldErrors.fullName}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-birthDate"
                                                className="text-sm font-medium text-gray-700"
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
                                                <p className="text-xs text-red-600">
                                                    {fieldErrors.birthDate}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-gender"
                                                className="text-sm font-medium text-gray-700"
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
                                                <p className="text-xs text-red-600">
                                                    {fieldErrors.gender}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-province"
                                                className="text-sm font-medium text-gray-700"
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
                                                <p className="text-xs text-red-600">
                                                    {fieldErrors.province}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1">
                                            <label
                                                htmlFor="profile-city"
                                                className="text-sm font-medium text-gray-700"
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
                                                <p className="text-xs text-red-600">
                                                    {fieldErrors.city}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1 sm:col-span-2">
                                            <label
                                                htmlFor="profile-phone"
                                                className="text-sm font-medium text-gray-700"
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
                                                <p className="text-xs text-red-600">
                                                    {fieldErrors.phone}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {formError && (
                                        <p className="text-sm text-red-600">
                                            {formError}
                                        </p>
                                    )}

                                    <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                                        <button
                                            type="button"
                                            onClick={handleCancelEdit}
                                            disabled={saving}
                                            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={saving}
                                            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                                        >
                                            {saving
                                                ? "Menyimpan..."
                                                : "Simpan Perubahan"}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </section>

                        {/* KTP Verification Section (UI-only placeholder) */}
                        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
                                <div>
                                    <h2 className="text-base font-semibold text-gray-900">
                                        Verifikasi KTP
                                    </h2>
                                    <p className="mt-0.5 text-xs text-gray-500">
                                        Verifikasi identitas dengan KTP untuk meningkatkan kepercayaan akunmu di CareerPlace.
                                    </p>
                                </div>
                                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                                    Belum Terverifikasi
                                </span>
                            </div>

                            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Status Saat Ini
                                    </dt>
                                    <dd className="mt-1 text-sm text-gray-900">
                                        Belum Terverifikasi
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-gray-500">
                                        Dokumen KTP
                                    </dt>
                                    <dd className="mt-1 text-sm text-gray-500">
                                        Belum diunggah
                                    </dd>
                                </div>
                            </dl>

                            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-3">
                                <p className="text-xs text-gray-500">
                                    Fitur pengunggahan dan verifikasi KTP belum tersedia saat ini.
                                </p>
                                <button
                                    type="button"
                                    disabled
                                    className="cursor-not-allowed rounded-lg bg-gray-200 px-3.5 py-2 text-xs font-medium text-gray-500"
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
                    <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-xl">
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
                                            className="text-base font-semibold text-gray-900"
                                        >
                                            Ubah Username
                                        </h3>
                                        <p className="mt-1 text-xs text-gray-500">
                                            Username hanya dapat diubah 1 kali setiap 2 minggu.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleCloseUsernameModal}
                                        className="text-xs text-gray-500 hover:text-gray-700"
                                    >
                                        Tutup
                                    </button>
                                </div>

                                <div className="space-y-1">
                                    <label
                                        htmlFor="new-username"
                                        className="text-xs font-medium text-gray-700"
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
                                    <p className="text-[11px] text-gray-500">
                                        3–30 karakter: huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).
                                    </p>
                                </div>

                                {usernameError && (
                                    <p className="text-xs text-red-600">
                                        {usernameError}
                                    </p>
                                )}

                                <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
                                    <button
                                        type="button"
                                        onClick={handleCloseUsernameModal}
                                        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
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
                                        className="text-base font-semibold text-gray-900"
                                    >
                                        Konfirmasi Perubahan Username
                                    </h3>
                                    <p className="mt-2 text-sm text-gray-700">
                                        Apakah kamu yakin ingin mengubah username dari{" "}
                                        <span className="font-semibold text-gray-900">
                                            {profile.username}
                                        </span>{" "}
                                        menjadi{" "}
                                        <span className="font-semibold text-blue-700">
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
                                    <p className="text-xs text-red-600">
                                        {usernameError}
                                    </p>
                                )}

                                <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
                                    <button
                                        type="button"
                                        disabled={savingUsername}
                                        onClick={() => {
                                            setUsernameError("");
                                            setUsernameModalStep("input");
                                        }}
                                        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                                    >
                                        Kembali
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingUsername}
                                        onClick={handleConfirmUsernameChange}
                                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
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
