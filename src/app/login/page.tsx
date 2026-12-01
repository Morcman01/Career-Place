"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import GoogleAuthButton from "@/app/components/GoogleAuthButton";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
    oauth_denied: "Login dengan Google dibatalkan atau ditolak.",
    oauth_failed: "Gagal memverifikasi sesi login. Silakan coba lagi.",
    oauth_missing_code: "Kode autentikasi tidak ditemukan. Silakan coba lagi.",
};

function LoginForm() {
    const searchParams = useSearchParams();
    const rawOAuthError = searchParams.get("error") ?? "";
    const oauthError = OAUTH_ERROR_MESSAGES[rawOAuthError] ?? "";

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const displayError = error ?? oauthError;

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
        <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
        <form
            onSubmit={handleSubmit}
            className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6 shadow"
        >
            <h1 className="text-2xl font-bold text-gray-900">Masuk CareerPlace</h1>

            <div className="space-y-1">
            <label htmlFor="email" className="text-sm font-medium text-gray-700">
                Email
            </label>
            <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900"
            />
            </div>

            <div className="space-y-1">
            <label htmlFor="password" className="text-sm font-medium text-gray-700">
                Password
            </label>
            <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900"
            />
            </div>

            {displayError && <p className="text-sm text-red-600">{displayError}</p>}

            <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
            {loading ? "Memproses..." : "Masuk"}
            </button>

            <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-gray-200" />
            <span className="text-xs text-gray-500">atau</span>
            <div className="h-px flex-1 bg-gray-200" />
            </div>

            <GoogleAuthButton
            label="Masuk dengan Google"
            disabled={loading}
            onError={setError}
            />

            <p className="text-center text-sm text-gray-600">
            Belum punya akun?{" "}
            <Link href="/register" className="text-blue-600 hover:underline">
                Daftar
            </Link>
            </p>
        </form>
        </main>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={null}>
            <LoginForm />
        </Suspense>
    );
}
