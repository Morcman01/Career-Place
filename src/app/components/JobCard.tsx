"use client";

import {
  getJobTypeLabel,
  type JobListingItem,
} from "@/app/lib/jobs/constants";
import {
  formatDistanceKm,
  formatWageShort,
} from "@/app/components/job-format";

type JobCardProps = {
  job: JobListingItem;
  saved: boolean;
  onToggleSave: (jobId: string) => void;
  onOpen: (job: JobListingItem) => void;
};

export default function JobCard({
  job,
  saved,
  onToggleSave,
  onOpen,
}: JobCardProps) {
  const wage = formatWageShort(job);
  const meta = [
    job.city,
    job.province,
    job.distance_km !== null ? formatDistanceKm(job.distance_km) : null,
    getJobTypeLabel(job.job_type),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      className="job-tile"
      role="button"
      tabIndex={0}
      aria-label={`Lihat detail ${job.title}`}
      onClick={() => onOpen(job)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(job);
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
        <div className="tile-source">
          <span className="tile-shop">
            {job.category?.name ?? "Lowongan"}
            {job.is_urgent && <span className="tile-badge-urgent">Urgent</span>}
          </span>
          <span className="tile-meta">{meta}</span>
        </div>

        <button
          type="button"
          className={`btn-bookmark${saved ? " saved" : ""}`}
          aria-pressed={saved}
          aria-label={saved ? "Hapus dari tersimpan" : "Simpan loker"}
          title={saved ? "Hapus dari tersimpan" : "Simpan loker"}
          onClick={(event) => {
            event.stopPropagation();
            onToggleSave(job.id);
          }}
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
      </div>

      <div className="tile-center">
        <h2 className="tile-title">{job.title}</h2>
        <p className="tile-summary">{job.description}</p>
      </div>

      <div className="tile-bottom">
        <div className="tile-wage">
          {wage.main} {wage.unit && <span>{wage.unit}</span>}
        </div>
        <div className="tile-side">
          <span className="tile-workers">Butuh {job.workers_needed} orang</span>
          <span className="tile-cue">Lihat detail ↗</span>
        </div>
      </div>
    </article>
  );
}
