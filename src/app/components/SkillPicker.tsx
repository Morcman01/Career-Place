"use client";

import { useMemo, useState } from "react";
import { MAX_USER_SKILLS, type SkillItem } from "@/app/lib/skills/constants";

type SkillPickerProps = {
    catalog: SkillItem[];
    selectedIds: number[];
    onChange: (nextIds: number[]) => void;
    maxSkills?: number;
    disabled?: boolean;
    loading?: boolean;
    error?: string;
};

export default function SkillPicker({
    catalog,
    selectedIds,
    onChange,
    maxSkills = MAX_USER_SKILLS,
    disabled = false,
    loading = false,
    error,
}: SkillPickerProps) {
    const [search, setSearch] = useState("");
    const [activeCategory, setActiveCategory] = useState("Semua");

    const categories = useMemo(() => {
        const list: string[] = ["Semua"];
        for (const item of catalog) {
            if (!list.includes(item.category)) {
                list.push(item.category);
            }
        }
        return list;
    }, [catalog]);

    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

    const selectedSkills = useMemo(() => {
        const byId = new Map(catalog.map((s) => [s.id, s]));
        return selectedIds
            .map((id) => byId.get(id))
            .filter((item): item is SkillItem => Boolean(item));
    }, [catalog, selectedIds]);

    const filteredSkills = useMemo(() => {
        const query = search.trim().toLowerCase();
        return catalog.filter((item) => {
            if (activeCategory !== "Semua" && item.category !== activeCategory) {
                return false;
            }
            if (!query) return true;
            return (
                item.name.toLowerCase().includes(query) ||
                item.category.toLowerCase().includes(query)
            );
        });
    }, [catalog, activeCategory, search]);

    const limitReached = selectedIds.length >= maxSkills;

    function toggleSkill(skillId: number) {
        if (disabled) return;
        if (selectedSet.has(skillId)) {
            onChange(selectedIds.filter((id) => id !== skillId));
            return;
        }
        if (limitReached) return;
        onChange([...selectedIds, skillId]);
    }

    if (loading) {
        return (
            <div className="rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-4 text-xs text-[#71717A]">
                Memuat daftar keahlian...
            </div>
        );
    }

    if (catalog.length === 0) {
        return (
            <div className="rounded-xl border border-dashed border-[#D6CFC9] bg-[#FAF9F7] p-4 text-xs text-[#71717A]">
                Daftar keahlian belum tersedia saat ini. Kamu tetap bisa
                melanjutkan tanpa memilih keahlian.
            </div>
        );
    }

    return (
        <div className="space-y-3 rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#52525B]">
                    Opsional — pilih hingga{" "}
                    <strong className="text-[#18181B]">
                        {maxSkills} keahlian
                    </strong>{" "}
                    yang paling menggambarkan kemampuanmu.
                </p>
                <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        limitReached
                            ? "border border-[rgba(200,30,30,0.3)] bg-[#FDF2F2] text-[#C81E1E]"
                            : "border border-[#D6CFC9] bg-white text-[#52525B]"
                    }`}
                >
                    {selectedIds.length}/{maxSkills} dipilih
                </span>
            </div>

            {selectedSkills.length > 0 && (
                <div
                    className="flex flex-wrap gap-1.5 rounded-lg border border-[#E7E2DE] bg-white p-2.5"
                    aria-label="Keahlian yang dipilih"
                >
                    {selectedSkills.map((skill) => (
                        <span
                            key={skill.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(200,30,30,0.3)] bg-[#FDF2F2] px-2.5 py-1 text-xs font-medium text-[#C81E1E]"
                        >
                            <span>{skill.name}</span>
                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => toggleSkill(skill.id)}
                                aria-label={`Hapus ${skill.name}`}
                                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#C81E1E] transition hover:bg-[#C81E1E] hover:text-white disabled:opacity-50"
                            >
                                ×
                            </button>
                        </span>
                    ))}
                </div>
            )}

            <input
                type="search"
                value={search}
                disabled={disabled}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari keahlian (misal: memasak, kasir, bookkeeping, excel)..."
                aria-label="Cari keahlian"
                className="w-full rounded-lg border border-[#D6CFC9] bg-white px-3 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#C81E1E] focus:outline-none disabled:opacity-60"
            />

            <div
                className="flex flex-wrap gap-1.5"
                role="tablist"
                aria-label="Filter kategori keahlian"
            >
                {categories.map((cat) => {
                    const active = activeCategory === cat;
                    return (
                        <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            disabled={disabled}
                            onClick={() => setActiveCategory(cat)}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                                active
                                    ? "bg-[#18181B] text-white"
                                    : "border border-[#D6CFC9] bg-white text-[#52525B] hover:border-[#18181B] hover:text-[#18181B]"
                            }`}
                        >
                            {cat}
                        </button>
                    );
                })}
            </div>

            <div className="max-h-56 overflow-y-auto rounded-lg border border-[#E7E2DE] bg-white p-2.5">
                {filteredSkills.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#71717A]">
                        Tidak ada keahlian yang cocok dengan pencarian &ldquo;
                        {search}&rdquo;.
                    </p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {filteredSkills.map((skill) => {
                            const isSelected = selectedSet.has(skill.id);
                            const isBlocked =
                                disabled || (!isSelected && limitReached);
                            return (
                                <button
                                    key={skill.id}
                                    type="button"
                                    aria-pressed={isSelected}
                                    disabled={isBlocked}
                                    onClick={() => toggleSkill(skill.id)}
                                    title={
                                        !isSelected && limitReached
                                            ? `Maksimal ${maxSkills} keahlian`
                                            : skill.category
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition ${
                                        isSelected
                                            ? "border-[#C81E1E] bg-[#FDF2F2] text-[#C81E1E]"
                                            : isBlocked
                                              ? "cursor-not-allowed border-[#E7E2DE] bg-[#FAF9F7] text-[#A1A1AA]"
                                              : "border-[#D6CFC9] bg-white text-[#3F3F46] hover:border-[#C81E1E] hover:bg-[#FDF2F2]/40 hover:text-[#18181B]"
                                    }`}
                                >
                                    {isSelected && (
                                        <span aria-hidden="true">✓</span>
                                    )}
                                    <span>{skill.name}</span>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {error && (
                <p className="text-xs text-[#C81E1E]" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
}
