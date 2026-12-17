
import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";
import type { PublicProfileSummary } from "@/app/lib/dashboard/types";
import type {
    ChatConversationItem,
    ChatJobSummary,
} from "@/app/lib/chat/types";

const MAX_MESSAGE_LENGTH = 1000;

type RawConversationRow = {
    id: string;
    job_id: string;
    employer_id: string;
    applicant_id: string;
    updated_at: string;
};

type RawMessageRow = {
    id: string;
    conversation_id: string;
    sender_id: string;
    content: string;
    is_read: boolean;
    created_at: string;
};

function isMissingTableError(code?: string): boolean {
    return code === "42P01" || code === "PGRST205";
}

export async function GET() {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return NextResponse.json(
                { error: "Koneksi ke server autentikasi terganggu. Coba muat ulang." },
                { status: 503 }
            );
        }
        return NextResponse.json(
            { error: "Kamu harus login terlebih dahulu." },
            { status: 401 }
        );
    }

    // Prevent banned users from accessing chat.
    const accountFailure = await getAccountAccessFailure(supabase, user.id);

    if (accountFailure?.status === 503) {
        return NextResponse.json(
            {
                error: accountFailure.error,
                code: "ACCOUNT_STATUS_UNAVAILABLE",
            },
            { status: 503 }
        );
    }

    if (accountFailure) {
        return NextResponse.json(
            {
                error: "Akunmu sedang diblokir dan tidak dapat menggunakan fitur chat.",
                code: "USER_BANNED",
            },
            { status: 403 }
        );
    }

    const { data: rawConversations, error: convError } = await supabase
        .from("chat_conversations")
        .select("id, job_id, employer_id, applicant_id, updated_at")
        .or(`employer_id.eq.${user.id},applicant_id.eq.${user.id}`)
        .order("updated_at", { ascending: false })
        .limit(100);

    if (convError) {
        if (isMissingTableError(convError.code)) {
            return NextResponse.json({
                conversations: [],
                currentUserId: user.id,
                migrationRequired: true,
            });
        }

        return NextResponse.json(
            { error: "Gagal memuat daftar percakapan." },
            { status: 500 }
        );
    }

    const rows = (rawConversations ?? []) as RawConversationRow[];

    if (rows.length === 0) {
        return NextResponse.json({
            conversations: [],
            currentUserId: user.id,
        });
    }

    const conversationIds = rows.map((row) => row.id);

    const jobIds = Array.from(
        new Set(rows.map((row) => row.job_id))
    );

    const otherUserIds = Array.from(
        new Set(
            rows.map((row) =>
                row.employer_id === user.id
                    ? row.applicant_id
                    : row.employer_id
            )
        )
    );

    const [jobsRes, profilesRes, messagesRes] = await Promise.all([
        supabase
            .from("job_listings")
            .select("id, title, status")
            .in("id", jobIds),

        supabase
            .from("public_profiles")
            .select("id, username, full_name, avatar_url, city")
            .in("id", otherUserIds),

        supabase
            .from("chat_messages")
            .select(
                "id, conversation_id, sender_id, content, is_read, created_at"
            )
            .in("conversation_id", conversationIds)
            .order("created_at", { ascending: false }),
    ]);

    const jobMap = new Map<string, ChatJobSummary>();

    for (const job of (jobsRes.data ?? []) as ChatJobSummary[]) {
        jobMap.set(job.id, job);
    }

    const profileMap = new Map<string, PublicProfileSummary>();

    for (const profile of (
        profilesRes.data ?? []
    ) as PublicProfileSummary[]) {
        profileMap.set(profile.id, profile);
    }

    const lastMessageMap = new Map<string, RawMessageRow>();
    const unreadCountMap = new Map<string, number>();

    for (const msg of (
        messagesRes.data ?? []
    ) as RawMessageRow[]) {
        if (!lastMessageMap.has(msg.conversation_id)) {
            lastMessageMap.set(msg.conversation_id, msg);
        }

        if (msg.sender_id !== user.id && !msg.is_read) {
            unreadCountMap.set(
                msg.conversation_id,
                (unreadCountMap.get(msg.conversation_id) ?? 0) + 1
            );
        }
    }

    const conversations: ChatConversationItem[] = rows.map((row) => {
        const isEmployer = row.employer_id === user.id;

        const otherId = isEmployer
            ? row.applicant_id
            : row.employer_id;

        const lastMsg = lastMessageMap.get(row.id);

        return {
            id: row.id,
            jobId: row.job_id,
            job: jobMap.get(row.job_id) ?? null,
            otherUser: profileMap.get(otherId) ?? null,
            role: isEmployer ? "employer" : "applicant",

            lastMessage: lastMsg
                ? {
                      content: lastMsg.content,
                      senderId: lastMsg.sender_id,
                      createdAt: lastMsg.created_at,
                  }
                : null,

            unreadCount: unreadCountMap.get(row.id) ?? 0,
            updatedAt: row.updated_at,
        };
    });

    return NextResponse.json({
        conversations,
        currentUserId: user.id,
    });
}

