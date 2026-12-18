"use client";

import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type FormEvent,
} from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import BrandLogo from "@/app/components/BrandLogo";
import UserProfileMenu from "@/app/components/UserProfileMenu";
import JobCard from "@/app/components/JobCard";
import WorkExperienceSection from "@/app/components/WorkExperienceSection";
import MyJobsSection from "@/app/components/MyJobsSection";
import MyApplicationsSection from "@/app/components/MyApplicationsSection";
import UserRatingsSection from "@/app/components/UserRatingsSection";
import ChatRoomClient from "@/app/components/ChatRoomClient";
import JobFilterDropdown, {
    EMPTY_JOB_FILTERS,
    countActiveFilters,
    type JobFilters,
} from "@/app/components/JobFilterDropdown";
import {
    SORT_OPTIONS,
    type JobCategory,
    type JobListingItem,
    type JobTab,
} from "@/app/lib/jobs/constants";
import type { JobFeedResult, UserLocationSummary } from "@/app/lib/jobs/feed";

const INITIAL_QUERY_KEY = "tab=terbaru";
const SAVED_STORAGE_KEY = "careerplace:saved-job-ids";
const EMPTY_SAVED_IDS: string[] = [];

let savedIdsCache: string[] = EMPTY_SAVED_IDS;
let savedIdsCacheLoaded = false;
const savedIdsSubscribers = new Set<() => void>();

function readSavedIdsFromStorage(): string[] {
    try {
        const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
        if (!raw) return EMPTY_SAVED_IDS;
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return EMPTY_SAVED_IDS;
        const ids = parsed.filter(
            (item): item is string => typeof item === "string"
        );
        return ids.length > 0 ? ids : EMPTY_SAVED_IDS;
    } catch {
        return EMPTY_SAVED_IDS;
    }
}

function getSavedIdsSnapshot(): string[] {
    if (!savedIdsCacheLoaded && typeof window !== "undefined") {
        savedIdsCache = readSavedIdsFromStorage();
        savedIdsCacheLoaded = true;
    }
    return savedIdsCache;
}

function getSavedIdsServerSnapshot(): string[] {
    return EMPTY_SAVED_IDS;
}

function subscribeSavedIds(onChange: () => void): () => void {
    savedIdsSubscribers.add(onChange);

    function handleStorage(event: StorageEvent) {
        if (event.key !== SAVED_STORAGE_KEY) return;
        savedIdsCache = readSavedIdsFromStorage();
        savedIdsCacheLoaded = true;
        onChange();
    }

    window.addEventListener("storage", handleStorage);
    return () => {
        savedIdsSubscribers.delete(onChange);
        window.removeEventListener("storage", handleStorage);
    };
}

function persistSavedIds(ids: string[]) {
    savedIdsCache = ids;
    savedIdsCacheLoaded = true;
    try {
        window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(ids));
    } catch {
        // Storage may be unavailable; keep the in-memory snapshot.
    }
    for (const notify of savedIdsSubscribers) notify();
}

type WorkspaceSection =
    | "feed"
    | "lamaran"
    | "pengalaman"
    | "loker-ku"
    | "rating"
    | "pesan";

const WORKSPACE_ITEMS: {
    id: WorkspaceSection;
    label: string;
}[] = [
    { id: "feed", label: "Lowongan Kerja" },
    { id: "lamaran", label: "Lamaran Saya" },
    { id: "pengalaman", label: "Pengalaman Kerja-Ku" },
    { id: "loker-ku", label: "Loker-Ku" },
    { id: "rating", label: "Rating & Ulasan" },
    { id: "pesan", label: "Pesan" },
];

