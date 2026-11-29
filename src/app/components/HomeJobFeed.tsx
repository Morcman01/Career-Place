"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LogoutButton from "@/app/components/LogoutButton";
import JobCard from "@/app/components/JobCard";
import JobFilterDropdown, {
    EMPTY_JOB_FILTERS,
    countActiveFilters,
    type JobFilters,
} from "@/app/components/JobFilterDropdown";
import type {
    JobCategory,
    JobListingItem,
    JobTab,
} from "@/app/lib/jobs/constants";
import type { JobFeedResult, UserLocationSummary } from "@/app/lib/jobs/feed";

const INITIAL_QUERY_KEY = "tab=terbaru";

const TABS: { id: JobTab; label: string; description: string }[] = [
    {
        id: "terbaru",
        label: "Loker Terbaru",
        description: "Lowongan yang dibuat dalam 7 hari terakhir.",
    },
    {
        id: "terdekat",
        label: "Loker Terdekat",
        description: "Lowongan di sekitar area tempat tinggalmu.",
    },
    {
        id: "urgent",
        label: "Loker Urgent",
        description: "Lowongan yang membutuhkan pekerja segera.",
    },
];

type HomeJobFeedProps = {
    initialData: JobFeedResult | null;
    initialError: string;
};

export default function HomeJobFeed({
    initialData,
    initialError,
}: HomeJobFeedProps) {
    const router = useRouter();
    const [name, setName] = useState(initialData?.userName ?? "");
    const [metaLoaded, setMetaLoaded] = useState(Boolean(initialData));
    const metaLoadedRef = useRef(Boolean(initialData));
    const [categories, setCategories] = useState<JobCategory[]>(
        initialData?.categories ?? []
    );
    const [userLocation, setUserLocation] =
        useState<UserLocationSummary | null>(
            initialData?.userLocation ?? null
        );
    const [activeTab, setActiveTab] = useState<JobTab>("terbaru");
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [filters, setFilters] = useState<JobFilters>(EMPTY_JOB_FILTERS);
    const [retryCounter, setRetryCounter] = useState(0);

    const [result, setResult] = useState<{
        key: string;
        jobs: JobListingItem[];
        error: string;
    }>({
        key: initialData || initialError ? INITIAL_QUERY_KEY : "",
        jobs: initialData?.jobs ?? [],
        error: initialError,
    });

    // Skip the first effect fetch when SSR already provided valid initialData
    const skipInitialFetchRef = useRef(Boolean(initialData || initialError));

    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchQuery(searchInput.trim());
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const queryString = useMemo(() => {
        const params = new URLSearchParams();
        params.set("tab", activeTab);
        if (searchQuery) params.set("q", searchQuery);
        if (filters.categoryId) params.set("categoryId", filters.categoryId);
        if (filters.salaryMin) params.set("salaryMin", filters.salaryMin);
        if (filters.salaryMax) params.set("salaryMax", filters.salaryMax);
        if (filters.salaryPeriod) {
            params.set("salaryPeriod", filters.salaryPeriod);
        }
        if (filters.jobType) params.set("jobType", filters.jobType);
        if (filters.province.trim()) {
            params.set("province", filters.province.trim());
        }
        if (filters.city.trim()) params.set("city", filters.city.trim());
        if (filters.radiusKm) params.set("radiusKm", filters.radiusKm);
        if (filters.sort) params.set("sort", filters.sort);
        return params.toString();
    }, [activeTab, searchQuery, filters]);

    const requestKey =
        retryCounter > 0 ? `${queryString}#${retryCounter}` : queryString;
    const loading = result.key !== requestKey;

    useEffect(() => {
        if (skipInitialFetchRef.current) {
            skipInitialFetchRef.current = false;
            return;
        }

        const controller = new AbortController();
        const url = metaLoadedRef.current
            ? `/api/jobs?${queryString}&includeMeta=0`
            : `/api/jobs?${queryString}`;

        fetch(url, { signal: controller.signal })
            .then(async (res) => {
                if (res.status === 401) {
                    router.replace("/login");
                    return;
                }

                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    setResult({
                        key: requestKey,
                        jobs: [],
                        error: data.error ?? "Gagal memuat lowongan kerja.",
                    });
                    return;
                }

                if (typeof data.userName === "string") {
                    setName(data.userName);
                }
                if (Array.isArray(data.categories)) {
                    setCategories(data.categories);
                    metaLoadedRef.current = true;
                    setMetaLoaded(true);
                }
                if (data.userLocation) {
                    setUserLocation(data.userLocation);
                }

                setResult({
                    key: requestKey,
                    jobs: Array.isArray(data.jobs) ? data.jobs : [],
                    error: "",
                });
            })
            .catch((err) => {
                if (err instanceof DOMException && err.name === "AbortError") {
                    return;
                }
                setResult({
                    key: requestKey,
                    jobs: [],
                    error: "Terjadi kesalahan jaringan saat memuat lowongan.",
                });
            });

        return () => controller.abort();
    }, [queryString, requestKey, router]);

    const activeTabMeta = TABS.find((t) => t.id === activeTab)!;
    const activeFilterCount = countActiveFilters(filters);
    const hasAnySearchOrFilter = activeFilterCount > 0 || searchQuery !== "";

    const locationSubtitle =
        activeTab === "terdekat" &&
        (userLocation?.city || userLocation?.province)
            ? `Menampilkan lowongan di sekitar ${[
                  userLocation.city,
                  userLocation.province,
              ]
                  .filter(Boolean)
                  .join(", ")}.`
            : activeTabMeta.description;

    function handleClearAll() {
        setSearchInput("");
        setSearchQuery("");
        setFilters(EMPTY_JOB_FILTERS);
    }

    function handleRetry() {
        setRetryCounter((prev) => prev + 1);
    }

    return (
        <div className="min-h-screen bg-gray-50">
            <header className="border-b border-gray-200 bg-white">
                <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
                    <div>
                        <h1 className="text-xl font-bold text-gray-900">
                            CareerPlace
                        </h1>
                        <p className="text-sm text-gray-600">
                            {metaLoaded
                                ? name
                                    ? `Halo, ${name}!`
                                    : "Selamat datang!"
                                : "Memuat..."}
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <Link
                            href="/jobs/create"
                            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                        >
                            Buat Lowongan
                        </Link>
                        <LogoutButton />
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
                <section className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div
                            role="tablist"
                            aria-label="Kategori daftar lowongan"
                            className="inline-flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm"
                        >
                            {TABS.map((tab) => {
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                                            isActive
                                                ? "bg-blue-600 text-white shadow-sm"
                                                : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex items-center gap-2">
                            <input
                                type="search"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder="Cari judul atau lokasi..."
                                aria-label="Cari lowongan"
                                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 sm:w-56"
                            />
                            <JobFilterDropdown
                                categories={categories}
                                filters={filters}
                                onApply={setFilters}
                                onReset={() => setFilters(EMPTY_JOB_FILTERS)}
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
                        <p>{locationSubtitle}</p>
                        {!loading && !result.error && (
                            <p className="text-xs text-gray-500">
                                {result.jobs.length} lowongan ditemukan
                            </p>
                        )}
                    </div>
                </section>

                {loading ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {[1, 2, 3, 4].map((n) => (
                            <div
                                key={n}
                                className="h-44 animate-pulse rounded-xl border border-gray-200 bg-white p-5"
                            />
                        ))}
                    </div>
                ) : result.error ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
                        <p className="text-sm text-red-700">{result.error}</p>
                        <button
                            type="button"
                            onClick={handleRetry}
                            className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100"
                        >
                            Coba Lagi
                        </button>
                    </div>
                ) : result.jobs.length === 0 ? (
                    <div className="rounded-xl border border-gray-200 bg-white p-10 text-center">
                        <p className="font-medium text-gray-900">
                            Belum ada lowongan yang sesuai
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                            {hasAnySearchOrFilter
                                ? "Coba ubah atau reset filter pencarianmu."
                                : "Belum ada lowongan tersedia untuk tab ini saat ini."}
                        </p>
                        {hasAnySearchOrFilter && (
                            <button
                                type="button"
                                onClick={handleClearAll}
                                className="mt-4 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                            >
                                Reset Filter
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {result.jobs.map((job) => (
                            <JobCard key={job.id} job={job} />
                        ))}
                    </div>
                )}
            </main>
        </div>
    );
}
