
import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { isValidUuid } from "@/app/lib/validation/common";

export async function PATCH(
    request: Request,
    context: { params: Promise<{ jobId: string }> }
) {
    const { jobId } = await context.params;

    if (!isValidUuid(jobId)) {
        return NextResponse.json(
            { error: "ID lowongan tidak valid." },
            { status: 400 }
        );
    }

    const body = await request.json().catch(() => null);

    const nextStatus =
        typeof body?.status === "string"
            ? body.status
            : "";

    if (
        nextStatus !== "open" &&
        nextStatus !== "closed"
    ) {
        return NextResponse.json(
            {
                error:
                    "Status lowongan harus 'open' atau 'closed'.",
            },
            { status: 400 }
        );
    }

    const supabase = await createClient();

    const auth =
        await requireAuthenticatedUser(supabase);

    if (auth.response) return auth.response;

    const { data, error } = await supabase
        .from("job_listings")
        .update({ status: nextStatus })
        .eq("id", jobId)
        .eq("employer_id", auth.user.id)
        .select("id, status");

    if (error) {
        if (
            error.code === "23514" &&
            error.message === "JOB_CAPACITY_REACHED"
        ) {
            return NextResponse.json(
                {
                    error:
                        "Lowongan tidak dapat dibuka kembali karena kuota pekerja sudah terpenuhi.",
                    code: "JOB_CAPACITY_REACHED",
                },
                { status: 409 }
            );
        }

        if (
            error.code === "23514" &&
            error.message === "JOB_EXPIRED"
        ) {
            return NextResponse.json(
                {
                    error:
                        "Lowongan tidak dapat dibuka kembali karena sudah kedaluwarsa.",
                    code: "JOB_EXPIRED",
                },
                { status: 409 }
            );
        }

        if (
            error.code === "23514" &&
            error.message === "JOB_MODERATION_NOT_ACTIVE"
        ) {
            return NextResponse.json(
                {
                    error:
                        "Lowongan belum dapat dibuka karena status moderasinya tidak aktif.",
                    code: "JOB_MODERATION_NOT_ACTIVE",
                },
                { status: 409 }
            );
        }

        if (error.code === "42501") {
            return NextResponse.json(
                {
                    error:
                        "Kamu tidak memiliki izin untuk mengubah status lowongan ini.",
                },
                { status: 403 }
            );
        }

        console.warn(
            "[my-jobs/status] PATCH failed:",
            error.code,
            error.message
        );

        return NextResponse.json(
            {
                error: "Gagal mengubah status lowongan.",
            },
            { status: 500 }
        );
    }

    if (!data || data.length === 0) {
        return NextResponse.json(
            {
                error:
                    "Lowongan tidak ditemukan atau kamu tidak memiliki izin untuk mengubahnya.",
            },
            { status: 403 }
        );
    }

    return NextResponse.json({
        ok: true,
        status: data[0].status,
    });
}
