"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Antennae from "@/app/components/Antennae";
import BrandLogo from "@/app/components/BrandLogo";
import GoogleAuthButton from "@/app/components/GoogleAuthButton";

export default function RegisterPage() {
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError("");
        setInfo("");

        if (username.trim().length < 3) {
            setError("Username minimal 3 karakter.");
            return;
        }
        if (password.length < 8) {
            setError("Password minimal 8 karakter.");
            return;
        }

        setLoading(true);
        try {
            const res = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    username: username.trim(),
                    email,
                    password,
                }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setError(data.error ?? "Gagal mendaftar. Silakan coba lagi.");
                setLoading(false);
                return;
            }

            if (data.hasSession) {
                window.location.href = data.redirectTo ?? "/onboarding";
            } else {
                setInfo(
                    data.info ??
                        "Akun dibuat. Cek email kamu untuk konfirmasi, lalu login."
                );
                setLoading(false);
            }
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
                    <Link href="/" className="back-link">
                        ← Kembali ke Loker
                    </Link>
                </div>
            </header>

            <main className="auth-main">
                <section
                    className="auth-card"
                    aria-label="Formulir Daftar Careerplace"
                >
                    <Antennae />

                    <div className="auth-header">
                        <h1>
                            Buat akun <em>baru</em>
                        </h1>
                        <p>
                            Gratis untuk cari kerja non-formal maupun pasang
                            loker.
                        </p>
                    </div>

                    <form className="auth-form" onSubmit={handleSubmit}>
                        <div className="field-group">
                            <label htmlFor="username">Username</label>
                            <input
                                id="username"
                                type="text"
                                required
                                autoComplete="username"
                                placeholder="Contoh: raka_mahendra"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                className="field-input"
                            />
                            <p className="field-hint">Minimal 3 karakter.</p>
                        </div>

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
                            <label htmlFor="password">Kata Sandi</label>
                            <div className="input-wrap">
                                <input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    required
                                    autoComplete="new-password"
                                    placeholder="Minimal 8 karakter"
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
                            <p className="field-hint">Minimal 8 karakter.</p>
                        </div>

                        {error && (
                            <p className="form-error" role="alert">
                                {error}
                            </p>
                        )}
                        {info && <p className="form-info">{info}</p>}

                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary btn-block"
                        >
                            {loading ? "Memproses..." : "Daftar Akun Baru"}
                        </button>
                    </form>

                    <div className="divider">atau</div>

                    <GoogleAuthButton
                        disabled={loading}
                        onError={(msg) => {
                            setInfo("");
                            setError(msg);
                        }}
                    />

                    <div className="onboarding-note">
                        Setelah mendaftar, kamu akan diarahkan ke halaman{" "}
                        <strong>Onboarding Domisili</strong> agar tab Loker
                        Terdekat otomatis aktif.
                    </div>

                    <div className="auth-foot">
                        Sudah punya akun? <Link href="/login">Masuk</Link>
                    </div>
                </section>
            </main>
        </div>
    );
}
