"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Antennae from "@/app/components/Antennae";
import BrandLogo from "@/app/components/BrandLogo";
import GoogleAuthButton from "@/app/components/GoogleAuthButton";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
    oauth_denied: "Login dengan Google dibatalkan atau ditolak.",
    oauth_failed: "Gagal memverifikasi sesi login. Silakan coba lagi.",
    oauth_missing_code: "Kode autentikasi tidak ditemukan. Silakan coba lagi.",
};

const AUTH_INFO_MESSAGES: Record<string, string> = {
    success:
        "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi barumu.",
};

function AuthQueryAlerts() {
    const searchParams = useSearchParams();
    const rawOAuthError = searchParams.get("error") ?? "";
    const oauthError = OAUTH_ERROR_MESSAGES[rawOAuthError] ?? "";
    const rawReset = searchParams.get("reset") ?? "";
    const resetInfo = AUTH_INFO_MESSAGES[rawReset] ?? "";

    if (oauthError) {
        return (
            <p className="form-error" role="alert">
                {oauthError}
            </p>
        );
    }

    if (resetInfo) {
        return (
            <p className="form-info" role="status">
                {resetInfo}
            </p>
        );
    }

    return null;
}

export default function LoginPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setError(data.error ?? "Gagal masuk. Silakan coba lagi.");
                setLoading(false);
                return;
            }

            window.location.href = data.redirectTo ?? "/";
        } catch {
            setError("Terjadi kesalahan jaringan. Silakan coba lagi.");
            setLoading(false);
        }
    }

    return (
        <div className="page-shell">
            <header className="site-header static-header">
                <div className="container nav-wrap">
                    <BrandLogo />
                </div>
            </header>

            <main className="auth-main">
                <section
                    className="auth-card"
                    aria-label="Formulir Masuk Careerplace"
                >
                    <Antennae />

                    <div className="auth-header">
                        <h1>
                            Selamat datang <em>kembali</em>
                        </h1>
                        <p>Satu akun untuk cari kerja maupun pasang loker.</p>
                    </div>

                    <form className="auth-form" onSubmit={handleSubmit}>
                        <div className="field-group">
                            <label htmlFor="email">Email</label>
                            <input
                                id="email"
                                type="email"
                                required
                                autoComplete="email"
                                placeholder="nama@email.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="field-input"
                            />
                        </div>

                        <div className="field-group">
                            <div className="field-label-row">
                                <label htmlFor="password">Kata Sandi</label>
                                <Link
                                    href="/forgot-password"
                                    className="field-link"
                                >
                                    Lupa kata sandi?
                                </Link>
                            </div>
                            <div className="input-wrap">
                                <input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    required
                                    autoComplete="current-password"
                                    placeholder="Masukkan kata sandi"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="field-input has-toggle"
                                />
                                <button
                                    type="button"
                                    className="btn-eye"
                                    onClick={() =>
                                        setShowPassword((prev) => !prev)
                                    }
                                    aria-label={
                                        showPassword
                                            ? "Sembunyikan kata sandi"
                                            : "Tampilkan kata sandi"
                                    }
                                    title="Tampilkan / sembunyikan kata sandi"
                                >
                                    {showPassword ? (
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
                                    ) : (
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
                                    )}
                                </button>
                            </div>
                        </div>

                        {error ? (
                            <p className="form-error" role="alert">
                                {error}
                            </p>
                        ) : error === null ? (
                            <Suspense fallback={null}>
                                <AuthQueryAlerts />
                            </Suspense>
                        ) : null}

                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary btn-block"
                        >
                            {loading
                                ? "Memproses..."
                                : "Masuk ke Careerplace"}
                        </button>
                    </form>

                    <div className="divider">atau</div>

                    <GoogleAuthButton
                        disabled={loading}
                        onError={setError}
                    />

                    <div className="auth-foot">
                        Belum punya akun?{" "}
                        <Link href="/register">Daftar</Link>
                    </div>
                </section>
            </main>
        </div>
    );
}