export async function POST(request: Request) {
    const supabase = await createClient();
    const { user, transientError } = await getAuthenticatedUser(supabase);

    if (!user) {
        if (transientError) {
            return NextResponse.json(
                { error: "Koneksi ke server autentikasi terganggu. Coba muat ulang." },
                { status: 503 }
            );
        }
        return NextResponse.json(
            { error: "Kamu harus login terlebih dahulu." },
            { status: 401 }
        );
    }

    // Prevent banned users from creating conversations.
    const accountFailure = await getAccountAccessFailure(supabase, user.id);

    if (accountFailure?.status === 503) {
        return NextResponse.json(
            {
                error: accountFailure.error,
                code: "ACCOUNT_STATUS_UNAVAILABLE",
            },
            { status: 503 }
        );
    }

    if (accountFailure) {
        return NextResponse.json(
            {
                error: "Akunmu sedang diblokir dan tidak dapat menggunakan fitur chat.",
                code: "USER_BANNED",
            },
            { status: 403 }
        );
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json(
            { error: "Format permintaan tidak valid." },
            { status: 400 }
        );
    }

    const jobId = body.job_id;

    if (!isValidUuid(jobId)) {
        return NextResponse.json(
            { error: "Lowongan tidak valid." },
            { status: 400 }
        );
    }

    if (
        body.message !== undefined &&
        body.message !== null &&
        typeof body.message !== "string"
    ) {
        return NextResponse.json(
            { error: "Format pesan tidak valid." },
            { status: 400 }
        );
    }

    const rawMessage =
        typeof body.message === "string"
            ? body.message.trim()
            : "";

    if (rawMessage.length > MAX_MESSAGE_LENGTH) {
        return NextResponse.json(
            {
                error: `Pesan maksimal ${MAX_MESSAGE_LENGTH} karakter.`,
            },
            { status: 400 }
        );
    }

    const { data: job, error: jobError } = await supabase
        .from("job_listings")
        .select("id, employer_id")
        .eq("id", jobId)
        .maybeSingle();

    if (jobError) {
        return NextResponse.json(
            { error: "Gagal memverifikasi data lowongan." },
            { status: 500 }
        );
    }

    if (!job) {
        return NextResponse.json(
            { error: "Lowongan tidak ditemukan." },
            { status: 404 }
        );
    }

    if (job.employer_id === user.id) {
        return NextResponse.json(
            {
                error: "Kamu tidak bisa memulai chat ke lowongan milikmu sendiri.",
            },
            { status: 403 }
        );
    }

    const { data: existing, error: findError } = await supabase
        .from("chat_conversations")
        .select("id")
        .eq("job_id", job.id)
        .eq("applicant_id", user.id)
        .maybeSingle();

    if (findError) {
        if (isMissingTableError(findError.code)) {
            return NextResponse.json(
                {
                    error: "Tabel chat belum dibuat di database Supabase.",
                },
                { status: 503 }
            );
        }

        return NextResponse.json(
            { error: "Gagal membuka percakapan." },
            { status: 500 }
        );
    }

    let conversationId = existing?.id ?? "";

    if (!conversationId) {
        const { data: created, error: createError } = await supabase
            .from("chat_conversations")
            .insert({
                job_id: job.id,
                employer_id: job.employer_id,
                applicant_id: user.id,
            })
            .select("id")
            .single();

        if (createError || !created) {
            if (createError?.code === "23505") {
                const { data: retry } = await supabase
                    .from("chat_conversations")
                    .select("id")
                    .eq("job_id", job.id)
                    .eq("applicant_id", user.id)
                    .maybeSingle();

                conversationId = retry?.id ?? "";
            }

            if (!conversationId) {
                if (createError?.code === "42501") {
                    return NextResponse.json(
                        {
                            error: "Kamu tidak memiliki izin untuk membuat percakapan ini.",
                        },
                        { status: 403 }
                    );
                }
                return NextResponse.json(
                    {
                        error: "Gagal membuat percakapan baru.",
                    },
                    { status: 500 }
                );
            }
        } else {
            conversationId = created.id;
        }
    }

    let createdMessage = null;

    if (rawMessage) {
        const { data: msgData, error: msgError } = await supabase
            .from("chat_messages")
            .insert({
                conversation_id: conversationId,
                sender_id: user.id,
                content: rawMessage,
            })
            .select(
                "id, conversation_id, sender_id, content, is_read, created_at"
            )
            .single();

        if (msgError || !msgData) {
            return NextResponse.json(
                {
                    error: "Percakapan dibuat, tetapi pesan gagal dikirim.",
                },
                { status: 500 }
            );
        }

        createdMessage = {
            id: msgData.id,
            conversationId: msgData.conversation_id,
            senderId: msgData.sender_id,
            content: msgData.content,
            isRead: msgData.is_read,
            createdAt: msgData.created_at,
        };
    }

    return NextResponse.json(
        {
            conversationId,
            message: createdMessage,
        },
        { status: createdMessage ? 201 : 200 }
    );
}
