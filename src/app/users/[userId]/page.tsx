import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import {
    getUserProfileLocation,
    resolveAvatarUrl,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import { getCurrentUserModerationState } from "@/app/lib/auth/require-admin";
import { getUserSkills } from "@/app/lib/skills/queries";
import { isValidUuid } from "@/app/lib/validation/common";
import { formatSalaryRange, formatShortDate } from "@/app/lib/format";
import { getJobTypeLabel } from "@/app/lib/jobs/constants";
import BrandLogo from "@/app/components/BrandLogo";
import UserAvatar from "@/app/components/UserAvatar";
import UserProfileMenu from "@/app/components/UserProfileMenu";
import ReportButton from "@/app/components/ReportButton";
import { StarDisplay } from "@/app/components/ReviewModal";
import {
    getPublicProfileDisplayName,
    type PublicProfileSummary,
} from "@/app/lib/dashboard/types";

export default async function PublicUserProfilePage(props: {
    params: Promise<{ userId: string }>;
}) {
    const { userId } = await props.params;
    const supabase = await createClient();
    const { user } = await getAuthenticatedUser(supabase);

    if (!user) {
        redirect("/login");
    }

    const [viewerLocation, viewerModState] = await Promise.all([
        getUserProfileLocation(supabase, user.id),
        getCurrentUserModerationState(supabase, user.id),
    ]);

    if (viewerModState.moderationStatus === "removed") {
        redirect("/banned");
    }

    const navUsername = resolveUsername(
        user,
        viewerLocation?.username,
        viewerLocation?.full_name
    );
    const navAvatarUrl = resolveAvatarUrl(user, viewerLocation?.avatar_url);
    const isStaff =
        viewerModState.role === "admin" || viewerModState.role === "moderator";

    if (!isValidUuid(userId)) {
        return (
            <div className="min-h-screen bg-[#FAF9F7]">
                <header className="border-b border-[#E7E2DE] bg-white">
                    <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
                        <Link
                            href="/"
                            className="text-xl font-bold text-[#18181B]"
                        >
                            CareerPlace
                        </Link>
                        <UserProfileMenu
                            username={navUsername}
                            avatarUrl={navAvatarUrl}
                            isStaff={isStaff}
                        />
                    </div>
                </header>
                <main className="mx-auto max-w-3xl px-4 py-12">
                    <div className="rounded-xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-6 text-center">
                        <p className="text-sm text-[#C81E1E]">
                            Profil pengguna tidak ditemukan.
                        </p>
                        <Link
                            href="/"
                            className="mt-3 inline-block rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-[#C81E1E] hover:bg-red-100"
                        >
                            Kembali ke Beranda
                        </Link>
                    </div>
                </main>
            </div>
        );
    }

    const [primaryProfileRes, jobsRes, reviewsRes, skillsRes] =
        await Promise.all([
            supabase
                .from("public_profiles")
                .select("id, username, full_name, avatar_url, city, bio")
                .eq("id", userId)
                .maybeSingle(),
            supabase
                .from("job_listings")
                .select(
                    "id, title, job_type, salary_min, salary_max, salary_period, city, province, status, created_at"
                )
                .eq("employer_id", userId)
                .eq("status", "open")
                .order("created_at", { ascending: false })
                .limit(20),
            supabase
                .from("user_reviews")
                .select(
                    "id, reviewer_id, reviewee_role, rating, comment, created_at"
                )
                .eq("reviewee_id", userId)
                .order("created_at", { ascending: false })
                .limit(20),
            getUserSkills(supabase, userId),
        ]);

    let targetProfile = primaryProfileRes.data as PublicProfileSummary | null;
    if (
        primaryProfileRes.error &&
        (primaryProfileRes.error.code === "42703" ||
            primaryProfileRes.error.code === "PGRST204")
    ) {
        const fallbackProfileRes = await supabase
            .from("public_profiles")
            .select("id, username, full_name, avatar_url, city")
            .eq("id", userId)
            .maybeSingle();
        targetProfile = fallbackProfileRes.data as PublicProfileSummary | null;
    }
    const isSelf = user.id === userId;

    if (!targetProfile) {
        return (
            <div className="min-h-screen bg-[#FAF9F7]">
                <header className="border-b border-[#E7E2DE] bg-white">
                    <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
                        <Link
                            href="/"
                            className="text-xl font-bold text-[#18181B]"
                        >
                            CareerPlace
                        </Link>
                        <UserProfileMenu
                            username={navUsername}
                            avatarUrl={navAvatarUrl}
                            isStaff={isStaff}
                        />
                    </div>
                </header>
                <main className="mx-auto max-w-3xl px-4 py-12">
                    <div className="rounded-xl border border-[#E7E2DE] bg-white p-8 text-center shadow-sm">
                        <p className="text-base font-semibold text-[#18181B]">
                            Profil tidak tersedia
                        </p>
                        <p className="mt-1 text-sm text-[#71717A]">
                            Pengguna ini tidak ditemukan atau sedang dibatasi oleh sistem moderasi.
                        </p>
                        <Link
                            href="/"
                            className="mt-4 inline-block rounded-lg bg-[#C81E1E] px-4 py-2 text-sm font-medium text-white hover:bg-[#A31616]"
                        >
                            Kembali ke Beranda
                        </Link>
                    </div>
                </main>
            </div>
        );
    }

    const displayName = getPublicProfileDisplayName(targetProfile);
    const jobs = jobsRes.error ? [] : jobsRes.data ?? [];
    const reviews = reviewsRes.error ? [] : reviewsRes.data ?? [];
    const skills = skillsRes.skills;

    const avgRating =
        reviews.length > 0
            ? Number(
                  (
                      reviews.reduce((sum, r) => sum + Number(r.rating), 0) /
                      reviews.length
                  ).toFixed(1)
              )
            : 0;

    return (
        <div className="page-shell">
            <header className="site-header">
                <div className="container nav-wrap">
                    <BrandLogo />

                    <div className="header-actions">
                        <Link href="/" className="back-link">
                            ← Kembali ke Loker
                        </Link>
                        <UserProfileMenu
                            username={navUsername}
                            avatarUrl={navAvatarUrl}
                            isStaff={isStaff}
                        />
                    </div>
                </div>
            </header>

            <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
                {/* Public Profile Identity Header */}
                <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                    <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
                            <UserAvatar
                                name={displayName}
                                avatarUrl={targetProfile.avatar_url}
                                size="lg"
                            />
                            <div>
                                <h1 className="text-2xl font-bold text-[#18181B]">
                                    {targetProfile.username || displayName}
                                </h1>
                                {targetProfile.full_name && (
                                    <p className="mt-0.5 text-sm text-[#71717A]">
                                        {targetProfile.full_name}
                                    </p>
                                )}
                                {targetProfile.city && (
                                    <p className="mt-1 text-xs text-[#71717A]">
                                        {targetProfile.city}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            {isSelf ? (
                                <Link
                                    href="/profile"
                                    className="rounded-lg border border-[#D6CFC9] bg-white px-3.5 py-2 text-xs font-medium text-[#52525B] hover:bg-[#FAF9F7]"
                                >
                                    Kelola Profil Saya
                                </Link>
                            ) : (
                                <ReportButton
                                    targetType="profile"
                                    targetId={targetProfile.id}
                                    targetLabel={
                                        targetProfile.username
                                            ? `@${targetProfile.username}`
                                            : displayName
                                    }
                                />
                            )}
                        </div>
                    </div>
                </section>

                {/* Bio / Self-Description */}
                <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                    <div className="mb-3 flex items-center justify-between border-b border-[#E7E2DE] pb-3">
                        <h2 className="text-base font-semibold text-[#18181B]">
                            Biodata / Deskripsi Diri
                        </h2>
                    </div>
                    {targetProfile.bio ? (
                        <p className="whitespace-pre-line text-sm leading-relaxed text-[#3F3F46]">
                            {targetProfile.bio}
                        </p>
                    ) : (
                        <p className="text-sm text-[#71717A]">
                            Pengguna ini belum menambahkan biodata.
                        </p>
                    )}
                </section>

                {/* User Skills */}
                <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                    <div className="mb-4 flex items-center justify-between border-b border-[#E7E2DE] pb-3">
                        <h2 className="text-base font-semibold text-[#18181B]">
                            Keahlian ({skills.length})
                        </h2>
                    </div>
                    {skills.length === 0 ? (
                        <p className="text-sm text-[#71717A]">
                            Pengguna ini belum menambahkan keahlian.
                        </p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {skills.map((skill) => (
                                <span
                                    key={skill.id}
                                    title={skill.category}
                                    className="inline-flex items-center rounded-full border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-3 py-1 text-xs font-medium text-[#C81E1E]"
                                >
                                    {skill.name}
                                </span>
                            ))}
                        </div>
                    )}
                </section>

                {/* Active Open Job Listings by this User */}
                <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                    <div className="mb-4 flex items-center justify-between border-b border-[#E7E2DE] pb-3">
                        <h2 className="text-base font-semibold text-[#18181B]">
                            Lowongan Aktif ({jobs.length})
                        </h2>
                    </div>
                    {jobs.length === 0 ? (
                        <p className="text-sm text-[#71717A]">
                            Belum ada lowongan aktif dari pengguna ini.
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {jobs.map((job) => (
                                <Link
                                    key={job.id}
                                    href={`/jobs/${job.id}`}
                                    className="rounded-lg border border-[#E7E2DE] p-4 transition hover:border-[#C81E1E] hover:bg-[#FDF2F2]/20"
                                >
                                    <p className="font-semibold text-[#18181B]">
                                        {job.title}
                                    </p>
                                    <p className="mt-1 text-xs text-[#71717A]">
                                        {getJobTypeLabel(job.job_type)} •{" "}
                                        {job.city}, {job.province}
                                    </p>
                                    <p className="mt-1.5 text-xs font-semibold text-[#18181B]">
                                        {formatSalaryRange(
                                            job.salary_min,
                                            job.salary_max,
                                            job.salary_period
                                        )}
                                    </p>
                                </Link>
                            ))}
                        </div>
                    )}
                </section>

                {/* Public Ratings & Reviews */}
                <section className="rounded-xl border border-[#E7E2DE] bg-white p-6 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E2DE] pb-3">
                        <h2 className="text-base font-semibold text-[#18181B]">
                            Ulasan & Rating ({reviews.length})
                        </h2>
                        {reviews.length > 0 && (
                            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#18181B]">
                                <StarDisplay rating={avgRating} />
                                <span>{avgRating.toFixed(1)} / 5.0</span>
                            </div>
                        )}
                    </div>

                    {reviews.length === 0 ? (
                        <p className="text-sm text-[#71717A]">
                            Belum ada ulasan untuk pengguna ini.
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {reviews.map((rev) => (
                                <article
                                    key={rev.id}
                                    className="rounded-lg border border-[#E7E2DE] p-4"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <StarDisplay rating={rev.rating} />
                                            <span className="rounded-full bg-[#F4F2EE] px-2 py-0.5 text-[11px] font-medium text-[#52525B]">
                                                {rev.reviewee_role === "worker"
                                                    ? "Sebagai Pekerja"
                                                    : "Sebagai Pemberi Kerja"}
                                            </span>
                                        </div>
                                        <span className="text-xs text-[#71717A]">
                                            {formatShortDate(rev.created_at)}
                                        </span>
                                    </div>
                                    {rev.comment && (
                                        <p className="mt-2 text-sm text-[#52525B]">
                                            {rev.comment}
                                        </p>
                                    )}
                                </article>
                            ))}
                        </div>
                    )}
                </section>
            </main>
        </div>
    );
}
