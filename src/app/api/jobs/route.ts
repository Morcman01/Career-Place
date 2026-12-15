import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { checkUserProfileCompleted } from "@/app/lib/supabase/profile";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { verifyJobCategoryExists } from "@/app/lib/jobs/categories";
import {
    JOB_SELECT_COLUMNS,
    parseJobFeedParams,
    queryJobsFeed,
} from "@/app/lib/jobs/feed";
import { validateCreateJobListing } from "@/app/lib/validation/job";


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
            { error: "Akunmu sedang diblokir dan tidak dapat melihat lowongan." },
            { status: 403 }
        );
    }

    const { searchParams } = new URL(request.url);
    const parsed = parseJobFeedParams(searchParams);
    if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const result = await queryJobsFeed(supabase, auth.user, parsed.params);
    if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json(result.data);
}

export async function POST(request: Request) {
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
            { error: "Akunmu sedang diblokir dan tidak dapat membuat lowongan." },
            { status: 403 }
        );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json(
            { error: "Body request tidak valid." },
            { status: 400 }
        );
    }

    const validation = validateCreateJobListing(
        body as Record<string, unknown>
    );
    if (!validation.ok) {
        return NextResponse.json(
            {
                error: "Data lowongan tidak valid.",
                fieldErrors: validation.fieldErrors,
            },
            { status: 400 }
        );
    }

    const payload = validation.data;

    const [profileStatus, categoryCheck] = await Promise.all([
        checkUserProfileCompleted(supabase, auth.user.id, {
            bypassCache: true,
        }),
        payload.category_id !== null
            ? verifyJobCategoryExists(supabase, payload.category_id)
            : Promise.resolve({ exists: true, error: null }),
    ]);

    if (profileStatus === "error") {
        return NextResponse.json(
            {
                error: "Gagal memverifikasi status profil. Silakan coba lagi.",
            },
            { status: 503 }
        );
    }

    if (profileStatus === "incomplete") {
        return NextResponse.json(
            {
                error: "Lengkapi profil kamu terlebih dahulu sebelum membuat lowongan kerja.",
                code: "PROFILE_INCOMPLETE",
            },
            { status: 403 }
        );
    }

    if (payload.category_id !== null) {
        if (categoryCheck.error) {
            return NextResponse.json(
                { error: categoryCheck.error },
                { status: 500 }
            );
        }

        if (!categoryCheck.exists) {
            return NextResponse.json(
                {
                    error: "Data lowongan tidak valid.",
                    fieldErrors: {
                        categoryId: "Kategori pekerjaan tidak ditemukan.",
                    },
                },
                { status: 400 }
            );
        }
    }

    const { data: job, error } = await supabase
        .from("job_listings")
        .insert({
            ...payload,
            employer_id: auth.user.id,
        })
        .select(`${JOB_SELECT_COLUMNS}, moderation_status`)
        .single();

    if (error) {
        if (error.code === "23514" || error.code === "23503") {
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        if (error.code === "42501") {
            console.warn("[jobs] INSERT 42501:", {
                message: error.message,
                details: error.details,
                hint: error.hint,
            });
            return NextResponse.json(
                {
                    error: "Kamu tidak memiliki izin untuk membuat lowongan ini.",
                },
                { status: 403 }
            );
        }
        console.warn("[jobs] INSERT failed:", error.code, error.message);
        return NextResponse.json(
            { error: "Gagal membuat lowongan kerja. Silakan coba lagi." },
            { status: 500 }
        );
    }


        const flaggedForReview =
        job?.moderation_status === "pending_review";

        return NextResponse.json(
            {
                job,
                flaggedForReview,
                ...(flaggedForReview
                    ? {
                        notice:
                            "Lowonganmu berhasil disimpan, tetapi sedang ditinjau moderator karena sistem mendeteksi pola yang perlu diverifikasi sebelum tampil ke publik.",
                    }
                    : {}),
            },
            { status: 201 }
        );
}
