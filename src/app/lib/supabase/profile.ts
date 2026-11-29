import type { SupabaseClient } from "@supabase/supabase-js";

export type ProfileCompletionStatus = "completed" | "incomplete" | "error";

export type UserProfileLocation = {
    full_name: string | null;
    province: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
};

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
            "profile_completed, full_name, birth_date, gender, province, city, phone, latitude, longitude"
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
            full_name: profile.full_name ?? null,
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

export async function isUserProfileCompleted(
    supabase: SupabaseClient,
    userId: string,
    options?: { bypassCache?: boolean }
): Promise<boolean> {
    const status = await checkUserProfileCompleted(supabase, userId, options);
    return status === "completed";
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
        .select("full_name, province, city, latitude, longitude")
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
              full_name: data.full_name ?? null,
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
