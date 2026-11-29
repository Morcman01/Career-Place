"use client";

import { useEffect, useRef, useState } from "react";
import {
    JOB_TYPE_OPTIONS,
    RADIUS_OPTIONS,
    SALARY_PERIOD_OPTIONS,
    SORT_OPTIONS,
    type JobCategory,
} from "@/app/lib/jobs/constants";

export type JobFilters = {
    categoryId: string;
    salaryMin: string;
    salaryMax: string;
    salaryPeriod: string;
    jobType: string;
    province: string;
    city: string;
    radiusKm: string;
    sort: string;
};

export const EMPTY_JOB_FILTERS: JobFilters = {
    categoryId: "",
    salaryMin: "",
    salaryMax: "",
    salaryPeriod: "",
    jobType: "",
    province: "",
    city: "",
    radiusKm: "",
    sort: "",
};

export function countActiveFilters(filters: JobFilters): number {
    return Object.values(filters).filter((v) => v.trim() !== "").length;
}

type JobFilterDropdownProps = {
    categories: JobCategory[];
    filters: JobFilters;
    onApply: (next: JobFilters) => void;
    onReset: () => void;
};

const fieldClass =
    "w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900";

export default function JobFilterDropdown({
    categories,
    filters,
    onApply,
    onReset,
}: JobFilterDropdownProps) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<JobFilters>(filters);
    const containerRef = useRef<HTMLDivElement>(null);

    const activeCount = countActiveFilters(filters);

    useEffect(() => {
        if (!open) return;
        function handleClickOutside(event: MouseEvent) {
            if (
                containerRef.current &&
                !containerRef.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [open]);

    function handleToggle() {
        if (!open) {
            setDraft(filters);
        }
        setOpen((prev) => !prev);
    }

    function handleApply() {
        onApply(draft);
        setOpen(false);
    }

    function handleReset() {
        setDraft(EMPTY_JOB_FILTERS);
        onReset();
        setOpen(false);
    }

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={handleToggle}
                aria-expanded={open}
                className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
                <svg
                    className="h-4 w-4 text-gray-500"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"
                    />
                </svg>
                <span>Filter</span>
                {activeCount > 0 && (
                    <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-xs font-semibold text-white">
                        {activeCount}
                    </span>
                )}
            </button>

            {open && (
                <div className="absolute right-0 z-20 mt-2 w-80 rounded-xl border border-gray-200 bg-white p-4 shadow-lg sm:w-96">
                    <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-gray-900">
                            Pengaturan Filter Lowongan
                        </h3>
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="text-xs text-gray-500 hover:text-gray-700"
                        >
                            Tutup
                        </button>
                    </div>

                    <div className="space-y-3">
                        <div className="space-y-1">
                            <label
                                htmlFor="filter-category"
                                className="text-xs font-medium text-gray-700"
                            >
                                Kategori
                            </label>
                            <select
                                id="filter-category"
                                value={draft.categoryId}
                                onChange={(e) =>
                                    setDraft((prev) => ({
                                        ...prev,
                                        categoryId: e.target.value,
                                    }))
                                }
                                className={fieldClass}
                            >
                                <option value="">Semua kategori</option>
                                {categories.map((cat) => (
                                    <option key={cat.id} value={cat.id}>
                                        {cat.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-salary-min"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Gaji min (Rp)
                                </label>
                                <input
                                    id="filter-salary-min"
                                    type="number"
                                    min={0}
                                    placeholder="0"
                                    value={draft.salaryMin}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            salaryMin: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                />
                            </div>
                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-salary-max"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Gaji max (Rp)
                                </label>
                                <input
                                    id="filter-salary-max"
                                    type="number"
                                    min={0}
                                    placeholder="Tanpa batas"
                                    value={draft.salaryMax}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            salaryMax: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-salary-period"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Periode gaji
                                </label>
                                <select
                                    id="filter-salary-period"
                                    value={draft.salaryPeriod}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            salaryPeriod: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                >
                                    <option value="">Semua periode</option>
                                    {SALARY_PERIOD_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-job-type"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Jenis pekerjaan
                                </label>
                                <select
                                    id="filter-job-type"
                                    value={draft.jobType}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            jobType: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                >
                                    <option value="">Semua jenis</option>
                                    {JOB_TYPE_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-province"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Provinsi
                                </label>
                                <input
                                    id="filter-province"
                                    type="text"
                                    placeholder="Contoh: Jawa Timur"
                                    value={draft.province}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            province: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                />
                            </div>
                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-city"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Kota/Kabupaten
                                </label>
                                <input
                                    id="filter-city"
                                    type="text"
                                    placeholder="Contoh: Surabaya"
                                    value={draft.city}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            city: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-radius"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Jarak maksimal
                                </label>
                                <select
                                    id="filter-radius"
                                    value={draft.radiusKm}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            radiusKm: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                >
                                    <option value="">Default (25 km)</option>
                                    {RADIUS_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1">
                                <label
                                    htmlFor="filter-sort"
                                    className="text-xs font-medium text-gray-700"
                                >
                                    Urutkan
                                </label>
                                <select
                                    id="filter-sort"
                                    value={draft.sort}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            sort: e.target.value,
                                        }))
                                    }
                                    className={fieldClass}
                                >
                                    <option value="">Default tab</option>
                                    {SORT_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                        <button
                            type="button"
                            onClick={handleReset}
                            className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100"
                        >
                            Reset
                        </button>
                        <button
                            type="button"
                            onClick={handleApply}
                            className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
                        >
                            Terapkan Filter
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
