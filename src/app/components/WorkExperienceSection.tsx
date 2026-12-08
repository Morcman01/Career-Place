"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";
import ReviewModal, {
    StarDisplay,
    type ReviewModalTarget,
} from "@/app/components/ReviewModal";
import { getJobTypeLabel } from "@/app/lib/jobs/constants";
import { formatSalaryRange, formatShortDate } from "@/app/lib/format";
import {
    getPublicProfileDisplayName,
    type AcceptedJobExperienceItem,
    type PersonalCvInfo,
} from "@/app/lib/dashboard/types";

export default function WorkExperienceSection() {
    const router = useRouter();
    const cvInputRef = useRef<HTMLInputElement>(null);

    const [reloadCounter, setReloadCounter] = useState(0);
    const [loadedKey, setLoadedKey] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [migrationWarning, setMigrationWarning] = useState("");
    const [cv, setCv] = useState<PersonalCvInfo>({
        hasCv: false,
        filename: null,
        updatedAt: null,
        downloadUrl: null,
    });
    const [experiences, setExperiences] = useState<AcceptedJobExperienceItem[]>(
        []
    );

    const loading = loadedKey !== reloadCounter;

    const [cvUploading, setCvUploading] = useState(false);
    const [cvDeleting, setCvDeleting] = useState(false);
    const [cvMessage, setCvMessage] = useState("");
    const [cvError, setCvError] = useState("");

    const [reviewTarget, setReviewTarget] = useState<ReviewModalTarget | null>(
        null
    );

    useEffect(() => {
        const controller = new AbortController();
        fetch("/api/work-experience", { signal: controller.signal })
            .then(async (res) => {
                if (res.status === 401) {
                    router.replace("/login");
                    return;
                }
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    setError(data.error ?? "Gagal memuat pengalaman kerja.");
                    setLoadedKey(reloadCounter);
                    return;
                }
                setError("");
                if (data.cv) setCv(data.cv);
                setExperiences(
                    Array.isArray(data.experiences) ? data.experiences : []
                );
                setMigrationWarning(
                    typeof data.migrationWarning === "string"
                        ? data.migrationWarning
                        : ""
                );
                setLoadedKey(reloadCounter);
            })
            .catch((err) => {
                if (err instanceof DOMException && err.name === "AbortError") {
                    return;
                }
                setError(
                    "Terjadi kesalahan jaringan saat memuat pengalaman kerja."
                );
                setLoadedKey(reloadCounter);
            });

        return () => controller.abort();
    }, [reloadCounter, router]);

    async function handleCvSelect(ev: ChangeEvent<HTMLInputElement>) {
        const file = ev.target.files?.[0];
        ev.target.value = "";
        if (!file || cvUploading) return;

        setCvError("");
        setCvMessage("");

        if (
            file.type !== "application/pdf" &&
            !file.name.toLowerCase().endsWith(".pdf")
        ) {
            setCvError("CV harus berformat PDF (.pdf).");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setCvError("Ukuran file CV maksimal 5 MB.");
            return;
        }

        setCvUploading(true);
        try {
            const formData = new FormData();
            formData.append("cv", file);

            const res = await fetch("/api/profile/cv", {
                method: "POST",
                body: formData,
            });
            if (res.status === 401) {
                router.replace("/login");
                return;
            }

            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.cv) {
                setCvError(data.error ?? "Gagal mengunggah CV.");
                setCvUploading(false);
                return;
            }

            setCv(data.cv);
            setCvMessage("CV berhasil disimpan.");
            setCvUploading(false);
        } catch {
            setCvError("Terjadi kesalahan jaringan saat mengunggah CV.");
            setCvUploading(false);
        }
    }

    async function handleDeleteCv() {
        if (cvDeleting) return;
        setCvError("");
        setCvMessage("");
        setCvDeleting(true);
        try {
            const res = await fetch("/api/profile/cv", { method: "DELETE" });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setCvError(data.error ?? "Gagal menghapus CV.");
                setCvDeleting(false);
                return;
            }
            setCv({
                hasCv: false,
                filename: null,
                updatedAt: null,
                downloadUrl: null,
            });
            setCvMessage("CV berhasil dihapus.");
            setCvDeleting(false);
        } catch {
            setCvError("Terjadi kesalahan jaringan saat menghapus CV.");
            setCvDeleting(false);
        }
    }

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-[#18181B]">
                    Pengalaman Kerja-Ku
                </h2>
                <p className="mt-0.5 text-sm text-[#52525B]">
                    Kelola CV PDF pribadimu dan lihat riwayat pekerjaan yang sudah diterima.
                </p>
            </div>

            {migrationWarning && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                    {migrationWarning}
                </div>
            )}

            {loading ? (
                <div className="space-y-4">
                    <div className="h-32 animate-pulse rounded-xl border border-[#E7E2DE] bg-white" />
                    <div className="h-44 animate-pulse rounded-xl border border-[#E7E2DE] bg-white" />
                </div>
            ) : error ? (
                <div className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-6 text-center">
                    <p className="text-sm text-[#C81E1E]">{error}</p>
                    <button
                        type="button"
                        onClick={() => setReloadCounter((prev) => prev + 1)}
                        className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-1.5 text-sm font-medium text-[#C81E1E] hover:bg-red-100"
                    >
                        Coba Lagi
                    </button>
                </div>
            ) : (
                <>
                    {/* Bagian 1: CV-Ku (PDF) */}
                    <section className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2DE] pb-3">
                            <div>
                                <h3 className="text-base font-semibold text-[#18181B]">
                                    CV-Ku (PDF)
                                </h3>
                                <p className="text-xs text-[#71717A]">
                                    Opsional • Format PDF maksimal 5 MB.
                                </p>
                            </div>
                            <input
                                ref={cvInputRef}
                                type="file"
                                accept="application/pdf,.pdf"
                                onChange={handleCvSelect}
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={() => cvInputRef.current?.click()}
                                disabled={cvUploading}
                                className="rounded-lg bg-[#C81E1E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                            >
                                {cvUploading
                                    ? "Mengunggah..."
                                    : cv.hasCv
                                      ? "Ganti CV (PDF)"
                                      : "Tambah CV (PDF)"}
                            </button>
                        </div>

                        <div className="mt-4">
                            {!cv.hasCv ? (
                                <div className="rounded-lg border border-dashed border-[#D6CFC9] bg-[#FAF9F7] p-5 text-center">
                                    <p className="text-sm text-[#52525B]">
                                        Kamu belum menambahkan CV. Tambahkan CV untuk meningkatkan nilai profile!
                                    </p>
                                </div>
                            ) : (
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E2DE] bg-[#FAF9F7] p-4">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-xs font-bold text-[#C81E1E]">
                                            PDF
                                        </span>
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium text-[#18181B]">
                                                {cv.filename || "CV.pdf"}
                                            </p>
                                            <p className="text-xs text-[#71717A]">
                                                Diperbarui {formatShortDate(cv.updatedAt)}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {cv.downloadUrl && (
                                            <a
                                                href={cv.downloadUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="rounded-lg border border-[#D6CFC9] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#F4F2EE]"
                                            >
                                                Lihat PDF
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            onClick={handleDeleteCv}
                                            disabled={cvDeleting}
                                            className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-white px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FDF2F2] disabled:opacity-60"
                                        >
                                            {cvDeleting ? "Menghapus..." : "Hapus"}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {cvError && (
                                <p className="mt-2.5 text-xs text-[#C81E1E]">
                                    {cvError}
                                </p>
                            )}
                            {cvMessage && (
                                <p className="mt-2.5 text-xs text-green-600">
                                    {cvMessage}
                                </p>
                            )}
                        </div>
                    </section>

                    {/* Bagian 2: Pekerjaan yang Diterima */}
                    <section className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm">
                        <div className="mb-4 flex items-center justify-between border-b border-[#E7E2DE] pb-3">
                            <div>
                                <h3 className="text-base font-semibold text-[#18181B]">
                                    Pekerjaan Diterima
                                </h3>
                                <p className="text-xs text-[#71717A]">
                                    Daftar lowongan yang sudah kamu lamar dan diterima oleh pembuat loker.
                                </p>
                            </div>
                            <span className="rounded-full bg-[#F4F2EE] px-2.5 py-0.5 text-xs font-medium text-[#52525B]">
                                {experiences.length} pekerjaan
                            </span>
                        </div>

                        {experiences.length === 0 ? (
                            <div className="rounded-lg border border-[#E7E2DE] bg-[#FAF9F7] p-6 text-center">
                                <p className="text-sm font-medium text-[#18181B]">
                                    Belum ada riwayat pekerjaan diterima
                                </p>
                                <p className="mt-1 text-xs text-[#71717A]">
                                    Saat pemberi kerja menerima lamaranmu dan menutup loker, riwayat pekerjaan akan tercatat otomatis di sini.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {experiences.map((exp) => {
                                    const employerName =
                                        getPublicProfileDisplayName(exp.employer);
                                    return (
                                        <article
                                            key={exp.applicationId}
                                            className="rounded-xl border border-[#E7E2DE] p-4"
                                        >
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div>
                                                    <h4 className="text-base font-semibold text-[#18181B]">
                                                        {exp.title}
                                                    </h4>
                                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                                                        {exp.category && (
                                                            <span className="rounded bg-[#FDF2F2] px-2 py-0.5 font-medium text-[#C81E1E]">
                                                                {exp.category.name}
                                                            </span>
                                                        )}
                                                        <span className="rounded bg-[#F4F2EE] px-2 py-0.5 font-medium text-[#52525B]">
                                                            {getJobTypeLabel(
                                                                exp.jobType
                                                            )}
                                                        </span>
                                                        <span className="text-[#71717A]">
                                                            {exp.city},{" "}
                                                            {exp.province}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                                        Diterima
                                                    </span>
                                                    <span
                                                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                                            exp.jobStatus ===
                                                            "closed"
                                                                ? "bg-gray-200 text-[#52525B]"
                                                                : "bg-[#FDF2F2] text-[#C81E1E]"
                                                        }`}
                                                    >
                                                        Loker{" "}
                                                        {exp.jobStatus ===
                                                        "closed"
                                                            ? "Tertutup"
                                                            : "Terbuka"}
                                                    </span>
                                                </div>
                                            </div>

                                            <p className="mt-2 text-sm font-medium text-[#18181B]">
                                                {formatSalaryRange(
                                                    exp.salaryMin,
                                                    exp.salaryMax,
                                                    exp.salaryPeriod
                                                )}
                                            </p>
                                            <p className="mt-1 text-xs text-[#52525B]">
                                                {exp.description}
                                            </p>

                                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E7E2DE] pt-3">
                                                <div className="flex items-center gap-2.5">
                                                    <UserAvatar
                                                        name={employerName}
                                                        avatarUrl={
                                                            exp.employer
                                                                ?.avatar_url ??
                                                            null
                                                        }
                                                        size="sm"
                                                    />
                                                    <div className="text-xs">
                                                        <p className="font-medium text-[#18181B]">
                                                            Pemberi kerja:{" "}
                                                            {employerName}
                                                        </p>
                                                        <p className="text-[#71717A]">
                                                            Diterima{" "}
                                                            {formatShortDate(
                                                                exp.acceptedAt
                                                            )}
                                                        </p>
                                                    </div>
                                                </div>

                                                {exp.myReview ? (
                                                    <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                                                        <span>Sudah dinilai:</span>
                                                        <StarDisplay
                                                            rating={
                                                                exp.myReview
                                                                    .rating
                                                            }
                                                        />
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setReviewTarget({
                                                                applicationId:
                                                                    exp.applicationId,
                                                                jobTitle:
                                                                    exp.title,
                                                                targetName:
                                                                    employerName,
                                                                revieweeRole:
                                                                    "employer",
                                                            })
                                                        }
                                                        className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FCE8E8]"
                                                    >
                                                        Beri Rating Pemberi Kerja
                                                    </button>
                                                )}
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </>
            )}

            <ReviewModal
                target={reviewTarget}
                onClose={() => setReviewTarget(null)}
                onSubmitted={({ applicationId, review }) => {
                    setExperiences((prev) =>
                        prev.map((item) =>
                            item.applicationId === applicationId
                                ? { ...item, myReview: review }
                                : item
                        )
                    );
                }}
            />
        </div>
    );
}
