
import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { getAuthenticatedUser } from "@/app/lib/supabase/auth";
import { getAccountAccessFailure } from "@/app/lib/auth/require-admin";
import { isValidUuid } from "@/app/lib/validation/common";
import type { PublicProfileSummary } from "@/app/lib/dashboard/types";
import type {
    ChatConversationDetail,
    ChatJobSummary,
    ChatMessageItem,
} from "@/app/lib/chat/types";

const MAX_MESSAGE_LENGTH = 1000;

function isMissingTableError(code?: string): boolean {
    return code === "42P01" || code === "PGRST205";
}

type RawMessageRow = {
    id: string;
    conversation_id: string;
    sender_id: string;
    content: string;
    is_read: boolean;
    created_at: string;
};

export async function GET(
    _request: Request,
    context: { params: Promise<{ conversationId: string }> }
) {
    const { conversationId } = await context.params;

    if (!isValidUuid(conversationId)) {
        return NextResponse.json(
            { error: "Percakapan tidak valid." },
            { status: 400 }
        );
    }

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

    const { data: conversation, error: convError } = await supabase
        .from("chat_conversations")
        .select("id, job_id, employer_id, applicant_id")
        .eq("id", conversationId)
        .maybeSingle();

    if (convError) {
        if (isMissingTableError(convError.code)) {
            return NextResponse.json(
                { error: "Tabel chat belum dibuat di database Supabase." },
                { status: 503 }
            );
        }
        return NextResponse.json(
            { error: "Gagal memuat percakapan." },
            { status: 500 }
        );
    }

    if (!conversation) {
        return NextResponse.json(
            { error: "Percakapan tidak ditemukan." },
            { status: 404 }
        );
    }

    const isEmployer = conversation.employer_id === user.id;
    const isApplicant = conversation.applicant_id === user.id;

    if (!isEmployer && !isApplicant) {
        return NextResponse.json(
            { error: "Kamu tidak memiliki akses ke percakapan ini." },
            { status: 403 }
        );
    }

    const otherUserId = isEmployer
        ? conversation.applicant_id
        : conversation.employer_id;

    const [jobRes, otherUserRes, messagesRes] = await Promise.all([
        supabase
            .from("job_listings")
            .select("id, title, status")
            .eq("id", conversation.job_id)
            .maybeSingle(),

        supabase
            .from("public_profiles")
            .select("id, username, full_name, avatar_url, city")
            .eq("id", otherUserId)
            .maybeSingle(),

        supabase
            .from("chat_messages")
            .select(
                "id, conversation_id, sender_id, content, is_read, created_at"
            )
            .eq("conversation_id", conversation.id)
            .order("created_at", { ascending: true }),
    ]);

    if (messagesRes.error) {
        return NextResponse.json(
            { error: "Gagal memuat pesan." },
            { status: 500 }
        );
    }

    // Mark incoming unread messages as read.
    const {
        data: markedMessages,
        error: markReadError,
    } = await supabase
        .from("chat_messages")
        .update({ is_read: true })
        .eq("conversation_id", conversation.id)
        .neq("sender_id", user.id)
        .eq("is_read", false)
        .select("id");

    if (markReadError) {
        console.warn(
            "[chats] Failed to mark messages as read:",
            markReadError.code,
            markReadError.message
        );

        return NextResponse.json(
            {
                error: "Gagal memperbarui status pesan.",
            },
            { status: 500 }
        );
    }

    const markedMessageIds = new Set(
        (markedMessages ?? []).map((message) => message.id)
    );

    const detail: ChatConversationDetail = {
        id: conversation.id,
        jobId: conversation.job_id,
        job: (jobRes.data as ChatJobSummary | null) ?? null,
        otherUser:
            (otherUserRes.data as PublicProfileSummary | null) ?? null,
        role: isEmployer ? "employer" : "applicant",
        currentUserId: user.id,
    };

    const messages: ChatMessageItem[] = (
        (messagesRes.data ?? []) as RawMessageRow[]
    ).map((row) => ({
        id: row.id,
        conversationId: row.conversation_id,
        senderId: row.sender_id,
        content: row.content,
        isRead:
            row.is_read || markedMessageIds.has(row.id),
        createdAt: row.created_at,
    }));

    return NextResponse.json({
        conversation: detail,
        messages,
    });
}

export async function POST(
    request: Request,
    context: { params: Promise<{ conversationId: string }> }
) {
    const { conversationId } = await context.params;

    if (!isValidUuid(conversationId)) {
        return NextResponse.json(
            { error: "Percakapan tidak valid." },
            { status: 400 }
        );
    }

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

    // Prevent banned users from sending messages.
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
            { error: "Format pesan tidak valid." },
            { status: 400 }
        );
    }

    const content =
        typeof body.content === "string"
            ? body.content.trim()
            : "";

    if (!content) {
        return NextResponse.json(
            { error: "Pesan tidak boleh kosong." },
            { status: 400 }
        );
    }

    if (content.length > MAX_MESSAGE_LENGTH) {
        return NextResponse.json(
            {
                error: `Pesan maksimal ${MAX_MESSAGE_LENGTH} karakter.`,
            },
            { status: 400 }
        );
    }

    const { data: conversation, error: convError } = await supabase
        .from("chat_conversations")
        .select("id, employer_id, applicant_id")
        .eq("id", conversationId)
        .maybeSingle();

    if (convError) {
        if (isMissingTableError(convError.code)) {
            return NextResponse.json(
                { error: "Tabel chat belum dibuat di database Supabase." },
                { status: 503 }
            );
        }
        return NextResponse.json(
            { error: "Gagal memuat percakapan." },
            { status: 500 }
        );
    }

    if (!conversation) {
        return NextResponse.json(
            { error: "Percakapan tidak ditemukan." },
            { status: 404 }
        );
    }

    if (
        conversation.employer_id !== user.id &&
        conversation.applicant_id !== user.id
    ) {
        return NextResponse.json(
            { error: "Kamu tidak memiliki akses ke percakapan ini." },
            { status: 403 }
        );
    }

    const { data: inserted, error: insertError } = await supabase
        .from("chat_messages")
        .insert({
            conversation_id: conversation.id,
            sender_id: user.id,
            content,
        })
        .select(
            "id, conversation_id, sender_id, content, is_read, created_at"
        )
        .single();

    if (insertError || !inserted) {
        if (insertError?.code === "42501") {
            return NextResponse.json(
                { error: "Kamu tidak memiliki izin untuk mengirim pesan ini." },
                { status: 403 }
            );
        }
        return NextResponse.json(
            { error: "Gagal mengirim pesan." },
            { status: 500 }
        );
    }

    const message: ChatMessageItem = {
        id: inserted.id,
        conversationId: inserted.conversation_id,
        senderId: inserted.sender_id,
        content: inserted.content,
        isRead: inserted.is_read,
        createdAt: inserted.created_at,
    };

    return NextResponse.json(
        { message },
        { status: 201 }
    );
}
