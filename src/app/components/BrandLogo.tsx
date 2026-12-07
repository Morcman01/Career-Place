import Image from "next/image";
import Link from "next/link";

export default function BrandLogo() {
  return (
    <Link href="/" className="brand" aria-label="Careerplace — Beranda">
      <span className="brand-avatar">
        <Image
          src="/images/mascot-antena.jpg"
          alt="Maskot Careerplace"
          width={40}
          height={40}
          className="mascot-img"
          priority
        />
      </span>
      <span>
        <span className="brand-wordmark">
          <svg
            className="brand-c-svg"
            viewBox="0 0 22 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M14.5 6.8 L17.4 2.8 L20.2 2.2"
              stroke="#C81E1E"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M11.6 6 L12.6 2.2 L10.2 1.4"
              stroke="#18181B"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <circle cx="20.2" cy="2.2" r="1.3" fill="#C81E1E" />
            <path
              d="M16.8 17.5 C15.4 19.4 13.1 20.5 10.4 20.5 C5.9 20.5 2.8 17.3 2.8 12.9 C2.8 8.5 5.9 5.3 10.4 5.3 C13.1 5.3 15.3 6.4 16.6 8.2 L13.8 10.1 C13 8.8 11.8 8.2 10.4 8.2 C7.8 8.2 6.1 10.1 6.1 12.9 C6.1 15.7 7.8 17.6 10.4 17.6 C11.9 17.6 13.1 16.9 13.9 15.6 L16.8 17.5 Z"
              fill="#18181B"
            />
          </svg>
          areer<span className="brand-red">place</span>
        </span>
        <span className="brand-sub">Kerja non-formal &amp; shift harian</span>
      </span>
    </Link>
  );
}
