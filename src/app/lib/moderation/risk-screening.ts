import crypto from "crypto";
import type { RiskSeverity } from "@/app/lib/moderation/constants";

export type JobRiskScreeningInput = {
    title: string;
    description: string;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryPeriod: string | null;
};

export type JobRiskScreeningResult = {
    flagged: boolean;
    severity: RiskSeverity;
    reasons: string[];
};

const UPFRONT_FEE_PATTERNS: RegExp[] = [
    /\bbiaya\s*(admin|administrasi|pendaftaran|registrasi|pelatihan|training|seragam|masuk)\b/i,
    /\buang\s*(jaminan|pendaftaran|muka|deposit|admin|pangkal)\b/i,
    /\btransfer\s*(dulu|terlebih\s*dahulu|awal|biaya|dp)\b/i,
    /\bbayar\s*(di\s*awal|dulu|sebelum\s*(kerja|interview|wawancara))\b/i,
    /\b(upfront\s*fee|registration\s*fee|deposit\s*required|pay\s*before\s*starting)\b/i,
];

const EXTERNAL_IDENTITY_PATTERNS: RegExp[] = [
    /\b(ktp|e-ktp|nik|paspor|passport|kk|kartu\s*keluarga|sim)\b/i,
];

const EXTERNAL_CHAT_PATTERNS: RegExp[] = [
    /\b(wa|whatsapp|whats\s*app|telegram|tele|dm|japri|chat\s*pribadi|inbox)\b/i,
    /\b(\+62|62|0)8\d{7,12}\b/,
];

const SEND_PHOTO_PATTERNS: RegExp[] = [
    /\b(kirim|foto|fotokan|lampirkan|send|upload|serahkan|tahan|titip)\b/i,
];

const SALARY_THRESHOLDS: Record<string, number> = {
    hour: 500_000, // > Rp 500k/hour
    day: 5_000_000, // > Rp 5M/day
    week: 25_000_000, // > Rp 25M/week
    month: 50_000_000, // > Rp 50M/month
    project: 100_000_000, // > Rp 100M/project
};

/**
 * Lightweight informal-labor pre-screening for new/edited job listings.
 * Flags upfront fee demands, external KTP/passport photo collection via WA/Telegram,
 * and unrealistically inflated pay rates.
 */
export function screenJobListingRisk(
    input: JobRiskScreeningInput
): JobRiskScreeningResult {
    const combinedText = `${input.title}\n${input.description}`;
    const reasons: string[] = [];

    if (UPFRONT_FEE_PATTERNS.some((re) => re.test(combinedText))) {
        reasons.push(
            "Terdeteksi indikasi permintaan biaya pendaftaran / transfer di muka."
        );
    }

    const mentionsIdentityDoc = EXTERNAL_IDENTITY_PATTERNS.some((re) =>
        re.test(combinedText)
    );
    const mentionsExternalChat = EXTERNAL_CHAT_PATTERNS.some((re) =>
        re.test(combinedText)
    );
    const mentionsSendOrHold = SEND_PHOTO_PATTERNS.some((re) =>
        re.test(combinedText)
    );

    if (mentionsIdentityDoc && (mentionsExternalChat || mentionsSendOrHold)) {
        reasons.push(
            "Terdeteksi permintaan pengiriman atau penahanan KTP/paspor/dokumen identitas."
        );
    }

    const maxPay = Math.max(input.salaryMin ?? 0, input.salaryMax ?? 0);
    if (maxPay > 0) {
        const periodKey = input.salaryPeriod || "month";
        const threshold =
            SALARY_THRESHOLDS[periodKey] ?? SALARY_THRESHOLDS.month;
        if (maxPay > threshold) {
            reasons.push(
                `Nominal gaji sangat tidak wajar (${maxPay.toLocaleString("id-ID")} / ${periodKey}).`
            );
        }
    }

    if (reasons.length === 0) {
        return { flagged: false, severity: "low", reasons: [] };
    }

    return {
        flagged: true,
        severity: "high",
        reasons,
    };
}

/**
 * Hashes client IP from reverse proxy headers with a server-side salt.
 * Raw IP addresses are never stored in the database.
 */
export function hashClientIp(request: Request): string | null {
    const forwardedFor = request.headers.get("x-forwarded-for");
    const rawIp =
        forwardedFor?.split(",")[0]?.trim() ||
        request.headers.get("x-real-ip")?.trim() ||
        "";

    if (!rawIp) return null;

    const salt =
        process.env.IP_HASH_SALT ||
        process.env.NEXT_PUBLIC_SUPABASE_URL ||
        "careerplace-ip-salt";

    return crypto
        .createHash("sha256")
        .update(`${salt}:${rawIp}`)
        .digest("hex")
        .slice(0, 32);
}
