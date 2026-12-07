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
    const nextStatus = typeof body?.status === "string" ? body.status : "";
    if (nextStatus !== "open" && nextStatus !== "closed") {
        return NextResponse.json(
            { error: "Status lowongan harus 'open' atau 'closed'." },
            { status: 400 }
        );
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    const { data, error } = await supabase
        .from("job_listings")
        .update({ status: nextStatus })
        .eq("id", jobId)
        .eq("employer_id", auth.user.id)
        .select("id, status");

    if (error) {
        console.warn("[my-jobs/status] PATCH failed:", error.message);
        return NextResponse.json(
            { error: "Gagal mengubah status lowongan." },
            { status: 500 }
        );
    }

    if (!data || data.length === 0) {
        return NextResponse.json(
            {
                error: "Lowongan tidak ditemukan atau izin perubahan status di database belum aktif.",
            },
            { status: 403 }
        );
    }

    return NextResponse.json({ ok: true, status: data[0].status });
}
