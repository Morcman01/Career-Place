"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { updateUserRole } from "@/app/actions/admin";
import UserAvatar from "@/app/components/UserAvatar";
import { formatShortDate } from "@/app/lib/format";
import type { UserRole } from "@/app/lib/moderation/constants";

export type TeamMemberItem = {
    id: string;
    email: string;
    username: string | null;
    fullName: string | null;
    avatarUrl: string | null;
    role: "admin" | "moderator";
    createdAt: string;
};

type AdminTeamManagerProps = {
    members: TeamMemberItem[];
    currentAdminId: string;
};

export default function AdminTeamManager({
    members,
    currentAdminId,
}: AdminTeamManagerProps) {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [newRole, setNewRole] = useState<UserRole>("moderator");
    const [reason, setReason] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [busyUserId, setBusyUserId] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    async function handlePromoteSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        if (submitting) return;

        setError("");
        setSuccess("");
        setSubmitting(true);

        try {
            const res = await updateUserRole({
                email: email.trim(),
                newRole,
                reason: reason.trim(),
            });

            if (!res.ok) {
                setError(res.error);
                setSubmitting(false);
                return;
            }

            setEmail("");
            setReason("");
            setSuccess(res.message ?? "Role pengguna berhasil diperbarui.");
            setSubmitting(false);
            router.refresh();
        } catch {
            setError("Terjadi kesalahan jaringan.");
            setSubmitting(false);
        }
    }

    async function handleMemberRoleChange(
        member: TeamMemberItem,
        targetRole: UserRole
    ) {
        if (busyUserId) return;
        setError("");
        setSuccess("");
        setBusyUserId(member.id);

        try {
            const res = await updateUserRole({
                userId: member.id,
                newRole: targetRole,
                reason: `Perubahan role ${member.email} dari ${member.role} menjadi ${targetRole} via Team Roles`,
            });

            if (!res.ok) {
                setError(res.error);
                setBusyUserId(null);
                return;
            }

            setSuccess(res.message ?? "Role pengguna berhasil diperbarui.");
            setBusyUserId(null);
            router.refresh();
        } catch {
            setError("Terjadi kesalahan jaringan.");
            setBusyUserId(null);
        }
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-[#18181B]">Team Roles</h1>
                <p className="mt-0.5 text-sm text-[#52525B]">
                    Khusus Admin. Kelola akun moderator dan admin CareerPlace. Setiap perubahan dicatat di Audit Logs.
                </p>
            </div>

            {error && (
                <div className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-4 py-3 text-xs text-[#C81E1E]">
                    {error}
                </div>
            )}
            {success && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
                    {success}
                </div>
            )}

            {/* Promote / Assign Role by Email */}
            <section className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm">
                <h2 className="text-base font-semibold text-[#18181B]">
                    Promosikan / Ubah Role Pengguna via Email
                </h2>
                <form
                    onSubmit={handlePromoteSubmit}
                    className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
                >
                    <div className="space-y-1 sm:col-span-2">
                        <label
                            htmlFor="promote-email"
                            className="text-xs font-medium text-[#52525B]"
                        >
                            Email pengguna
                        </label>
                        <input
                            id="promote-email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="moderator@contoh.com"
                            className="w-full rounded-lg border border-[#D6CFC9] px-3 py-2 text-sm text-[#18181B]"
                        />
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="promote-role"
                            className="text-xs font-medium text-[#52525B]"
                        >
                            Role tujuan
                        </label>
                        <select
                            id="promote-role"
                            value={newRole}
                            onChange={(e) =>
                                setNewRole(e.target.value as UserRole)
                            }
                            className="w-full rounded-lg border border-[#D6CFC9] bg-white px-3 py-2 text-sm text-[#18181B]"
                        >
                            <option value="moderator">Moderator</option>
                            <option value="admin">Admin</option>
                            <option value="user">User (Turunkan)</option>
                        </select>
                    </div>

                    <div className="space-y-1 sm:col-span-3">
                        <label
                            htmlFor="promote-reason"
                            className="text-xs font-medium text-[#52525B]"
                        >
                            Alasan perubahan (wajib untuk audit log)
                        </label>
                        <input
                            id="promote-reason"
                            type="text"
                            required
                            maxLength={500}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Contoh: Penambahan moderator tim keamanan shift malam"
                            className="w-full rounded-lg border border-[#D6CFC9] px-3 py-2 text-sm text-[#18181B]"
                        />
                    </div>

                    <div className="sm:col-span-3">
                        <button
                            type="submit"
                            disabled={submitting}
                            className="rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616] disabled:opacity-60"
                        >
                            {submitting
                                ? "Menyimpan..."
                                : "Perbarui Role Pengguna"}
                        </button>
                    </div>
                </form>
            </section>

            {/* Current Admins & Moderators */}
            <section className="rounded-xl border border-[#E7E2DE] bg-white p-5 shadow-sm">
                <h2 className="mb-4 text-base font-semibold text-[#18181B]">
                    Daftar Admin & Moderator ({members.length})
                </h2>

                {members.length === 0 ? (
                    <p className="text-sm text-[#71717A]">
                        Belum ada anggota tim terdaftar.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {members.map((member) => {
                            const isSelf = member.id === currentAdminId;
                            const isBusy = busyUserId === member.id;
                            const displayName =
                                member.fullName ||
                                member.username ||
                                member.email;

                            return (
                                <div
                                    key={member.id}
                                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E2DE] p-4"
                                >
                                    <div className="flex items-center gap-3">
                                        <UserAvatar
                                            name={displayName}
                                            avatarUrl={member.avatarUrl}
                                            size="sm"
                                        />
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="text-sm font-semibold text-[#18181B]">
                                                    {displayName}
                                                </p>
                                                <span
                                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                                        member.role === "admin"
                                                            ? "bg-[#FDF2F2] text-[#C81E1E]"
                                                            : "bg-[#FDF2F2] text-[#C81E1E]"
                                                    }`}
                                                >
                                                    {member.role}
                                                </span>
                                                {isSelf && (
                                                    <span className="text-[11px] text-[#71717A]">
                                                        (Kamu)
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-[#71717A]">
                                                {member.email}
                                                {member.username
                                                    ? ` • @${member.username}`
                                                    : ""}{" "}
                                                • Bergabung{" "}
                                                {formatShortDate(
                                                    member.createdAt
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {!isSelf && (
                                        <div className="flex items-center gap-2">
                                            {member.role === "moderator" ? (
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() =>
                                                        handleMemberRoleChange(
                                                            member,
                                                            "admin"
                                                        )
                                                    }
                                                    className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FDF2F2] disabled:opacity-60"
                                                >
                                                    Jadikan Admin
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() =>
                                                        handleMemberRoleChange(
                                                            member,
                                                            "moderator"
                                                        )
                                                    }
                                                    className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FCE8E8] disabled:opacity-60"
                                                >
                                                    Ubah ke Moderator
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() =>
                                                    handleMemberRoleChange(
                                                        member,
                                                        "user"
                                                    )
                                                }
                                                className="rounded-lg border border-[rgba(200,30,30,0.28)] bg-white px-3 py-1.5 text-xs font-medium text-[#C81E1E] hover:bg-[#FDF2F2] disabled:opacity-60"
                                            >
                                                Cabut Akses
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>
        </div>
    );
}
