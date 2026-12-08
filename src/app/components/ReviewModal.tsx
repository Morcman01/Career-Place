"use client";

import { useState, type FormEvent } from "react";
import type { ReviewRole } from "@/app/lib/dashboard/types";

export type ReviewModalTarget = {
    applicationId: string;
    jobTitle: string;
    targetName: string;
    revieweeRole: ReviewRole;
};

type ReviewModalProps = {
    target: ReviewModalTarget | null;
    onClose: () => void;
    onSubmitted: (result: {
        applicationId: string;
        review: {
            id: string;
            rating: number;
            comment: string | null;
            createdAt: string;
        };
    }) => void;
};

export function StarDisplay({
    rating,
    size = "sm",
}: {
    rating: number;
    size?: "sm" | "md";
}) {
    const dim = size === "md" ? "h-5 w-5" : "h-4 w-4";
    return (
        <span
            className="inline-flex items-center gap-0.5"
            aria-label={`${rating} dari 5 bintang`}
        >
            {[1, 2, 3, 4, 5].map((star) => (
                <svg
                    key={star}
                    className={`${dim} ${
                        star <= Math.round(rating)
                            ? "text-amber-400"
                            : "text-gray-200"
                    }`}
                    fill="currentColor"
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                >
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
            ))}
        </span>
    );
}

export default function ReviewModal({
    target,
    onClose,
    onSubmitted,
}: ReviewModalProps) {
    const [rating, setRating] = useState(5);
    const [hoveredStar, setHoveredStar] = useState<number | null>(null);
    const [comment, setComment] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    if (!target) return null;

    const activeStars = hoveredStar ?? rating;
    const roleLabel =
        target.revieweeRole === "worker" ? "Pekerja" : "Pemberi Kerja";

    async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (!target || submitting) return;

        setError("");
        setSubmitting(true);
        try {
            const res = await fetch("/api/reviews", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    applicationId: target.applicationId,
                    rating,
                    comment: comment.trim(),
                }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.review) {
                setError(data.error ?? "Gagal mengirim rating dan ulasan.");
                setSubmitting(false);
                return;
            }

            onSubmitted({
                applicationId: target.applicationId,
                review: {
                    id: data.review.id,
                    rating: data.review.rating,
                    comment: data.review.comment ?? null,
                    createdAt: data.review.createdAt,
                },
            });
            setRating(5);
            setComment("");
            setSubmitting(false);
            onClose();
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setSubmitting(false);
        }
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
            <div className="w-full max-w-md rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-xl">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3
                            id="review-modal-title"
                            className="text-base font-semibold text-[#18181B]"
                        >
                            Beri Rating & Ulasan
                        </h3>
                        <p className="mt-1 text-xs text-[#71717A]">
                            Menilai{" "}
                            <span className="font-medium text-[#18181B]">
                                {target.targetName}
                            </span>{" "}
                            sebagai{" "}
                            <span className="font-medium text-[#C81E1E]">
                                {roleLabel}
                            </span>
                        </p>
                        <p className="mt-0.5 text-xs text-[#71717A]">
                            Pekerjaan: {target.jobTitle}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="text-xs text-[#71717A] hover:text-[#52525B]"
                    >
                        Tutup
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                    <div>
                        <label className="block text-xs font-medium text-[#52525B]">
                            Jumlah Bintang
                        </label>
                        <div className="mt-2 flex items-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                    key={star}
                                    type="button"
                                    onClick={() => setRating(star)}
                                    onMouseEnter={() => setHoveredStar(star)}
                                    onMouseLeave={() => setHoveredStar(null)}
                                    aria-label={`${star} bintang`}
                                    className="rounded p-1 transition hover:scale-110"
                                >
                                    <svg
                                        className={`h-7 w-7 ${
                                            star <= activeStars
                                                ? "text-amber-400"
                                                : "text-gray-200"
                                        }`}
                                        fill="currentColor"
                                        viewBox="0 0 20 20"
                                    >
                                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                    </svg>
                                </button>
                            ))}
                            <span className="ml-2 text-sm font-semibold text-[#18181B]">
                                {rating} / 5
                            </span>
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="review-comment"
                            className="block text-xs font-medium text-[#52525B]"
                        >
                            Ulasan (opsional)
                        </label>
                        <textarea
                            id="review-comment"
                            rows={3}
                            maxLength={1000}
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            placeholder="Ceritakan pengalaman kerja samamu..."
                            className="w-full rounded-lg border border-[#D6CFC9] px-3 py-2 text-sm text-[#18181B] focus:border-[#C81E1E] focus:outline-none"
                        />
                    </div>

                    {error && <p className="text-xs text-[#C81E1E]">{error}</p>}

                    <div className="flex items-center justify-end gap-2 border-t border-[#E7E2DE] pt-3">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={submitting}
                            className="rounded-lg border border-[#D6CFC9] bg-white px-4 py-2 text-sm font-medium text-[#52525B] hover:bg-[#FAF9F7] disabled:opacity-60"
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            disabled={submitting}
                            className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                        >
                            {submitting ? "Mengirim..." : "Kirim Rating"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