const TABS: {
    id: JobTab;
    label: string;
    description: string;
}[] = [
    {
        id: "rekomendasi",
        label: "Rekomendasi Untukmu",
        description: "Lowongan yang dipersonalisasi untukmu",
    },
    {
        id: "terbaru",
        label: "Loker Terbaru",
        description: "Lowongan 7 hari terakhir",
    },
    {
        id: "terdekat",
        label: "Loker Terdekat",
        description: "Sekitar domisilimu",
    },
    {
        id: "urgent",
        label: "Loker Urgent",
        description: "Butuh pekerja cepat",
    },
];

const QUICK_PROVINCES = [
    "DI Yogyakarta",
    "DKI Jakarta",
    "Jawa Barat",
    "Jawa Timur",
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
    const [username, setUsername] = useState(
        initialData?.userUsername ?? initialData?.userName ?? ""
    );
    const [avatarUrl, setAvatarUrl] = useState<string | null>(
        initialData?.userAvatarUrl ?? null
    );
    const [currentUserId, setCurrentUserId] = useState(
        initialData?.currentUserId ?? ""
    );
    const [isStaff, setIsStaff] = useState(Boolean(initialData?.isStaff));
    const metaLoadedRef = useRef(Boolean(initialData));
    const [categories, setCategories] = useState<JobCategory[]>(
        initialData?.categories ?? []
    );
    const [userLocation, setUserLocation] =
        useState<UserLocationSummary | null>(
            initialData?.userLocation ?? null
        );
    const [activeSection, setActiveSection] =
        useState<WorkspaceSection>("feed");
    const [activeTab, setActiveTab] = useState<JobTab>("terbaru");
    const [savedOnly, setSavedOnly] = useState(false);
    const savedIds = useSyncExternalStore(
        subscribeSavedIds,
        getSavedIdsSnapshot,
        getSavedIdsServerSnapshot
    );
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [filters, setFilters] = useState<JobFilters>(EMPTY_JOB_FILTERS);
    const [retryCounter, setRetryCounter] = useState(0);
    const [toastMessage, setToastMessage] = useState("");
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [result, setResult] = useState<{
        key: string;
        jobs: JobListingItem[];
        error: string;
    }>({
        key: initialData || initialError ? INITIAL_QUERY_KEY : "",
        jobs: initialData?.jobs ?? [],
        error: initialError,
    });

    const skipInitialFetchRef = useRef(Boolean(initialData || initialError));

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        };
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchQuery(searchInput.trim());
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const queryString = useMemo(() => {
        const params = new URLSearchParams();
        if (!savedOnly) params.set("tab", activeTab);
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
        if (
            filters.sort &&
            (savedOnly || activeTab !== "rekomendasi")
        ) {
            params.set("sort", filters.sort);
        }
        return params.toString();
    }, [activeTab, savedOnly, searchQuery, filters]);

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
                if (typeof data.userUsername === "string") {
                    setUsername(data.userUsername);
                } else if (typeof data.userName === "string") {
                    setUsername((prev) => prev || data.userName);
                }
                if (
                    typeof data.userAvatarUrl === "string" ||
                    data.userAvatarUrl === null
                ) {
                    setAvatarUrl(data.userAvatarUrl);
                }
                if (typeof data.currentUserId === "string") {
                    setCurrentUserId(data.currentUserId);
                }
                if (typeof data.isStaff === "boolean") {
                    setIsStaff(data.isStaff);
                }
                if (Array.isArray(data.categories)) {
                    setCategories(data.categories);
                    metaLoadedRef.current = true;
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

    const showToast = useCallback((message: string) => {
        setToastMessage(message);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToastMessage(""), 2800);
    }, []);

    const activeFilterCount = countActiveFilters(filters);
    const hasAnySearchOrFilter =
        activeFilterCount > 0 || searchQuery !== "";

    const locationLabel = [userLocation?.city, userLocation?.province]
        .filter(Boolean)
        .join(", ");

    const provinceOptions = useMemo(() => {
        const options = [...QUICK_PROVINCES];
        const current = filters.province.trim();
        const profileProvince = userLocation?.province?.trim();
        if (current && !options.includes(current)) options.unshift(current);
        if (
            profileProvince &&
            !options.includes(profileProvince) &&
            profileProvince !== current
        ) {
            options.push(profileProvince);
        }
        return options;
    }, [filters.province, userLocation?.province]);

    const visibleJobs = savedOnly
        ? result.jobs.filter((job) => savedIds.includes(job.id))
        : result.jobs;

    const activeTabMeta = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];

    let statusLabel = activeTabMeta.label;
    let statusDescription = activeTabMeta.description;
    if (savedOnly) {
        statusLabel = "Lowongan Tersimpan";
        statusDescription = "Daftar loker yang kamu tandai";
    } else if (activeTab === "terdekat") {
        statusDescription = locationLabel
            ? `Radius ≤ ${filters.radiusKm || 25} km dari ${locationLabel}`
            : "Lengkapi domisili agar loker terdekat aktif";
    } else if (activeTab === "urgent") {
        statusDescription = "Membutuhkan pekerja secepatnya";
    } else if (activeTab === "rekomendasi") {
        statusDescription =
            "Diurutkan berdasarkan riwayat lamaran dan domisilimu";
    } else {
        statusDescription = "Lowongan 7 hari terakhir";
    }

    function handleTabChange(tab: JobTab) {
        setActiveTab(tab);
        setSavedOnly(false);

        if (tab === "rekomendasi") {
            setFilters((prev) => ({
                ...prev,
                sort: "",
            }));

            setRetryCounter((prev) => prev + 1);
        }
    }

    function handleToggleSave(jobId: string) {
        const wasSaved = savedIds.includes(jobId);
        const next = wasSaved
            ? savedIds.filter((id) => id !== jobId)
            : [...savedIds, jobId];
        persistSavedIds(next);
        showToast(
            wasSaved
                ? "Lowongan dihapus dari Tersimpan."
                : "Lowongan disimpan ke Tersimpan."
        );
    }

    function handleClearAll() {
        setSearchInput("");
        setSearchQuery("");
        setFilters(EMPTY_JOB_FILTERS);
        setSavedOnly(false);
        setActiveTab("terbaru");
    }

    function handleRetry() {
        setRetryCounter((prev) => prev + 1);
    }

    function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSearchQuery(searchInput.trim());
        showToast("Daftar lowongan diperbarui.");
    }

    return (
        <div className="page-shell">
            <header className="site-header">
                <div className="container nav-wrap">
                    <BrandLogo />

                    <div className="header-actions">
                        <button
                            type="button"
                            className={`btn-saved-toggle${
                                activeSection === "feed" && savedOnly
                                    ? " active"
                                    : ""
                            }`}
                            onClick={() => {
                                setActiveSection("feed");
                                setSavedOnly((prev) => !prev);
                            }}
                            title="Lihat lowongan tersimpan"
                            aria-pressed={activeSection === "feed" && savedOnly}
                        >
                            <svg
                                width="15"
                                height="15"
                                viewBox="0 0 20 20"
                                fill="none"
                                aria-hidden="true"
                            >
                                <path
                                    d="M5 3.5C5 2.67 5.67 2 6.5 2H13.5C14.33 2 15 2.67 15 3.5V17.5L10 14.3L5 17.5V3.5Z"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    strokeLinejoin="round"
                                />
                            </svg>
                            <span>Tersimpan</span>
                            <span className="saved-badge">{savedIds.length}</span>
                        </button>

                        <Link href="/jobs/create" className="btn-primary">
                            + Buat Loker
                        </Link>

                        <UserProfileMenu
                            username={username}
                            avatarUrl={avatarUrl}
                            isStaff={isStaff}
                        />
                    </div>
                </div>
            </header>

            <div className="workspace-nav-bar">
                <nav
                    className="container workspace-nav"
                    aria-label="Menu utama Careerplace"
                >
                    {WORKSPACE_ITEMS.map((item) => {
                        const isActive = activeSection === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setActiveSection(item.id)}
                                aria-current={isActive ? "page" : undefined}
                                className={`workspace-tab${
                                    isActive ? " active" : ""
                                }`}
                            >
                                {item.label}
                            </button>
                        );
                    })}
                </nav>
            </div>

            <main className="container">
                {activeSection === "feed" && (
                    <>
                        <section className="hero-banner">
                            <div className="hero-top">
                                <div className="hero-copy">
                                    <div className="hero-kicker">
                                        <span className="hero-kicker-dot" />
                                        Tanpa CV wajib · Langsung lamar ke
                                        pemilik usaha
                                    </div>
                                    <h1>
                                        Cari <em>kerja nyata</em> di kedai,
                                        toko, &amp; acara sekitar kamu.
                                    </h1>
                                    <p>
                                        Dari shift barista, kru konser akhir
                                        pekan, jaga toko thrift, sampai kurir
                                        lokal. Upah dan jadwal ditulis jujur di
                                        depan — pilih tab Terbaru, Terdekat,
                                        atau Urgent.
                                    </p>
                                </div>

                                <div className="hero-mascot-note">
                                    <Image
                                        src="/images/mascot-antena.jpg"
                                        alt="Si Antena Careerplace"
                                        width={56}
                                        height={56}
                                        className="mascot-img"
                                    />
                                    <p>
                                        <strong>
                                            {name
                                                ? `Halo, ${name}!`
                                                : "Halo, Sobat Careerplace!"}
                                        </strong>
                                        {locationLabel
                                            ? `Domisili: ${locationLabel}. Tab Terdekat otomatis mengurutkan loker dalam radius ${
                                                  filters.radiusKm || 25
                                              } km dari profilmu.`
                                            : "Lengkapi domisili di profilmu agar tab Loker Terdekat aktif otomatis."}
                                    </p>
                                </div>
                            </div>

                            <form
                                className="search-dock"
                                onSubmit={handleSearchSubmit}
                            >
                                <input
                                    type="search"
                                    value={searchInput}
                                    onChange={(e) =>
                                        setSearchInput(e.target.value)
                                    }
                                    placeholder="Cari posisi, deskripsi, kategori, atau kota..."
                                    aria-label="Cari lowongan"
                                />
                                <select
                                    value={filters.province}
                                    onChange={(e) =>
                                        setFilters((prev) => ({
                                            ...prev,
                                            province: e.target.value,
                                        }))
                                    }
                                    aria-label="Pilih provinsi"
                                >
                                    <option value="">Semua Provinsi</option>
                                    {provinceOptions.map((province) => (
                                        <option key={province} value={province}>
                                            {province}
                                        </option>
                                    ))}
                                </select>
                                <button type="submit" className="btn-primary">
                                    Cari Loker
                                </button>
                            </form>
                        </section>

                        <section
                            className="filter-row recommendation-filter-row"
                            aria-label="Tab Lowongan & Filter"
                        >
                            <nav
                                className="trail-nav recommendation-tabs"
                                aria-label="Tab Lowongan Careerplace"
                            >
                                <svg
                                    className="trail-curve-svg"
                                    viewBox="0 0 460 44"
                                    preserveAspectRatio="none"
                                    aria-hidden="true"
                                >
                                    <path
                                        d="M 16 20 C 78 6, 128 38, 198 25 C 268 12, 336 37, 444 19"
                                        fill="none"
                                        stroke="#D6CFC9"
                                        strokeWidth="1.2"
                                        strokeOpacity="0.65"
                                    />
                                    <path
                                        d="M 16 20 C 78 6, 128 38, 198 25 C 268 12, 336 37, 444 19"
                                        fill="none"
                                        stroke="#C81E1E"
                                        strokeWidth="1.65"
                                        strokeOpacity="0.42"
                                        strokeDasharray="4 6"
                                        strokeLinecap="round"
                                    />
                                    <circle
                                        cx="148"
                                        cy="29"
                                        r="1.7"
                                        fill="#C81E1E"
                                        fillOpacity="0.52"
                                    />
                                    <circle
                                        cx="160"
                                        cy="28"
                                        r="1.3"
                                        fill="#C81E1E"
                                        fillOpacity="0.36"
                                    />
                                    <circle
                                        cx="305"
                                        cy="25"
                                        r="1.7"
                                        fill="#C81E1E"
                                        fillOpacity="0.52"
                                    />
                                    <circle
                                        cx="318"
                                        cy="27"
                                        r="1.3"
                                        fill="#C81E1E"
                                        fillOpacity="0.36"
                                    />
                                </svg>

                                {TABS.map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        className={`nav-stop${
                                            !savedOnly && activeTab === tab.id
                                                ? " active"
                                                : ""
                                        }`}
                                        data-tip={tab.description}
                                        aria-pressed={
                                            !savedOnly && activeTab === tab.id
                                        }
                                        onClick={() => handleTabChange(tab.id)}
                                    >
                                        <span className="trail-node" />{" "}
                                        {tab.label}
                                    </button>
                                ))}
                            </nav>

                            <div className="toolbar-right">
                                <select
                                    className="sort-select"
                                    aria-label="Urutkan lowongan"
                                    disabled={!savedOnly && activeTab === "rekomendasi"}
                                    value={
                                        !savedOnly && activeTab === "rekomendasi"
                                            ? ""
                                            : filters.sort
                                    }
                                    onChange={(e) =>
                                        setFilters((prev) => ({
                                            ...prev,
                                            sort: e.target.value,
                                        }))
                                    }
                                >
                                    <option value="">
                                        {!savedOnly && activeTab === "rekomendasi"
                                            ? "Urutkan: Skor kecocokan"
                                            : "Urutkan: Default tab"}
                                    </option>
                                    {SORT_OPTIONS.map((opt) => (
                                        <option
                                            key={opt.value}
                                            value={opt.value}
                                        >
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>

                                <JobFilterDropdown
                                    categories={categories}
                                    filters={filters}
                                    disabled={
                                        !savedOnly &&
                                        activeTab === "rekomendasi"
                                    }
                                    onApply={(nextFilters) =>
                                        setFilters({
                                            ...nextFilters,
                                            sort:
                                                !savedOnly && activeTab === "rekomendasi"
                                                    ? ""
                                                    : nextFilters.sort,
                                        })
                                    }
                                    onReset={() => setFilters(EMPTY_JOB_FILTERS)}
                                    locationLabel={locationLabel || undefined}
                                />
                            </div>
                        </section>

                        {!savedOnly && activeTab === "rekomendasi" && (
    <section className="recommendation-info">
        <div
            className="recommendation-info-icon"
            aria-hidden="true"
        >
            ✦
        </div>

        <div className="recommendation-info-content">
            <h3>Lowongan pilihan untukmu</h3>

            <p>
                CareerPlace menyusun rekomendasi berdasarkan
                keahlian (skill) di profilmu, riwayat lamaran,
                kategori pekerjaan, tipe pekerjaan, domisili,
                dan kebaruan lowongan.
            </p>

            <span>
                Skor kecocokan bukan jaminan diterima bekerja.
            </span>
        </div>

        <button
            type="button"
            className="recommendation-refresh"
            onClick={handleRetry}
            disabled={loading}
        >
            {loading ? "Memuat..." : "Perbarui"}
        </button>
    </section>
)}

                        <div className="feed-status-bar">
                            <span>
                                <strong>{statusLabel}</strong> ·{" "}
                                {statusDescription}
                            </span>
                            {!loading && (
                                <span>
                                    Menampilkan{" "}
                                    <strong>{visibleJobs.length}</strong>{" "}
                                    lowongan
                                </span>
                            )}
                        </div>

                        <section
                            className="jobs-grid"
                            aria-label="Daftar Lowongan Kerja"
                        >
                            {loading ? (
                                [1, 2, 3, 4].map((item) => (
                                    <div key={item} className="skeleton-card" />
                                ))
                            ) : result.error ? (
                                <div className="empty-state">
                                    <Image
                                        src="/images/mascot-antena.jpg"
                                        alt="Maskot Careerplace"
                                        width={68}
                                        height={68}
                                        className="mascot-img"
                                    />
                                    <h2 className="empty-state-error">
                                        Gagal memuat lowongan
                                    </h2>
                                    <p>{result.error}</p>
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        onClick={handleRetry}
                                    >
                                        Coba Lagi
                                    </button>
                                </div>
                            ) : visibleJobs.length === 0 ? (
                                <div className="empty-state">
                                    <Image
                                        src="/images/mascot-antena.jpg"
                                        alt="Maskot Careerplace"
                                        width={68}
                                        height={68}
                                        className="mascot-img"
                                    />
                                    <h2>
                                        {savedOnly && savedIds.length === 0
                                            ? "Belum ada loker tersimpan"
                                            : "Belum ada loker yang cocok di filter ini"}
                                    </h2>
                                    <p>
                                        {savedOnly && savedIds.length === 0
                                            ? "Ketuk ikon bookmark di kartu lowongan untuk menyimpannya ke daftar Tersimpan."
                                            : savedOnly
                                              ? "Loker yang kamu simpan belum cocok dengan pencarian atau filter saat ini."
                                              : hasAnySearchOrFilter
                                                ? "Coba ubah tab, perluas radius jarak, atau reset filter untuk melihat semua lowongan aktif."
                                                : "Belum ada lowongan tersedia untuk tab ini saat ini."}
                                    </p>
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        onClick={handleClearAll}
                                    >
                                        {savedOnly
                                            ? "Jelajahi Semua Loker"
                                            : "Reset Semua Filter"}
                                    </button>
                                </div>
                            ) : (
                                visibleJobs.map((job) => (
                                    <JobCard
                                        key={job.id}
                                        job={job}
                                        currentUserId={currentUserId}
                                        saved={savedIds.includes(job.id)}
                                        onToggleSave={handleToggleSave}
                                    />
                                ))
                            )}
                        </section>

                        <section className="owner-banner">
                            <div className="owner-left">
                                <Image
                                    src="/images/mascot-antena.jpg"
                                    alt="Maskot Careerplace"
                                    width={64}
                                    height={64}
                                    className="mascot-img"
                                />
                                <div>
                                    <h3>
                                        Punya kedai, toko, atau acara yang butuh
                                        tim tambahan?
                                    </h3>
                                    <p>
                                        Buat loker gratis di Careerplace — atur
                                        gaji, jumlah pekerja, dan tanggal mulai,
                                        lalu kelola pelamar langsung dari satu
                                        akun.
                                    </p>
                                </div>
                            </div>
                            <Link href="/jobs/create" className="btn-primary">
                                + Buat Loker Gratis
                            </Link>
                        </section>
                    </>
                )}

                {activeSection === "lamaran" && (
                    <div className="section-stage">
                        <MyApplicationsSection />
                    </div>
                )}

                {activeSection === "pengalaman" && (
                    <div className="section-stage">
                        <WorkExperienceSection />
                    </div>
                )}

                {activeSection === "loker-ku" && (
                    <div className="section-stage">
                        <MyJobsSection />
                    </div>
                )}

                {activeSection === "rating" && (
                    <div className="section-stage">
                        <UserRatingsSection />
                    </div>
                )}

                {activeSection === "pesan" && (
                    <div className="section-stage">
                        <ChatRoomClient embedded />
                    </div>
                )}
            </main>

            <div
                className={`toast${toastMessage ? " show" : ""}`}
                aria-live="polite"
            >
                {toastMessage}
            </div>
        </div>
    );
}
