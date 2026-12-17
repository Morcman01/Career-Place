import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthenticatedUser } from "@/app/lib/supabase/auth";
import type { SkillItem } from "@/app/lib/skills/constants";
import { getUserSkills } from "@/app/lib/skills/queries";

export type ProfileCompletionStatus = "completed" | "incomplete" | "error";

export type UserProfileLocation = {
    username: string | null;
    full_name: string | null;
    avatar_url: string | null;
    province: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
};

export type UserProfileDetails = {
    id: string;
    email: string;
    username: string;
    usernameChangedAt: string | null;
    fullName: string;
    avatarUrl: string | null;
    birthDate: string;
    gender: "male" | "female" | "";
    province: string;
    city: string;
    phone: string;
    bio: string;
    skills: SkillItem[];
};

export function resolveAvatarUrl(
    user: AuthenticatedUser,
    profileAvatarUrl?: string | null
): string | null {
    const candidates = [
        profileAvatarUrl,
        user.user_metadata?.avatar_url,
        user.user_metadata?.picture,
    ];
    for (const candidate of candidates) {
        if (typeof candidate === "string" && candidate.trim()) {
            return candidate.trim();
        }
    }
    return null;
}

export function resolveUsername(
    user: AuthenticatedUser,
    profileUsername?: string | null,
    profileFullName?: string | null
): string {
    const emailPrefix =
        typeof user.email === "string" && user.email.includes("@")
            ? user.email.split("@")[0]
            : "";
    const candidates = [
        profileUsername,
        user.user_metadata?.username,
        emailPrefix,
        profileFullName,
        user.user_metadata?.full_name,
        user.user_metadata?.name,
    ];
    for (const candidate of candidates) {
        if (typeof candidate === "string" && candidate.trim()) {
            return candidate.trim();
        }
    }
    return "Pengguna";
}

const COMPLETED_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const LOCATION_CACHE_TTL_MS = 60 * 1000; // 1 minute
const MAX_CACHE_ENTRIES = 500;

const completedProfileCache = new Map<string, number>();
const locationProfileCache = new Map<
    string,
    { data: UserProfileLocation | null; cachedAt: number }
>();

function pruneMapIfNeeded<K, V>(map: Map<K, V>) {
    if (map.size > MAX_CACHE_ENTRIES) {
        const oldestKey = map.keys().next().value;
        if (oldestKey !== undefined) {
            map.delete(oldestKey);
        }
    }
}

export function invalidateUserProfileCache(userId: string) {
    completedProfileCache.delete(userId);
    locationProfileCache.delete(userId);
}

export async function checkUserProfileCompleted(
    supabase: SupabaseClient,
    userId: string,
    options?: { bypassCache?: boolean }
): Promise<ProfileCompletionStatus> {
    if (!options?.bypassCache) {
        const cachedAt = completedProfileCache.get(userId);
        if (cachedAt && Date.now() - cachedAt < COMPLETED_CACHE_TTL_MS) {
            return "completed";
        }
    }

    const { data: profile, error } = await supabase
        .from("profiles")
        .select(
            "profile_completed, username, full_name, avatar_url, birth_date, gender, province, city, phone, latitude, longitude"
        )
        .eq("id", userId)
        .maybeSingle();

    if (error) {
        console.warn("[profile] checkUserProfileCompleted failed:", {
            code: error.code,
            message: error.message,
        });
        return "error";
    }

    if (!profile) {
        completedProfileCache.delete(userId);
        return "incomplete";
    }

    // Opportunistically warm the location cache so subsequent homepage feed queries
    // do not need to hit the profiles table again right after proxy verification.
    pruneMapIfNeeded(locationProfileCache);
    locationProfileCache.set(userId, {
        data: {
            username: profile.username ?? null,
            full_name: profile.full_name ?? null,
            avatar_url: profile.avatar_url ?? null,
            province: profile.province ?? null,
            city: profile.city ?? null,
            latitude:
                typeof profile.latitude === "number" ? profile.latitude : null,
            longitude:
                typeof profile.longitude === "number" ? profile.longitude : null,
        },
        cachedAt: Date.now(),
    });

    const completed =
        profile.profile_completed === true &&
        Boolean(profile.full_name?.trim()) &&
        Boolean(profile.birth_date) &&
        Boolean(profile.gender) &&
        Boolean(profile.province?.trim()) &&
        Boolean(profile.city?.trim()) &&
        Boolean(profile.phone?.trim());

    if (completed) {
        pruneMapIfNeeded(completedProfileCache);
        completedProfileCache.set(userId, Date.now());
        return "completed";
    }

    completedProfileCache.delete(userId);
    return "incomplete";
}

