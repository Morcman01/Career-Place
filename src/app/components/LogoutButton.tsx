"use client";

export default function LogoutButton() {
    async function handleLogout() {
        await fetch("/api/auth/logout", { method: "POST" });
        window.location.href = "/login";
    }

    return (
        <button
            onClick={handleLogout}
            className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700"
        >
            Keluar
        </button>
    );
}
