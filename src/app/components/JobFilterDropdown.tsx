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
  locationLabel?: string;
  disabled?: boolean;
};

export default function JobFilterDropdown({
  categories,
  filters,
  onApply,
  onReset,
  locationLabel,
  disabled = false,
}: JobFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<JobFilters>(filters);
  const [validationError, setValidationError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const isOpen = open && !disabled;
  const activeCount = countActiveFilters(filters);

  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function handleToggle() {
    if (disabled) return;
    if (!isOpen) {
      setDraft(filters);
      setValidationError("");
    }
    setOpen((prev) => !prev);
  }

  function handleApply() {
    const minStr = draft.salaryMin.trim();
    const maxStr = draft.salaryMax.trim();
    const minVal = minStr ? Number(minStr) : null;
    const maxVal = maxStr ? Number(maxStr) : null;

    if (minVal !== null && (!Number.isFinite(minVal) || minVal < 0)) {
      setValidationError("Gaji minimum harus berupa angka non-negatif.");
      return;
    }
    if (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < 0)) {
      setValidationError("Gaji maksimum harus berupa angka non-negatif.");
      return;
    }
    if (minVal !== null && maxVal !== null && maxVal < minVal) {
      setValidationError(
        "Gaji maksimum tidak boleh lebih kecil dari gaji minimum."
      );
      return;
    }

    setValidationError("");
    onApply(draft);
    setOpen(false);
  }

  function handleReset() {
    setDraft(EMPTY_JOB_FILTERS);
    setValidationError("");
    onReset();
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="filter-anchor">
      <button
        type="button"
        onClick={handleToggle}
        disabled={disabled}
        aria-disabled={disabled}
        aria-expanded={isOpen}
        title={
          disabled
            ? "Filter tidak tersedia pada tab Rekomendasi Untukmu"
            : undefined
        }
        className={`btn-secondary${
          !disabled && activeCount > 0 ? " has-filters" : ""
        }`}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 5H17M6 10H14M9 15H11"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <span>Filter</span>
        {!disabled && activeCount > 0 && (
          <span className="saved-badge">{activeCount}</span>
        )}
      </button>

      {isOpen && (
        <div className="filter-panel open" role="dialog" aria-label="Filter lowongan">
          <div className="filter-panel-head">
            <h3>Pengaturan Filter Lowongan</h3>
            <button
              type="button"
              className="filter-close"
              onClick={() => setOpen(false)}
              aria-label="Tutup filter"
            >
              ✕
            </button>
          </div>

          <div className="filter-grid">
            <div className="f-group">
              <label htmlFor="filter-category">Kategori</label>
              <select
                id="filter-category"
                value={draft.categoryId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    categoryId: e.target.value,
                  }))
                }
              >
                <option value="">Semua kategori</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="f-group">
              <label htmlFor="filter-job-type">Jenis Pekerjaan</label>
              <select
                id="filter-job-type"
                value={draft.jobType}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    jobType: e.target.value,
                  }))
                }
              >
                <option value="">Semua jenis</option>
                {JOB_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="f-group">
              <label htmlFor="filter-salary-period">Periode Gaji</label>
              <select
                id="filter-salary-period"
                value={draft.salaryPeriod}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    salaryPeriod: e.target.value,
                  }))
                }
              >
                <option value="">Semua periode</option>
                {SALARY_PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="f-group">
              <label htmlFor="filter-radius">Jarak Maksimal</label>
              <select
                id="filter-radius"
                value={draft.radiusKm}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    radiusKm: e.target.value,
                  }))
                }
              >
                <option value="">Default (25 km)</option>
                {RADIUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="f-group">
              <label htmlFor="filter-salary-min">Gaji Min (Rp)</label>
              <input
                id="filter-salary-min"
                type="number"
                min={0}
                step={10000}
                placeholder="Contoh: 80000"
                value={draft.salaryMin}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    salaryMin: e.target.value,
                  }))
                }
              />
            </div>

            <div className="f-group">
              <label htmlFor="filter-salary-max">Gaji Max (Rp)</label>
              <input
                id="filter-salary-max"
                type="number"
                min={0}
                step={10000}
                placeholder="Contoh: 3000000"
                value={draft.salaryMax}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    salaryMax: e.target.value,
                  }))
                }
              />
            </div>

            <div className="f-group">
              <label htmlFor="filter-province">Provinsi</label>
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
              />
            </div>

            <div className="f-group">
              <label htmlFor="filter-city">Kota / Kabupaten</label>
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
              />
            </div>

            <div className="f-group">
              <label htmlFor="filter-sort">Urutkan</label>
              <select
                id="filter-sort"
                value={draft.sort}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sort: e.target.value,
                  }))
                }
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

          {validationError && (
            <p className="validation-error" role="alert">
              {validationError}
            </p>
          )}

          <div className="filter-panel-foot">
            <span className="filter-hint">
              {locationLabel ? (
                <>
                  Profil aktif: <strong>{locationLabel}</strong> · Radius default
                  25 km
                </>
              ) : (
                <>Radius default 25 km · isi domisili di profil agar Loker Terdekat aktif</>
              )}
            </span>
            <div className="filter-actions">
              <button
                type="button"
                onClick={handleReset}
                className="btn-secondary"
              >
                Reset Filter
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="btn-primary"
              >
                Terapkan Filter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