export async function getUserProfileLocation(
    supabase: SupabaseClient,
    userId: string
): Promise<UserProfileLocation | null> {
    const cached = locationProfileCache.get(userId);
    if (cached && Date.now() - cached.cachedAt < LOCATION_CACHE_TTL_MS) {
        return cached.data;
    }

    const { data, error } = await supabase
        .from("profiles")
        .select(
            "username, full_name, avatar_url, province, city, latitude, longitude"
        )
        .eq("id", userId)
        .maybeSingle();

    if (error) {
        console.warn("[profile] getUserProfileLocation failed:", {
            code: error.code,
            message: error.message,
        });
        return cached?.data ?? null;
    }

    const location: UserProfileLocation | null = data
        ? {
              username: data.username ?? null,
              full_name: data.full_name ?? null,
              avatar_url: data.avatar_url ?? null,
              province: data.province ?? null,
              city: data.city ?? null,
              latitude: typeof data.latitude === "number" ? data.latitude : null,
              longitude:
                  typeof data.longitude === "number" ? data.longitude : null,
          }
        : null;

    pruneMapIfNeeded(locationProfileCache);
    locationProfileCache.set(userId, { data: location, cachedAt: Date.now() });
    return location;
}

export async function getUserProfileDetails(
    supabase: SupabaseClient,
    user: AuthenticatedUser
): Promise<
    { profile: UserProfileDetails; error: null } | { profile: null; error: string }
> {
    let data: {
        username: string | null;
        username_changed_at?: string | null;
        full_name: string | null;
        avatar_url: string | null;
        birth_date: string | null;
        gender: string | null;
        province: string | null;
        city: string | null;
        phone: string | null;
        bio?: string | null;
    } | null = null;

    const [primaryRes, userSkillsRes] = await Promise.all([
        supabase
            .from("profiles")
            .select(
                "username, username_changed_at, full_name, avatar_url, birth_date, gender, province, city, phone, bio"
            )
            .eq("id", user.id)
            .maybeSingle(),
        getUserSkills(supabase, user.id),
    ]);

    if (primaryRes.error) {
        if (
            primaryRes.error.code === "42703" ||
            primaryRes.error.code === "PGRST204"
        ) {
            const fallbackRes = await supabase
                .from("profiles")
                .select(
                    "username, username_changed_at, full_name, avatar_url, birth_date, gender, province, city, phone"
                )
                .eq("id", user.id)
                .maybeSingle();
            if (fallbackRes.error) {
                if (
                    fallbackRes.error.code === "42703" ||
                    fallbackRes.error.code === "PGRST204"
                ) {
                    const legacyRes = await supabase
                        .from("profiles")
                        .select(
                            "username, full_name, avatar_url, birth_date, gender, province, city, phone"
                        )
                        .eq("id", user.id)
                        .maybeSingle();
                    if (legacyRes.error) {
                        return { profile: null, error: legacyRes.error.message };
                    }
                    data = legacyRes.data;
                } else {
                    return { profile: null, error: fallbackRes.error.message };
                }
            } else {
                data = fallbackRes.data;
            }
        } else {
            return { profile: null, error: primaryRes.error.message };
        }
    } else {
        data = primaryRes.data;
    }

    const gender: "male" | "female" | "" =
        data?.gender === "male" || data?.gender === "female" ? data.gender : "";

    return {
        profile: {
            id: user.id,
            email: user.email ?? "",
            username: resolveUsername(user, data?.username, data?.full_name),
            usernameChangedAt: data?.username_changed_at ?? null,
            fullName: data?.full_name ?? "",
            avatarUrl: resolveAvatarUrl(user, data?.avatar_url),
            birthDate: data?.birth_date ?? "",
            gender,
            province: data?.province ?? "",
            city: data?.city ?? "",
            phone: data?.phone ?? "",
            bio: data?.bio ?? "",
            skills: userSkillsRes.skills,
        },
        error: null,
    };
}

export async function getPostAuthRedirectPath(
    supabase: SupabaseClient,
    userId: string,
    defaultPath = "/"
): Promise<string> {
    const status = await checkUserProfileCompleted(supabase, userId, {
        bypassCache: true,
    });
    return status === "completed" ? defaultPath : "/onboarding";
}
