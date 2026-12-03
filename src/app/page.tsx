import { redirect } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { parseJobFeedParams, queryJobsFeed } from "@/app/lib/jobs/feed";
import HomeJobFeed from "@/app/components/HomeJobFeed";
import ChatbotWidget from "@/app/components/ChatbotWidget";

export default async function HomePage() {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return (
                <HomeJobFeed
                    initialData={null}
                    initialError="Koneksi ke server autentikasi terganggu. Coba muat ulang."
                />
            );
        }
        redirect("/login");
    }

    const parsed = parseJobFeedParams(new URLSearchParams({ tab: "terbaru" }));
    if (!parsed.ok) {
        return <HomeJobFeed initialData={null} initialError={parsed.error} />;
    }

    const result = await queryJobsFeed(supabase, user, parsed.params);
    if (!result.ok) {
        return <HomeJobFeed initialData={null} initialError={result.error} />;
    }

    return (
        <>
            <HomeJobFeed initialData={result.data} initialError="" />
            <ChatbotWidget />
        </>
    );
}
