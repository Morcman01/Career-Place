"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";
import ReviewModal, {
    StarDisplay,
    type ReviewModalTarget,
} from "@/app/components/ReviewModal";
import { formatShortDate } from "@/app/lib/format";
import {
    getPublicProfileDisplayName,
    type EligibleReviewInteraction,
    type UserReviewItem,
    type UserReviewsSummary,
} from "@/app/lib/dashboard/types";

const selectClass =
    "rounded-lg border border-[#D6CFC9] bg-white px-3 py-2 text-xs font-medium text-[#52525B] focus:border-[#C81E1E] focus:outline-none";

const EMPTY_SUMMARY: UserReviewsSummary = {
    averageRating: 0,
    totalReviews: 0,
    asWorkerCount: 0,
    asEmployerCount: 0,
    starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
};

export default function UserRatingsSection() {
    const router = useRouter();

    const [subTab, setSubTab] = useState<"received" | "give">("received");
    const [timeRange, setTimeRange] = useState<"all" | "7d" | "30d" | "1y">(
        "all"
    );
    const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
    const [starsFilter, setStarsFilter] = useState<string>("all");
    const [roleFilter, setRoleFilter] = useState<"all" | "worker" | "employer">(
        "all"
    );

    const [loadedKey, setLoadedKey] = useState("");
    const metaLoadedRef = useRef(false);
    const [error, setError] = useState("");
    const [migrationWarning, setMigrationWarning] = useState("");
    const [reviews, setReviews] = useState<UserReviewItem[]>([]);
    const [summary, setSummary] = useState<UserReviewsSummary>(EMPTY_SUMMARY);
    const [eligibleInteractions, setEligibleInteractions] = useState<
        EligibleReviewInteraction[]
    >([]);
    const [reloadCounter, setReloadCounter] = useState(0);

    const [reviewTarget, setReviewTarget] = useState<ReviewModalTarget | null>(
        null
    );

    const requestKey = `${timeRange}|${sortOrder}|${starsFilter}|${roleFilter}|${reloadCounter}`;
    const loading = loadedKey !== requestKey;

    useEffect(() => {
        const controller = new AbortController();
        const params = new URLSearchParams();
        params.set("timeRange", timeRange);
        params.set("sort", sortOrder);
        if (starsFilter !== "all") params.set("stars", starsFilter);
        if (roleFilter !== "all") params.set("role", roleFilter);
        if (metaLoadedRef.current) params.set("includeMeta", "0");

        fetch(`/api/reviews?${params.toString()}`, {
            signal: controller.signal,
        })
            .then(async (res) => {
                if (res.status === 401) {
                    router.replace("/login");
                    return;
                }
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    setError(data.error ?? "Gagal memuat rating dan ulasan.");
                    setLoadedKey(requestKey);
                    return;
                }
                setError("");
                setReviews(Array.isArray(data.reviews) ? data.reviews : []);
                if (data.summary) {
                    setSummary(data.summary);
                    metaLoadedRef.current = true;
                }
                if (Array.isArray(data.eligibleInteractions)) {
                    setEligibleInteractions(data.eligibleInteractions);
                }
                if (typeof data.migrationWarning === "string") {
                    setMigrationWarning(data.migrationWarning);
                }
                setLoadedKey(requestKey);
            })
            .catch((err) => {
                if (err instanceof DOMException && err.name === "AbortError") {
                    return;
                }
                setError("Terjadi kesalahan jaringan saat memuat ulasan.");
                setLoadedKey(requestKey);
            });

        return () => controller.abort();
    }, [timeRange, sortOrder, starsFilter, roleFilter, requestKey, router]);

    const pendingRatingCount = eligibleInteractions.filter(
        (i) => !i.existingReview
    ).length;

    const hasActiveFilters =
        timeRange !== "all" ||
        sortOrder !== "newest" ||
        starsFilter !== "all" ||
        roleFilter !== "all";

    function handleResetFilters() {
        setTimeRange("all");
        setSortOrder("newest");
        setStarsFilter("all");
        setRoleFilter("all");
    }

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-[#18181B]">
                    Rating dan Ulasan
                </h2>
                <p className="mt-0.5 text-sm text-[#52525B]">
                    Lihat penilaian dari pengguna lain yang pernah berinteraksi denganmu dan berikan rating atas pengalaman kerja sama.
                </p>
            </div>

            {migrationWarning && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                    {migrationWarning}
                </div>
            )}

            {/* Rating Summary Card */}
            <section className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <div className="text-center">
                            <p className="text-3xl font-bold text-[#18181B]">
                                {summary.totalReviews > 0
                                    ? summary.averageRating.toFixed(1)
                                    : "-"}
                            </p>
                            <div className="mt-1">
                                <StarDisplay
                                    rating={summary.averageRating}
                                    size="md"
                                />
                            </div>
                        </div>
                        <div className="border-l border-[#E7E2DE] pl-4 text-xs text-[#52525B] space-y-1">
                            <p className="text-sm font-semibold text-[#18181B]">
                                {summary.totalReviews} Total Ulasan
                            </p>
                            <p>
                                Sebagai Pekerja:{" "}
                                <span className="font-medium text-[#18181B]">
                                    {summary.asWorkerCount}
                                </span>
                            </p>
                            <p>
                                Sebagai Pemberi Kerja:{" "}
                                <span className="font-medium text-[#18181B]">
                                    {summary.asEmployerCount}
                                </span>
                            </p>
                        </div>
                    </div>

                    {/* Sub-tabs: Ulasan Diterima vs Beri Rating */}
                    <div className="inline-flex rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-1">
                        <button
                            type="button"
                            onClick={() => setSubTab("received")}
                            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                                subTab === "received"
                                    ? "bg-[#C81E1E] text-white shadow-sm"
                                    : "text-[#52525B] hover:text-[#18181B]"
                            }`}
                        >
                            Ulasan Diterima ({summary.totalReviews})
                        </button>
                        <button
                            type="button"
                            onClick={() => setSubTab("give")}
                            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                                subTab === "give"
                                    ? "bg-[#C81E1E] text-white shadow-sm"
                                    : "text-[#52525B] hover:text-[#18181B]"
                            }`}
                        >
                            <span>Beri Rating</span>
                            {pendingRatingCount > 0 && (
                                <span
                                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                        subTab === "give"
                                            ? "bg-white/20 text-white"
                                            : "bg-[#C81E1E] text-white"
                                    }`}
                                >
                                    {pendingRatingCount}
                                </span>
                            )}
                        </button>
                    </div>
                </div>
            </section>

            {subTab === "received" ? (
                <section className="space-y-4">
                    {/* Filter Bar: Waktu, Bintang (1-5), Status Review (Pekerja / Pemberi Kerja) */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E2DE] bg-white p-4 shadow-sm">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <select
                                aria-label="Filter rentang waktu"
                                value={timeRange}
                                onChange={(e) =>
                                    setTimeRange(
                                        e.target.value as
                                            | "all"
                                            | "7d"
                                            | "30d"
                                            | "1y"
                                    )
                                }
                                className={selectClass}
                            >
                                <option value="all">Semua Waktu</option>
                                <option value="7d">7 Hari Terakhir</option>
                                <option value="30d">30 Hari Terakhir</option>
                                <option value="1y">1 Tahun Terakhir</option>
                            </select>

                            <select
                                aria-label="Urutkan berdasarkan waktu"
                                value={sortOrder}
                                onChange={(e) =>
                                    setSortOrder(
                                        e.target.value as "newest" | "oldest"
                                    )
                                }
                                className={selectClass}
                            >
                                <option value="newest">Terbaru</option>
                                <option value="oldest">Terlama</option>
                            </select>

                            <select
                                aria-label="Filter jumlah bintang"
                                value={starsFilter}
                                onChange={(e) => setStarsFilter(e.target.value)}
                                className={selectClass}
                            >
                                <option value="all">Semua Bintang</option>
                                <option value="5">5 Bintang</option>
                                <option value="4">4 Bintang</option>
                                <option value="3">3 Bintang</option>
                                <option value="2">2 Bintang</option>
                                <option value="1">1 Bintang</option>
                            </select>

                            <select
                                aria-label="Filter status review"
                                value={roleFilter}
                                onChange={(e) =>
                                    setRoleFilter(
                                        e.target.value as
                                            | "all"
                                            | "worker"
                                            | "employer"
                                    )
                                }
                                className={selectClass}
                            >
                                <option value="all">Semua Status Review</option>
                                <option value="worker">Sebagai Pekerja</option>
                                <option value="employer">
                                    Sebagai Pemberi Kerja
                                </option>
                            </select>
                        </div>

                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={handleResetFilters}
                                className="text-xs font-medium text-[#C81E1E] hover:underline"
                            >
                                Reset Filter
                            </button>
                        )}
                    </div>

                    {loading ? (
                        <div className="space-y-3">
                            <div className="h-28 animate-pulse rounded-xl border border-[#E7E2DE] bg-white" />
                            <div className="h-28 animate-pulse rounded-xl border border-[#E7E2DE] bg-white" />
                        </div>
                    ) : error ? (
                        <div className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-6 text-center">
                            <p className="text-sm text-[#C81E1E]">{error}</p>
                            <button
                                type="button"
                                onClick={() =>
                                    setReloadCounter((prev) => prev + 1)
                                }
                                className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-1.5 text-sm font-medium text-[#C81E1E] hover:bg-red-100"
                            >
                                Coba Lagi
                            </button>
                        </div>
                    ) : reviews.length === 0 ? (
                        <div className="rounded-xl border border-[#E7E2DE] bg-white p-10 text-center">
                            <p className="font-medium text-[#18181B]">
                                {hasActiveFilters
                                    ? "Tidak ada ulasan yang cocok dengan filter"
                                    : "Belum ada ulasan yang diterima"}
                            </p>
                            <p className="mt-1 text-xs text-[#71717A]">
                                {hasActiveFilters
                                    ? "Coba ubah atau reset filter waktu, bintang, atau status review."
                                    : "Ulasan akan muncul di sini setelah pemberi kerja atau pekerja yang pernah berinteraksi denganmu memberikan penilaian."}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {reviews.map((rev) => {
                                const reviewerName =
                                    getPublicProfileDisplayName(rev.reviewer);
                                const isWorkerRole =
                                    rev.revieweeRole === "worker";

                                return (
                                    <article
                                        key={rev.id}
                                        className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm"
                                    >
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div className="flex items-center gap-3">
                                                <UserAvatar
                                                    name={reviewerName}
                                                    avatarUrl={
                                                        rev.reviewer
                                                            ?.avatar_url ?? null
                                                    }
                                                    size="sm"
                                                />
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <p className="text-sm font-semibold text-[#18181B]">
                                                            {reviewerName}
                                                        </p>
                                                        <span
                                                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                                                isWorkerRole
                                                                    ? "bg-[#FDF2F2] text-[#C81E1E]"
                                                                    : "bg-purple-50 text-[#C81E1E]"
                                                            }`}
                                                        >
                                                            {isWorkerRole
                                                                ? "Sebagai Pekerja"
                                                                : "Sebagai Pemberi Kerja"}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-[#71717A]">
                                                        Pekerjaan: {rev.jobTitle} •{" "}
                                                        {formatShortDate(
                                                            rev.createdAt
                                                        )}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1.5">
                                                <StarDisplay
                                                    rating={rev.rating}
                                                />
                                                <span className="text-xs font-semibold text-[#52525B]">
                                                    {rev.rating}.0
                                                </span>
                                            </div>
                                        </div>

                                        {rev.comment ? (
                                            <p className="mt-3 text-sm text-[#52525B]">
                                                {rev.comment}
                                            </p>
                                        ) : (
                                            <p className="mt-3 text-xs italic text-[#71717A]">
                                                Tidak ada komentar tertulis.
                                            </p>
                                        )}
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>
            ) : (
                <section className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm">
                    <div className="mb-4 border-b border-[#E7E2DE] pb-3">
                        <h3 className="text-base font-semibold text-[#18181B]">
                            Pengguna yang Pernah Berinteraksi Denganmu
                        </h3>
                        <p className="text-xs text-[#71717A]">
                            Kamu dapat menilai pekerja yang pernah kamu terima atau pemberi kerja yang pernah menerimamu.
                        </p>
                    </div>

                    {eligibleInteractions.length === 0 ? (
                        <div className="rounded-lg border border-[#E7E2DE] bg-[#FAF9F7] p-6 text-center">
                            <p className="text-sm font-medium text-[#18181B]">
                                Belum ada interaksi pekerjaan yang bisa dinilai
                            </p>
                            <p className="mt-1 text-xs text-[#71717A]">
                                Interaksi akan muncul di sini setelah ada lamaran yang diterima (baik kamu sebagai pemberi kerja maupun sebagai pekerja).
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {eligibleInteractions.map((item) => {
                                const targetName = getPublicProfileDisplayName(
                                    item.targetUser
                                );
                                const isRatingWorker =
                                    item.revieweeRole === "worker";

                                return (
                                    <div
                                        key={item.applicationId}
                                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E2DE] p-4"
                                    >
                                        <div className="flex items-center gap-3">
                                            <UserAvatar
                                                name={targetName}
                                                avatarUrl={
                                                    item.targetUser
                                                        ?.avatar_url ?? null
                                                }
                                                size="sm"
                                            />
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="text-sm font-semibold text-[#18181B]">
                                                        {targetName}
                                                    </p>
                                                    <span
                                                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                                            isRatingWorker
                                                                ? "bg-[#FDF2F2] text-[#C81E1E]"
                                                                : "bg-purple-50 text-[#C81E1E]"
                                                        }`}
                                                    >
                                                        {isRatingWorker
                                                            ? "Nilai sebagai Pekerja"
                                                            : "Nilai sebagai Pemberi Kerja"}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-[#71717A]">
                                                    Pekerjaan: {item.jobTitle} •{" "}
                                                    Diterima{" "}
                                                    {formatShortDate(item.acceptedAt)}
                                                </p>
                                            </div>
                                        </div>

                                        {item.existingReview ? (
                                            <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                                                <span>Sudah dinilai:</span>
                                                <StarDisplay
                                                    rating={
                                                        item.existingReview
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
                                                            item.applicationId,
                                                        jobTitle: item.jobTitle,
                                                        targetName,
                                                        revieweeRole:
                                                            item.revieweeRole,
                                                    })
                                                }
                                                className="rounded-lg bg-[#C81E1E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#A31616]"
                                            >
                                                Beri Rating
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            <ReviewModal
                target={reviewTarget}
                onClose={() => setReviewTarget(null)}
                onSubmitted={({ applicationId, review }) => {
                    setEligibleInteractions((prev) =>
                        prev.map((item) =>
                            item.applicationId === applicationId
                                ? { ...item, existingReview: review }
                                : item
                        )
                    );
                }}
            />
        </div>
    );
}
