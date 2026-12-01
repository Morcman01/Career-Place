import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { requireAuthenticatedUser } from "@/app/lib/supabase/auth";
import { isValidUuid } from "@/app/lib/validation/common";

export async function PATCH(
    request: Request,
    context: { params: Promise<{ jobId: string; applicationId: string }> }
) {
    const { jobId, applicationId } = await context.params;
    if (!isValidUuid(jobId) || !isValidUuid(applicationId)) {
        return NextResponse.json(
            { error: "Parameter lowongan atau lamaran tidak valid." },
            { status: 400 }
        );
    }

    const body = await request.json().catch(() => null);
    const nextStatus = typeof body?.status === "string" ? body.status : "";
    const closeJob = body?.closeJob !== false; // default true when accepting

    if (nextStatus !== "accepted" && nextStatus !== "rejected") {
        return NextResponse.json(
            { error: "Status lamaran harus 'accepted' atau 'rejected'." },
            { status: 400 }
        );
    }

    const supabase = await createClient();
    const auth = await requireAuthenticatedUser(supabase);
    if (auth.response) return auth.response;

    // 1. Verify employer owns this job listing
    const { data: job, error: jobError } = await supabase
        .from("job_listings")
        .select("id, employer_id, status, workers_needed")
        .eq("id", jobId)
        .eq("employer_id", auth.user.id)
        .maybeSingle();

    if (jobError) {
        return NextResponse.json({ error: jobError.message }, { status: 500 });
    }
    if (!job) {
        return NextResponse.json(
            { error: "Lowongan tidak ditemukan atau bukan milikmu." },
            { status: 404 }
        );
    }

    // 2. Verify application belongs to this job
    const { data: application, error: appReadError } = await supabase
        .from("applications")
        .select("id, job_id, applicant_id, status")
        .eq("id", applicationId)
        .eq("job_id", jobId)
        .maybeSingle();

    if (appReadError) {
        return NextResponse.json(
            { error: appReadError.message },
            { status: 500 }
        );
    }
    if (!application) {
        return NextResponse.json(
            { error: "Lamaran tidak ditemukan." },
            { status: 404 }
        );
    }

    const nowIso = new Date().toISOString();

    // 3. Update application status (try with accepted_at first, fall back if pre-migration)
    let updateResult = await supabase
        .from("applications")
        .update(
            nextStatus === "accepted"
                ? { status: "accepted", accepted_at: nowIso }
                : { status: "rejected" }
        )
        .eq("id", applicationId)
        .eq("job_id", jobId)
        .select("id, status");

    if (
        updateResult.error &&
        (updateResult.error.code === "42703" ||
            updateResult.error.code === "PGRST204")
    ) {
        updateResult = await supabase
            .from("applications")
            .update({ status: nextStatus })
            .eq("id", applicationId)
            .eq("job_id", jobId)
            .select("id, status");
    }

    if (updateResult.error) {
        return NextResponse.json(
            { error: updateResult.error.message },
            { status: 500 }
        );
    }
    if (!updateResult.data || updateResult.data.length === 0) {
        return NextResponse.json(
            {
                error: "Gagal memperbarui status lamaran. Pastikan migrasi RLS di Supabase sudah dijalankan.",
            },
            { status: 403 }
        );
    }

    let finalJobStatus = job.status;

    // 4. When accepted: record hired worker in job_hires & close job listing ("Tertutup")
    if (nextStatus === "accepted") {
        // Record hired worker explicitly in job_hires (non-fatal if table not migrated yet)
        const hireRes = await supabase
            .from("job_hires")
            .upsert(
                {
                    job_id: jobId,
                    application_id: applicationId,
                    employer_id: auth.user.id,
                    worker_id: application.applicant_id,
                    hired_at: nowIso,
                },
                { onConflict: "application_id" }
            );
        if (hireRes.error && hireRes.error.code !== "42P01" && hireRes.error.code !== "PGRST205") {
            console.warn("[my-jobs] failed to record job_hires:", hireRes.error.message);
        }

        // Count accepted workers to determine whether to close the listing
        const { count: acceptedCount } = await supabase
            .from("applications")
            .select("id", { count: "exact", head: true })
            .eq("job_id", jobId)
            .eq("status", "accepted");

        const shouldClose =
            closeJob ||
            (typeof acceptedCount === "number" &&
                acceptedCount >= Math.max(1, job.workers_needed));

        if (shouldClose && job.status !== "closed") {
            const { data: closedJob } = await supabase
                .from("job_listings")
                .update({ status: "closed" })
                .eq("id", jobId)
                .eq("employer_id", auth.user.id)
                .select("status");

            if (closedJob && closedJob.length > 0) {
                finalJobStatus = closedJob[0].status;
            }
        }
    }

    return NextResponse.json({
        ok: true,
        applicationStatus: nextStatus,
        jobStatus: finalJobStatus,
        acceptedAt: nextStatus === "accepted" ? nowIso : null,
    });
}
