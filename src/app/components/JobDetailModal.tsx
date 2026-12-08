"use client";

import { useEffect } from "react";
import Image from "next/image";
import Antennae from "@/app/components/Antennae";
import {
  getJobTypeLabel,
  type JobListingItem,
} from "@/app/lib/jobs/constants";
import {
  formatDateId,
  formatDistanceKm,
  formatWageShort,
} from "@/app/components/job-format";

type JobDetailModalProps = {
  job: JobListingItem;
  onClose: () => void;
  onContact: () => void;
};

export default function JobDetailModal({
  job,
  onClose,
  onContact,
}: JobDetailModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const wage = formatWageShort(job);
  const distanceLabel =
    job.distance_km !== null ? `${formatDistanceKm(job.distance_km)} · ` : "";
  const locationLine = [
    job.address,
    `${job.city}, ${job.province}`,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div
      className="modal-bg open"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail lowongan ${job.title}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <Antennae className="modal-antennae" />

        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Tutup"
        >
          ✕
        </button>

        <div className="modal-scroll">
          <div className="modal-kicker">
            {job.category?.name ?? "Lowongan"}
            {job.is_urgent ? " · Urgent" : ""}
          </div>
          <h2 className="modal-title">{job.title}</h2>
          <p className="modal-meta">
            {distanceLabel}
            {locationLine}
          </p>
          <p className="modal-desc">{job.description}</p>

          <div className="modal-info-box">
            <div className="modal-info-row">
              <span>Upah</span>
              <strong className="wage-red">
                {wage.main} {wage.unit}
              </strong>
            </div>
            <div className="modal-info-row">
              <span>Jenis pekerjaan</span>
              <strong>{getJobTypeLabel(job.job_type)}</strong>
            </div>
            <div className="modal-info-row">
              <span>Kebutuhan</span>
              <strong>Butuh {job.workers_needed} orang</strong>
            </div>
            <div className="modal-info-row">
              <span>Mulai kerja</span>
              <strong>{formatDateId(job.start_date)}</strong>
            </div>
            {job.category && (
              <div className="modal-info-row">
                <span>Kategori</span>
                <strong>{job.category.name}</strong>
              </div>
            )}
          </div>

          <div className="modal-mascot-guide">
            <Image
              src="/images/mascot-antena.jpg"
              alt="Si Antena Careerplace"
              width={54}
              height={54}
              className="mascot-img"
            />
            <div className="mascot-bubble">
              <strong className="mascot-bubble-title">Tips Si Antena</strong>
              <span>
                <MascotTip job={job} />
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn-primary btn-block"
            onClick={onContact}
          >
            Hubungi Pemilik
          </button>
        </div>
      </div>
    </div>
  );
}

function MascotTip({ job }: { job: JobListingItem }) {
  const distance =
    job.distance_km !== null
      ? formatDistanceKm(job.distance_km)
      : null;
  const startDate = job.start_date ? formatDateId(job.start_date) : "segera";

  if (job.is_urgent && job.distance_km !== null && job.distance_km <= 5) {
    return (
      <>
        Loker ini lagi <strong>Urgent</strong> dan cuma {distance} dari
        lokasimu! Slot butuh {job.workers_needed} orang — langsung hubungi
        pemilik hari ini.
      </>
    );
  }
  if (job.is_urgent) {
    return (
      <>
        Posisi ini bertanda <strong>Urgent</strong> dengan mulai kerja{" "}
        {startDate}. Butuh {job.workers_needed} orang, jadi langsung sapa
        pemilik sebelum slotnya penuh!
      </>
    );
  }
  if (job.distance_km !== null && job.distance_km <= 5) {
    return (
      <>
        Dekat banget dari domisilimu (cuma {distance} di {job.city})! Ongkos
        aman — klik tombol di bawah buat langsung ngobrol dengan pemilik.
      </>
    );
  }
  return (
    <>
      Lowongan ini butuh {job.workers_needed} orang dan mulai kerja{" "}
      {startDate}. Siapkan jadwalmu lalu langsung hubungi pemilik untuk tanya
      detail shiftnya.
    </>
  );
}
