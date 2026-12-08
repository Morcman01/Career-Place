"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import UserAvatar from "@/app/components/UserAvatar";
import { formatRelativeDate } from "@/app/lib/format";
import { getPublicProfileDisplayName } from "@/app/lib/dashboard/types";
import type {
    ChatConversationDetail,
    ChatConversationItem,
    ChatMessageItem,
} from "@/app/lib/chat/types";

type ChatRoomClientProps = {
    initialConversationId?: string;
    embedded?: boolean;
};

function formatMessageTime(isoDate: string): string {
    return new Date(isoDate).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
    });
}

export default function ChatRoomClient({
    initialConversationId = "",
    embedded = false,
}: ChatRoomClientProps) {
    const router = useRouter();
    const [conversations, setConversations] = useState<ChatConversationItem[]>(
        []
    );
    const [activeId, setActiveId] = useState(initialConversationId);
    const [activeDetail, setActiveDetail] =
        useState<ChatConversationDetail | null>(null);
    const [messages, setMessages] = useState<ChatMessageItem[]>([]);
    const [currentUserId, setCurrentUserId] = useState("");
    const [loadingList, setLoadingList] = useState(true);
    const [loadedConversationId, setLoadedConversationId] = useState("");
    const [listError, setListError] = useState("");
    const [messageError, setMessageError] = useState("");
    const [input, setInput] = useState("");
    const [sending, setSending] = useState(false);
    const bottomRef = useRef<HTMLDivElement | null>(null);
    const prevMessageCountRef = useRef(0);

    const loadingMessages =
        Boolean(activeId) && loadedConversationId !== activeId;

    const loadConversations = useCallback(
        async (silent = false) => {
            try {
                const res = await fetch("/api/chats");
                if (res.status === 401) {
                    router.replace("/login");
                    return;
                }
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    if (!silent) {
                        setListError(
                            data.error ?? "Gagal memuat daftar pesan."
                        );
                    }
                    return;
                }

                const items = Array.isArray(data.conversations)
                    ? (data.conversations as ChatConversationItem[])
                    : [];
                setConversations(items);
                if (typeof data.currentUserId === "string") {
                    setCurrentUserId(data.currentUserId);
                }
                setListError("");

                setActiveId((prev) => {
                    if (prev && items.some((item) => item.id === prev)) {
                        return prev;
                    }
                    return items[0]?.id ?? "";
                });
            } catch {
                if (!silent) {
                    setListError(
                        "Terjadi kesalahan jaringan saat memuat pesan."
                    );
                }
            } finally {
                if (!silent) {
                    setLoadingList(false);
                }
            }
        },
        [router]
    );

    const loadMessages = useCallback(
        async (conversationId: string, silent = false) => {
            if (!conversationId) return;
            try {
                const res = await fetch(
                    `/api/chats/${conversationId}/messages`
                );
                if (res.status === 401) {
                    router.replace("/login");
                    return;
                }
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    if (!silent) {
                        setMessageError(data.error ?? "Gagal memuat isi chat.");
                    }
                    return;
                }

                if (data.conversation) {
                    setActiveDetail(
                        data.conversation as ChatConversationDetail
                    );
                    setCurrentUserId(data.conversation.currentUserId ?? "");
                }
                const nextMessages = Array.isArray(data.messages)
                    ? (data.messages as ChatMessageItem[])
                    : [];
                setMessages(nextMessages);
                setLoadedConversationId(conversationId);
                setMessageError("");

                setConversations((prev) =>
                    prev.map((item) =>
                        item.id === conversationId
                            ? { ...item, unreadCount: 0 }
                            : item
                    )
                );
            } catch {
                if (!silent) {
                    setMessageError("Koneksi terganggu saat memuat chat.");
                }
            }
        },
        [router]
    );

    useEffect(() => {
        const initTimer = setTimeout(() => {
            void loadConversations(false);
        }, 0);
        const timer = setInterval(() => {
            void loadConversations(true);
        }, 8000);
        return () => {
            clearTimeout(initTimer);
            clearInterval(timer);
        };
    }, [loadConversations]);

    useEffect(() => {
        if (!activeId) return;
        prevMessageCountRef.current = 0;
        const initTimer = setTimeout(() => {
            void loadMessages(activeId, false);
        }, 0);
        const timer = setInterval(() => {
            void loadMessages(activeId, true);
        }, 4000);
        return () => {
            clearTimeout(initTimer);
            clearInterval(timer);
        };
    }, [activeId, loadMessages]);

    useEffect(() => {
        if (messages.length > prevMessageCountRef.current) {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        }
        prevMessageCountRef.current = messages.length;
    }, [messages]);

    async function handleSend(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        const content = input.trim();
        if (!content || !activeId || sending) return;

        setSending(true);
        setMessageError("");
        try {
            const res = await fetch(`/api/chats/${activeId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content }),
            });
            if (res.status === 401) {
                router.replace("/login");
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessageError(data.error ?? "Gagal mengirim pesan.");
                return;
            }

            if (data.message) {
                const newMsg = data.message as ChatMessageItem;
                setMessages((prev) => [...prev, newMsg]);
                setConversations((prev) => {
                    const updated = prev.map((item) =>
                        item.id === activeId
                            ? {
                                  ...item,
                                  lastMessage: {
                                      content: newMsg.content,
                                      senderId: newMsg.senderId,
                                      createdAt: newMsg.createdAt,
                                  },
                                  updatedAt: newMsg.createdAt,
                              }
                            : item
                    );
                    return updated.sort(
                        (a, b) =>
                            new Date(b.updatedAt).getTime() -
                            new Date(a.updatedAt).getTime()
                    );
                });
            }
            setInput("");
        } catch {
            setMessageError("Terjadi kesalahan jaringan saat mengirim pesan.");
        } finally {
            setSending(false);
        }
    }

    const activeOtherName = getPublicProfileDisplayName(
        activeDetail?.otherUser ?? null
    );

    const containerHeightClass = embedded
        ? "h-[38rem]"
        : "h-[75vh] min-h-[32rem]";

    if (loadingList) {
        return (
            <div className="rounded-2xl border border-[#E7E2DE] bg-white p-10 text-center text-sm text-[#71717A]">
                Memuat daftar percakapan...
            </div>
        );
    }

    if (listError) {
        return (
            <div className="rounded-2xl border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] p-6 text-center">
                <p className="text-sm font-medium text-[#C81E1E]">
                    {listError}
                </p>
                <button
                    type="button"
                    onClick={() => {
                        setLoadingList(true);
                        void loadConversations(false);
                    }}
                    className="btn-secondary mt-3"
                >
                    Coba Lagi
                </button>
            </div>
        );
    }

    if (conversations.length === 0) {
        return (
            <div className="empty-state">
                <Image
                    src="/images/mascot-antena.jpg"
                    alt="Maskot Careerplace"
                    width={68}
                    height={68}
                    className="mascot-img"
                />
                <h2>Belum ada percakapan</h2>
                <p>
                    Buka detail lowongan kerja lalu kirim pesan untuk mulai
                    mengobrol langsung dengan pembuat lowongan.
                </p>
                {!embedded && (
                    <Link href="/" className="btn-primary">
                        Jelajahi Lowongan
                    </Link>
                )}
            </div>
        );
    }

    return (
        <div
            className={`grid grid-cols-1 overflow-hidden rounded-2xl border border-[#E7E2DE] bg-white shadow-[0_2px_10px_rgba(24,24,27,0.04)] md:grid-cols-3 ${containerHeightClass}`}
        >
            <aside className="flex flex-col border-b border-[#E7E2DE] md:border-r md:border-b-0">
                <div className="border-b border-[#E7E2DE] bg-[#FAF9F7] px-4 py-3.5">
                    <h2 className="text-sm font-bold text-[#18181B]">
                        Daftar Percakapan
                    </h2>
                    <p className="text-xs text-[#71717A]">
                        {conversations.length} percakapan
                    </p>
                </div>

                <div className="flex-1 divide-y divide-[#E7E2DE] overflow-y-auto">
                    {conversations.map((item) => {
                        const isSelected = item.id === activeId;
                        const displayName = getPublicProfileDisplayName(
                            item.otherUser
                        );
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setActiveId(item.id)}
                                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition ${
                                    isSelected
                                        ? "bg-[#FDF2F2]"
                                        : "hover:bg-[#FAF9F7]"
                                }`}
                            >
                                <UserAvatar
                                    name={displayName}
                                    avatarUrl={
                                        item.otherUser?.avatar_url ?? null
                                    }
                                    size="sm"
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="truncate text-sm font-semibold text-[#18181B]">
                                            {displayName}
                                        </p>
                                        {item.unreadCount > 0 && (
                                            <span className="rounded-full bg-[#C81E1E] px-2 py-0.5 text-[11px] font-bold text-white">
                                                {item.unreadCount}
                                            </span>
                                        )}
                                    </div>
                                    <p className="truncate text-xs font-semibold text-[#C81E1E]">
                                        {item.job?.title ?? "Lowongan"}
                                    </p>
                                    <div className="mt-0.5 flex items-center justify-between gap-2">
                                        <p className="truncate text-xs text-[#52525B]">
                                            {item.lastMessage
                                                ? item.lastMessage.content
                                                : "Belum ada pesan"}
                                        </p>
                                        <span className="shrink-0 text-[11px] text-[#71717A]">
                                            {formatRelativeDate(item.updatedAt)}
                                        </span>
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </aside>

            <section className="flex min-h-0 flex-col md:col-span-2">
                {activeDetail ? (
                    <>
                        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E2DE] bg-white px-4 py-3.5">
                            <div className="flex min-w-0 items-center gap-3">
                                <UserAvatar
                                    name={activeOtherName}
                                    avatarUrl={
                                        activeDetail.otherUser?.avatar_url ??
                                        null
                                    }
                                    size="sm"
                                />
                                <div className="min-w-0">
                                    {activeDetail.otherUser ? (
                                        <Link
                                            href={`/users/${activeDetail.otherUser.id}`}
                                            className="block truncate text-sm font-bold text-[#18181B] transition hover:text-[#C81E1E]"
                                        >
                                            {activeOtherName}
                                        </Link>
                                    ) : (
                                        <p className="truncate text-sm font-bold text-[#18181B]">
                                            {activeOtherName}
                                        </p>
                                    )}
                                    <p className="truncate text-xs text-[#71717A]">
                                        {activeDetail.role === "employer"
                                            ? "Pelamar"
                                            : "Pembuat Lowongan"}{" "}
                                        ·{" "}
                                        {activeDetail.job?.title ?? "Lowongan"}
                                    </p>
                                </div>
                            </div>

                            {activeDetail.job && (
                                <Link
                                    href={`/jobs/${activeDetail.job.id}`}
                                    className="btn-secondary text-xs"
                                >
                                    Lihat Lowongan
                                </Link>
                            )}
                        </header>

                        <div className="flex-1 space-y-3 overflow-y-auto bg-[#FAF9F7] p-4">
                            {loadingMessages ? (
                                <p className="text-center text-xs text-[#71717A]">
                                    Memuat percakapan...
                                </p>
                            ) : messages.length === 0 ? (
                                <p className="text-center text-xs text-[#71717A]">
                                    Belum ada pesan di percakapan ini. Mulai
                                    kirim pesan di bawah.
                                </p>
                            ) : (
                                messages.map((msg) => {
                                    const isMine =
                                        msg.senderId === currentUserId;
                                    return (
                                        <div
                                            key={msg.id}
                                            className={`flex flex-col ${
                                                isMine
                                                    ? "items-end"
                                                    : "items-start"
                                            }`}
                                        >
                                            <div
                                                className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                                                    isMine
                                                        ? "bg-[#C81E1E] text-white"
                                                        : "border border-[#E7E2DE] bg-white text-[#18181B]"
                                                }`}
                                            >
                                                <p className="whitespace-pre-wrap break-words">
                                                    {msg.content}
                                                </p>
                                            </div>
                                            <span className="mt-1 text-[11px] text-[#71717A]">
                                                {formatMessageTime(
                                                    msg.createdAt
                                                )}
                                            </span>
                                        </div>
                                    );
                                })
                            )}
                            <div ref={bottomRef} />
                        </div>

                        {messageError && (
                            <div className="border-t border-[rgba(200,30,30,0.28)] bg-[#FDF2F2] px-4 py-2 text-xs font-medium text-[#C81E1E]">
                                {messageError}
                            </div>
                        )}

                        <form
                            onSubmit={handleSend}
                            className="flex items-center gap-2 border-t border-[#E7E2DE] bg-white p-3"
                        >
                            <input
                                type="text"
                                value={input}
                                maxLength={1000}
                                onChange={(e) => setInput(e.target.value)}
                                disabled={sending}
                                placeholder="Tulis pesan..."
                                aria-label="Tulis pesan"
                                className="flex-1 rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#C81E1E] focus:bg-white focus:outline-none disabled:opacity-60"
                            />
                            <button
                                type="submit"
                                disabled={sending || !input.trim()}
                                className="btn-primary"
                            >
                                {sending ? "Mengirim..." : "Kirim"}
                            </button>
                        </form>
                    </>
                ) : (
                    <div className="flex flex-1 items-center justify-center p-6 text-sm text-[#71717A]">
                        Pilih percakapan untuk mulai melihat pesan.
                    </div>
                )}
            </section>
        </div>
    );
}
