import { redirect } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getUserProfileDetails } from "@/app/lib/supabase/profile";
import UserProfileView from "@/app/components/UserProfileView";

export default async function ProfilePage() {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return (
                <UserProfileView
                    initialProfile={null}
                    initialError="Koneksi ke server autentikasi terganggu. Coba muat ulang."
                />
            );
        }
        redirect("/login");
    }

    const { profile, error } = await getUserProfileDetails(supabase, user);
    if (error || !profile) {
        return (
            <UserProfileView
                initialProfile={null}
                initialError={error ?? "Gagal memuat informasi profil."}
            />
        );
    }

    return <UserProfileView initialProfile={profile} initialError="" />;
}
