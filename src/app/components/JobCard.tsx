"use client";

import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";
import ReportButton from "@/app/components/ReportButton";
import {
    getJobTypeLabel,
    type JobListingItem,
} from "@/app/lib/jobs/constants";
import {
    formatDistanceKm,
    formatWageShort,
} from "@/app/components/job-format";
import { getPublicProfileDisplayName } from "@/app/lib/dashboard/types";

type JobCardProps = {
    job: JobListingItem;
    currentUserId?: string;
    saved?: boolean;
    onToggleSave?: (jobId: string) => void;
};

export default function JobCard({
    job,
    currentUserId,
    saved = false,
    onToggleSave,
}: JobCardProps) {
    const router = useRouter();
    const wage = formatWageShort(job);
    const employerName = getPublicProfileDisplayName(job.employer);
    const isOwner = Boolean(currentUserId && currentUserId === job.employer_id);

    const meta = [
        job.category?.name,
        `${job.city}, ${job.province}`,
        job.distance_km !== null ? formatDistanceKm(job.distance_km) : null,
        getJobTypeLabel(job.job_type),
    ]
        .filter(Boolean)
        .join(" · ");

    function handleOpen() {
        router.push(`/jobs/${job.id}`);
    }

    return (
        <article
            className="job-tile"
            role="button"
            tabIndex={0}
            aria-label={`Lihat detail ${job.title}`}
            onClick={handleOpen}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleOpen();
                }
            }}
        >
            <svg
                className="tile-antennae"
                viewBox="0 0 30 12"
                fill="none"
                aria-hidden="true"
            >
                <g className="ant-l">
                    <path
                        d="M11 11.5 C10 6, 7 3, 2.5 3"
                        stroke="#C81E1E"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                    />
                    <circle cx="2.5" cy="3" r="1.6" fill="#C81E1E" />
                </g>
                <g className="ant-r">
                    <path
                        d="M19 11.5 C20 6, 23 3, 27.5 3"
                        stroke="#C81E1E"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                    />
                    <circle cx="27.5" cy="3" r="1.6" fill="#C81E1E" />
                </g>
            </svg>

            <div className="tile-top">
                <div className="tile-employer-row">
                    <UserAvatar
                        name={employerName}
                        avatarUrl={job.employer?.avatar_url ?? null}
                        size="sm"
                    />
                    <div className="tile-source">
                        <span className="tile-shop">
                            {employerName}
                            {job.is_urgent && (
                                <span className="tile-badge-urgent">Urgent</span>
                            )}
                        </span>
                        <span className="tile-meta">{meta}</span>
                    </div>
                </div>

                <div
                    className="tile-top-actions"
                    onClick={(event) => event.stopPropagation()}
                >
                    {!isOwner && (
                        <ReportButton
                            targetType="job"
                            targetId={job.id}
                            targetLabel={job.title}
                            compact
                        />
                    )}
                    {onToggleSave && (
                        <button
                            type="button"
                            className={`btn-bookmark${saved ? " saved" : ""}`}
                            aria-pressed={saved}
                            aria-label={
                                saved ? "Hapus dari tersimpan" : "Simpan loker"
                            }
                            title={
                                saved ? "Hapus dari tersimpan" : "Simpan loker"
                            }
                            onClick={() => onToggleSave(job.id)}
                        >
                            <svg
                                width="17"
                                height="17"
                                viewBox="0 0 20 20"
                                fill={saved ? "#C81E1E" : "none"}
                                aria-hidden="true"
                            >
                                <path
                                    d="M5 3.5C5 2.67 5.67 2 6.5 2H13.5C14.33 2 15 2.67 15 3.5V17.5L10 14.3L5 17.5V3.5Z"
                                    stroke="currentColor"
                                    strokeWidth="1.7"
                                    strokeLinejoin="round"
                                />
                            </svg>
                        </button>
                    )}
                </div>
            </div>

<div className="tile-center">
    <h2 className="tile-title">{job.title}</h2>
    <p className="tile-summary">{job.description}</p>
</div>

{job.recommendation && (
    <div className="job-recommendation">

        <div className="job-recommendation-header">
            <span className="job-recommendation-label">
                <span aria-hidden="true">✦</span>
                Skor Kecocokan
            </span>

            <span className="job-recommendation-score">
                {job.recommendation.score.toLocaleString(
                    "id-ID",
                    {
                        maximumFractionDigits: 1,
                    }
                )}
                <small>/100</small>
            </span>
        </div>

        <div
            className="job-recommendation-track"
            role="progressbar"
            aria-label="Skor kecocokan pekerjaan"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={job.recommendation.score}
        >
            <div
                className="job-recommendation-fill"
                style={{
                    width: `${job.recommendation.score}%`,
                }}
            />
        </div>

        {job.recommendation.reasons.length > 0 ? (
            <div className="job-recommendation-reasons">

                {job.recommendation.reasons
                    .slice(0, 3)
                    .map((reason) => (
                        <span
                            key={reason}
                            className="job-recommendation-reason"
                        >
                            <span aria-hidden="true">✓</span>
                            {reason}
                        </span>
                    ))}
            </div>
        ) : (
            <p className="job-recommendation-fallback">
                Berdasarkan informasi pekerjaan yang tersedia.
            </p>
        )}
    </div>
)}

            <div className="tile-bottom">
                <div className="tile-wage">
                    {wage.main} {wage.unit && <span>{wage.unit}</span>}
                </div>
                <div className="tile-side">
                    <span className="tile-workers">
                        Butuh {job.workers_needed} orang · {job.applicant_count}{" "}
                        pelamar
                    </span>
                    <span className="tile-cue">Lihat detail ↗</span>
                </div>
            </div>
        </article>
    );
}
