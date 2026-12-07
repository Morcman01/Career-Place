type AntennaeProps = {
  className?: string;
};

export default function Antennae({ className = "card-antennae" }: AntennaeProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 84 38"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="34" cy="36" rx="4.5" ry="2.4" fill="#18181B" />
      <ellipse cx="50" cy="36" rx="4.5" ry="2.4" fill="#18181B" />

      <g className="ant-l">
        <path
          d="M34 36 C32 24, 28 17, 22 14 C16 11, 12 10, 9 11"
          stroke="#C81E1E"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M22 14 C16 11, 12 10, 9 11"
          stroke="#A31616"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle
          cx="22.5"
          cy="14.2"
          r="2.6"
          fill="#18181B"
          stroke="#FFFFFF"
          strokeWidth="1"
        />
        <circle
          cx="8.5"
          cy="11"
          r="4.2"
          fill="#C81E1E"
          stroke="#18181B"
          strokeWidth="1.5"
        />
        <circle cx="7.4" cy="9.8" r="1.1" fill="#FFFFFF" opacity="0.85" />
      </g>

      <g className="ant-r">
        <path
          d="M50 36 C52 24, 56 17, 62 14 C68 11, 72 10, 75 11"
          stroke="#C81E1E"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M62 14 C68 11, 72 10, 75 11"
          stroke="#A31616"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle
          cx="61.5"
          cy="14.2"
          r="2.6"
          fill="#18181B"
          stroke="#FFFFFF"
          strokeWidth="1"
        />
        <circle
          cx="75.5"
          cy="11"
          r="4.2"
          fill="#C81E1E"
          stroke="#18181B"
          strokeWidth="1.5"
        />
        <circle cx="74.4" cy="9.8" r="1.1" fill="#FFFFFF" opacity="0.85" />
      </g>
    </svg>
  );
}
