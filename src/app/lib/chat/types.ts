import type { PublicProfileSummary } from "@/app/lib/dashboard/types";

export type ChatJobSummary = {
    id: string;
    title: string;
    status: string;
};

export type ChatConversationItem = {
    id: string;
    jobId: string;
    job: ChatJobSummary | null;
    otherUser: PublicProfileSummary | null;
    role: "applicant" | "employer";
    lastMessage: {
        content: string;
        senderId: string;
        createdAt: string;
    } | null;
    unreadCount: number;
    updatedAt: string;
};

export type ChatMessageItem = {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    isRead: boolean;
    createdAt: string;
};

export type ChatConversationDetail = {
    id: string;
    jobId: string;
    job: ChatJobSummary | null;
    otherUser: PublicProfileSummary | null;
    role: "applicant" | "employer";
    currentUserId: string;
};
