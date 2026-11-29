import type { SupabaseClient } from "@supabase/supabase-js";

export async function isUserProfileCompleted(
    supabase: SupabaseClient,
    userId: string
): Promise<boolean> {
    const { data: profile } = await supabase
        .from("profiles")
        .select(
            "profile_completed, full_name, birth_date, gender, province, city, phone"
        )
        .eq("id", userId)
        .maybeSingle();

    if (!profile) return false;

    return (
        profile.profile_completed === true &&
        Boolean(profile.full_name?.trim()) &&
        Boolean(profile.birth_date) &&
        Boolean(profile.gender) &&
        Boolean(profile.province?.trim()) &&
        Boolean(profile.city?.trim()) &&
        Boolean(profile.phone?.trim())
    );
}

export async function getPostAuthRedirectPath(
    supabase: SupabaseClient,
    userId: string,
    defaultPath = "/"
): Promise<string> {
    const completed = await isUserProfileCompleted(supabase, userId);
    return completed ? defaultPath : "/onboarding";
}
