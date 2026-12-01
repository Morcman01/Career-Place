import { redirect } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import {
    getUserProfileLocation,
    resolveAvatarUrl,
    resolveUsername,
} from "@/app/lib/supabase/profile";
import { getJobListingDetail } from "@/app/lib/jobs/detail";
import JobDetailView from "@/app/components/JobDetailView";

export default async function JobDetailPage(props: {
    params: Promise<{ jobId: string }>;
}) {
    const { jobId } = await props.params;
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return (
                <JobDetailView
                    data={null}
                    errorMessage="Koneksi ke server autentikasi terganggu. Coba muat ulang."
                />
            );
        }
        redirect("/login");
    }

    const result = await getJobListingDetail(supabase, user, jobId);
    if (!result.ok) {
        const viewer = await getUserProfileLocation(supabase, user.id);
        return (
            <JobDetailView
                data={null}
                errorMessage={result.error}
                viewerFallback={{
                    username: resolveUsername(
                        user,
                        viewer?.username,
                        viewer?.full_name
                    ),
                    avatarUrl: resolveAvatarUrl(user, viewer?.avatar_url),
                }}
            />
        );
    }

    return <JobDetailView data={result.data} errorMessage="" />;
}
