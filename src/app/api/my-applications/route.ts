import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";

const VALID_STATUSES = [
    "pending",
    "accepted",
    "rejected",
    "withdrawn",
];

const MAX_APPLICATION_ATTEMPTS = 2;

type JobSummary = {
    id: string;
    title: string;
    city: string | null;
    province: string | null;
    status: string;
    job_type: string | null;
    salary_min: number | null;
    salary_max: number | null;
    salary_period: string | null;
    is_urgent: boolean;
};

type ApplicationRow = {
    id: string;
    job_id: string;
    status: string;
    message: string | null;
    created_at: string;
    updated_at: string;
    accepted_at: string | null;
    attempt_count: number;
    withdrawn_at: string | null;
    job: JobSummary | JobSummary[] | null;
};

export async function GET(request: Request) {
    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);

    if (auth.response) return auth.response;

    const accountFailure = await getAccountAccessFailure(supabase, auth.user.id);

    if (accountFailure?.status === 503) {
        return NextResponse.json(
            {
                error: accountFailure.error,
                code: "ACCOUNT_STATUS_UNAVAILABLE",
            },
            { status: 503 }
        );
    }

    if (accountFailure) {
        return NextResponse.json(
            {
                error: "Akunmu sedang diblokir dan tidak dapat melihat lamaran.",
            },
            { status: 403 }
        );
    }

    // Validasi filter status
    const statusFilter = new URL(
        request.url
    ).searchParams.get("status");

    if (
        statusFilter &&
        !VALID_STATUSES.includes(statusFilter)
    ) {
        return NextResponse.json(
            { error: "Filter status tidak valid." },
            { status: 400 }
        );
    }

    // Ambil lamaran milik pengguna
    let query = supabase
        .from("applications")
        .select(`
            id,
            job_id,
            status,
            message,
            created_at,
            updated_at,
            accepted_at,
            attempt_count,
            withdrawn_at,
            job:job_listings(
                id,
                title,
                city,
                province,
                status,
                job_type,
                salary_min,
                salary_max,
                salary_period,
                is_urgent
            )
        `)
        .eq("applicant_id", auth.user.id);

    if (statusFilter) {
        query = query.eq("status", statusFilter);
    }

    const { data, error } = await query
        .order("created_at", { ascending: false })
        .limit(100);

    if (error) {
        console.warn(
            "[my-applications] GET failed:",
            error.message
        );

        return NextResponse.json(
            { error: "Gagal memuat daftar lamaran." },
            { status: 500 }
        );
    }

    const rows = (data ?? []) as unknown as ApplicationRow[];

    const applications = rows.map((row) => {
        const job = Array.isArray(row.job)
            ? (row.job[0] ?? null)
            : row.job;

        const remainingAttempts = Math.max(
            0,
            MAX_APPLICATION_ATTEMPTS - row.attempt_count
        );

        return {
            id: row.id,
            jobId: row.job_id,
            status: row.status,
            message: row.message,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            acceptedAt: row.accepted_at,

            // Informasi percobaan lamaran
            attemptCount: row.attempt_count,
            maxAttempts: MAX_APPLICATION_ATTEMPTS,
            remainingAttempts,

            // Informasi pembatalan
            withdrawnAt: row.withdrawn_at,

            canWithdraw: row.status === "pending",

            canReapply:
                row.status === "withdrawn" &&
                remainingAttempts > 0 &&
                job?.status === "open",

            isFinalAttempt:
                row.attempt_count >= MAX_APPLICATION_ATTEMPTS,

            job,
        };
    });

    return NextResponse.json({ applications });
}