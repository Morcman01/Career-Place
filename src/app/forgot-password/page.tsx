"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Antennae from "@/app/components/Antennae";
import BrandLogo from "@/app/components/BrandLogo";

type ResetStep = "request" | "verify" | "reset";

function EyeIcon({ open }: { open: boolean }) {
    if (open) {
        return (
            <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
            >
                <path
                    d="M3 3L21 21M10.6 10.7A3 3 0 0 0 13.3 13.4M6.7 6.8C4.8 8 3.2 9.8 2 12C4.5 16.5 8 18.5 12 18.5C13.9 18.5 15.6 18 17.2 17.1M9.9 5.7C10.6 5.6 11.3 5.5 12 5.5C16 5.5 19.5 7.5 22 12C21.3 13.3 20.4 14.4 19.4 15.3"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>
        );
    }

    return (
        <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
        >
            <path
                d="M2 12C4.5 7.5 8 5.5 12 5.5C16 5.5 19.5 7.5 22 12C19.5 16.5 16 18.5 12 18.5C8 18.5 4.5 16.5 2 12Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
            />
            <circle
                cx="12"
                cy="12"
                r="3"
                stroke="currentColor"
                strokeWidth="1.8"
            />
        </svg>
    );
}

function ForgotPasswordForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const expiredQuery = searchParams.get("expired") === "1";

    const [step, setStep] = useState<ResetStep>("request");
    const [checkingStatus, setCheckingStatus] = useState(true);
    const [email, setEmail] = useState("");
    const [verifiedEmailLabel, setVerifiedEmailLabel] = useState("");
    const [otp, setOtp] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [cooldown, setCooldown] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");

    // Restore active OTP-verified recovery session if user reloads on Step 3
    useEffect(() => {
        let cancelled = false;

        async function checkRecoveryStatus() {
            try {
                const res = await fetch("/api/auth/forgot-password/status", {
                    cache: "no-store",
                });
                const data = await res.json().catch(() => ({}));
                if (cancelled) return;

                if (data.active) {
                    setVerifiedEmailLabel(data.maskedEmail ?? "");
                    setStep("reset");
                    setInfo(
                        "Kode OTP sudah terverifikasi. Silakan buat kata sandi barumu."
                    );
                } else if (data.expired || expiredQuery) {
                    setError(
                        "Sesi verifikasi OTP sudah kedaluwarsa. Silakan minta kode OTP baru."
                    );
                }
            } catch {
                if (!cancelled && expiredQuery) {
                    setError(
                        "Sesi verifikasi OTP sudah kedaluwarsa. Silakan minta kode OTP baru."
                    );
                }
            } finally {
                if (!cancelled) {
                    setCheckingStatus(false);
                }
            }
        }

        checkRecoveryStatus();
        return () => {
            cancelled = true;
        };
    }, [expiredQuery]);

    // Resend OTP countdown timer
    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = setInterval(() => {
            setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldown]);

    async function requestOtp(targetEmail: string, isResend = false) {
        setError("");
        setInfo("");
        setLoading(true);

        try {
            const res = await fetch("/api/auth/forgot-password/request", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: targetEmail.trim() }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setError(
                    data.error ?? "Gagal mengirim kode OTP. Silakan coba lagi."
                );
                if (typeof data.retryAfterSeconds === "number") {
                    setCooldown(data.retryAfterSeconds);
                }
                setLoading(false);
                return;
            }

            setCooldown(
                typeof data.cooldownSeconds === "number"
                    ? data.cooldownSeconds
                    : 60
            );
            setInfo(
                data.info ??
                    (isResend
                        ? "Kode OTP baru telah dikirim jika email terdaftar."
                        : "Jika email terdaftar, kode OTP telah dikirim ke inbox atau folder spam kamu.")
            );
            setStep("verify");
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
        } finally {
            setLoading(false);
        }
    }

    async function handleRequestSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!email.trim()) {
            setError("Email wajib diisi.");
            return;
        }
        await requestOtp(email, false);
    }

    async function handleVerifySubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError("");
        setInfo("");

        const cleanOtp = otp.replace(/\D/g, "");
        if (cleanOtp.length < 6 || cleanOtp.length > 8) {
            setError("Masukkan 6 sampai 8 digit kode OTP dari email.");
            return;
        }

        setLoading(true);
        try {
            const res = await fetch("/api/auth/forgot-password/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: email.trim(),
                    token: cleanOtp,
                }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setError(
                    data.error ?? "Kode OTP tidak valid atau sudah kedaluwarsa."
                );
                setLoading(false);
                return;
            }

            setVerifiedEmailLabel(data.maskedEmail ?? email.trim());
            setOtp("");
            setStep("reset");
            setInfo(
                "Verifikasi berhasil. Silakan masukkan kata sandi barumu."
            );
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
        } finally {
            setLoading(false);
        }
    }

    async function handleResetSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError("");
        setInfo("");

        if (password.length < 8) {
            setError("Kata sandi minimal 8 karakter.");
            return;
        }
        if (password.length > 128) {
            setError("Kata sandi maksimal 128 karakter.");
            return;
        }
        if (password !== confirmPassword) {
            setError("Konfirmasi kata sandi tidak cocok.");
            return;
        }

        setLoading(true);
        try {
            const res = await fetch("/api/auth/forgot-password/reset", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password, confirmPassword }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setError(
                    data.error ??
                        "Gagal memperbarui kata sandi. Silakan coba lagi."
                );
                if (data.expired) {
                    setStep("request");
                    setPassword("");
                    setConfirmPassword("");
                }
                setLoading(false);
                return;
            }

            router.replace(data.redirectTo ?? "/login?reset=success");
            router.refresh();
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setLoading(false);
        }
    }

    async function handleCancelRecovery() {
        setLoading(true);
        try {
            await fetch("/api/auth/logout", { method: "POST" });
        } catch {
            // Ignore network error and still route to /login
        } finally {
            router.replace("/login");
            router.refresh();
        }
    }

    const stepIndex = step === "request" ? 1 : step === "verify" ? 2 : 3;

    return (
        <section
            className="auth-card"
            aria-label="Formulir Reset Kata Sandi Careerplace"
        >
            <Antennae />

            <div className="auth-header">
                <h1>
                    Reset <em>kata sandi</em>
                </h1>
                <p>
                    {step === "request"
                        ? "Masukkan email akunmu untuk menerima kode OTP verifikasi."
                        : step === "verify"
                          ? "Masukkan kode OTP yang dikirim ke emailmu."
                          : "Buat kata sandi baru untuk mengamankan akunmu."}
                </p>
            </div>

            <div className="otp-stepper" aria-label="Tahap reset kata sandi">
                <div
                    className={`otp-step ${stepIndex === 1 ? "active" : "done"}`}
                >
                    <span>1. Email</span>
                </div>
                <div
                    className={`otp-step ${
                        stepIndex === 2
                            ? "active"
                            : stepIndex > 2
                              ? "done"
                              : ""
                    }`}
                >
                    <span>2. OTP</span>
                </div>
                <div className={`otp-step ${stepIndex === 3 ? "active" : ""}`}>
                    <span>3. Sandi Baru</span>
                </div>
            </div>

            {checkingStatus ? (
                <p className="field-hint" style={{ textAlign: "center" }}>
                    Memeriksa sesi verifikasi...
                </p>
            ) : step === "request" ? (
                <form className="auth-form" onSubmit={handleRequestSubmit}>
                    <div className="field-group">
                        <label htmlFor="reset-email">Email Terdaftar</label>
                        <input
                            id="reset-email"
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="nama@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="field-input"
                            disabled={loading}
                        />
                    </div>

                    {error && (
                        <p className="form-error" role="alert">
                            {error}
                        </p>
                    )}
                    {info && (
                        <p className="form-info" role="status">
                            {info}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="btn-primary btn-block"
                    >
                        {loading ? "Mengirim kode..." : "Kirim Kode OTP"}
                    </button>
                </form>
            ) : step === "verify" ? (
                <form className="auth-form" onSubmit={handleVerifySubmit}>
                    <div className="onboarding-note" style={{ marginTop: 0 }}>
                        Kode OTP dikirim ke <strong>{email.trim()}</strong>.{" "}
                        <button
                            type="button"
                            className="btn-text-link"
                            disabled={loading}
                            onClick={() => {
                                setStep("request");
                                setOtp("");
                                setError("");
                                setInfo("");
                            }}
                        >
                            Ubah email
                        </button>
                    </div>

                    <div className="field-group">
                        <label htmlFor="otp-code">Kode OTP Email</label>
                        <input
                            id="otp-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            required
                            maxLength={8}
                            placeholder="000000"
                            value={otp}
                            onChange={(e) =>
                                setOtp(
                                    e.target.value
                                        .replace(/\D/g, "")
                                        .slice(0, 8)
                                )
                            }
                            className="field-input otp-input"
                            disabled={loading}
                        />
                        <div className="otp-meta-row">
                            <span className="field-hint">
                                Cek folder Inbox atau Spam emailmu.
                            </span>
                            <button
                                type="button"
                                className="btn-text-link"
                                disabled={loading || cooldown > 0}
                                onClick={() => requestOtp(email, true)}
                            >
                                {cooldown > 0
                                    ? `Kirim ulang (${cooldown}d)`
                                    : "Kirim ulang OTP"}
                            </button>
                        </div>
                    </div>

                    {error && (
                        <p className="form-error" role="alert">
                            {error}
                        </p>
                    )}
                    {info && (
                        <p className="form-info" role="status">
                            {info}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={loading || otp.length < 6}
                        className="btn-primary btn-block"
                    >
                        {loading ? "Memverifikasi..." : "Verifikasi Kode OTP"}
                    </button>
                </form>
            ) : (
                <form className="auth-form" onSubmit={handleResetSubmit}>
                    {verifiedEmailLabel && (
                        <div
                            className="onboarding-note"
                            style={{ marginTop: 0 }}
                        >
                            Akun terverifikasi:{" "}
                            <strong>{verifiedEmailLabel}</strong>
                        </div>
                    )}

                    <div className="field-group">
                        <label htmlFor="new-password">Kata Sandi Baru</label>
                        <div className="input-wrap">
                            <input
                                id="new-password"
                                type={showPassword ? "text" : "password"}
                                required
                                autoComplete="new-password"
                                placeholder="Minimal 8 karakter"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="field-input has-toggle"
                                disabled={loading}
                            />
                            <button
                                type="button"
                                className="btn-eye"
                                onClick={() =>
                                    setShowPassword((prev) => !prev)
                                }
                                aria-label={
                                    showPassword
                                        ? "Sembunyikan kata sandi baru"
                                        : "Tampilkan kata sandi baru"
                                }
                            >
                                <EyeIcon open={showPassword} />
                            </button>
                        </div>
                        <p className="field-hint">Minimal 8 karakter.</p>
                    </div>

                    <div className="field-group">
                        <label htmlFor="confirm-password">
                            Konfirmasi Kata Sandi Baru
                        </label>
                        <div className="input-wrap">
                            <input
                                id="confirm-password"
                                type={showConfirmPassword ? "text" : "password"}
                                required
                                autoComplete="new-password"
                                placeholder="Ulangi kata sandi baru"
                                value={confirmPassword}
                                onChange={(e) =>
                                    setConfirmPassword(e.target.value)
                                }
                                className="field-input has-toggle"
                                disabled={loading}
                            />
                            <button
                                type="button"
                                className="btn-eye"
                                onClick={() =>
                                    setShowConfirmPassword((prev) => !prev)
                                }
                                aria-label={
                                    showConfirmPassword
                                        ? "Sembunyikan konfirmasi kata sandi"
                                        : "Tampilkan konfirmasi kata sandi"
                                }
                            >
                                <EyeIcon open={showConfirmPassword} />
                            </button>
                        </div>
                    </div>

                    {error && (
                        <p className="form-error" role="alert">
                            {error}
                        </p>
                    )}
                    {info && (
                        <p className="form-info" role="status">
                            {info}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="btn-primary btn-block"
                    >
                        {loading
                            ? "Menyimpan kata sandi..."
                            : "Simpan Kata Sandi Baru"}
                    </button>

                    <button
                        type="button"
                        disabled={loading}
                        onClick={handleCancelRecovery}
                        className="btn-secondary btn-block"
                    >
                        Batalkan &amp; Kembali ke Masuk
                    </button>
                </form>
            )}

            {step !== "reset" && (
                <div className="auth-foot">
                    Ingat kata sandimu? <Link href="/login">Masuk</Link>
                </div>
            )}
        </section>
    );
}

export default function ForgotPasswordPage() {
    return (
        <div className="page-shell">
            <header className="site-header static-header">
                <div className="container nav-wrap">
                    <BrandLogo />
                </div>
            </header>

            <main className="auth-main">
                <Suspense fallback={null}>
                    <ForgotPasswordForm />
                </Suspense>
            </main>
        </div>
    );
}
