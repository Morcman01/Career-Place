import { createClient } from "@supabase/supabase-js";

export class AdminClientConfigError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "AdminClientConfigError";
    }
}

export function createAdminClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!supabaseUrl) {
        throw new AdminClientConfigError(
            "Konfigurasi NEXT_PUBLIC_SUPABASE_URL belum diatur di server."
        );
    }

    if (!serviceRoleKey) {
        throw new AdminClientConfigError(
            "Konfigurasi SUPABASE_SERVICE_ROLE_KEY belum diatur di server."
        );
    }

    return createClient(supabaseUrl, serviceRoleKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        },
    });
}
