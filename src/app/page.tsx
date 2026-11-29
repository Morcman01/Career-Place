"use client";

import { useEffect, useState } from "react";
import LogoutButton from "@/app/components/LogoutButton";

export default function HomePage() {
    const [name, setName] = useState("");

    useEffect(() => {
        fetch("/api/profile/me")
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (typeof data?.name === "string") {
                    setName(data.name);
                }
            })
            .catch(() => {});
    }, []);

    return (
        <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 p-4">
            <h1 className="text-2xl font-bold text-gray-900">CareerPlace</h1>
            <p className="text-gray-700">{name ? `Halo, ${name}!` : "Memuat..."}</p>
            <LogoutButton />
        </main>
    );
}
