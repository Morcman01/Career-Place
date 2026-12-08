"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import {
    getQuickQuestions,
    getWelcomeMessage,
} from "@/app/lib/chatbot/rules";

type ChatMessage = {
    id: string;
    sender: "user" | "bot";
    text: string;
    timestamp: string;
};

function createInitialMessages(): ChatMessage[] {
    return [
        {
            id: "welcome",
            sender: "bot",
            text: getWelcomeMessage(),
            timestamp: new Date().toISOString(),
        },
    ];
}

function formatMessageTime(isoDate: string): string {
    return new Date(isoDate).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
    });
}

export default function ChatbotWidget() {
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState<ChatMessage[]>(
        createInitialMessages
    );
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);
    const nextIdRef = useRef(1);
    const bottomRef = useRef<HTMLDivElement | null>(null);

    const quickQuestions = getQuickQuestions();
    const showQuickQuestions = messages.length === 1 && !loading;

    useEffect(() => {
        if (open) {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        }
    }, [messages, loading, open]);

    async function sendMessage(rawText: string) {
        const text = rawText.trim();
        if (!text || loading) return;

        const historyPayload = messages.map((msg) => ({
            sender: msg.sender,
            text: msg.text,
        }));

        const userId = nextIdRef.current;
        nextIdRef.current += 1;

        const userMessage: ChatMessage = {
            id: `user-${userId}`,
            sender: "user",
            text,
            timestamp: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, userMessage]);
        setInput("");
        setLoading(true);

        try {
            const res = await fetch("/api/chatbot", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    message: text,
                    history: historyPayload,
                }),
            });

            const data = await res.json().catch(() => ({}));
            const replyText =
                res.ok && typeof data.reply === "string" && data.reply.trim()
                    ? data.reply.trim()
                    : typeof data.error === "string" && data.error
                      ? data.error
                      : "Maaf, sedang ada kendala saat memproses pesanmu. Coba kirim ulang sebentar lagi.";

            const botId = nextIdRef.current;
            nextIdRef.current += 1;

            setMessages((prev) => [
                ...prev,
                {
                    id: `bot-${botId}`,
                    sender: "bot",
                    text: replyText,
                    timestamp: new Date().toISOString(),
                },
            ]);
        } catch {
            const botId = nextIdRef.current;
            nextIdRef.current += 1;

            setMessages((prev) => [
                ...prev,
                {
                    id: `bot-${botId}`,
                    sender: "bot",
                    text: "Koneksi sedang bermasalah. Coba kirim pesanmu lagi ya.",
                    timestamp: new Date().toISOString(),
                },
            ]);
        } finally {
            setLoading(false);
        }
    }

    function handleSubmit(ev: FormEvent<HTMLFormElement>) {
        ev.preventDefault();
        void sendMessage(input);
    }

    function handleReset() {
        if (loading) return;
        setMessages(createInitialMessages());
        setInput("");
    }

    return (
        <div className="fixed right-5 bottom-5 z-50 flex flex-col items-end">
            {open && (
                <section
                    aria-label="Konsultan Karier Careerplace"
                    className="mb-3 flex h-[32rem] w-[22rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E7E2DE] bg-white shadow-[0_20px_48px_-16px_rgba(24,24,27,0.22)] sm:w-96"
                >
                    <header className="flex items-center justify-between border-b border-[#E7E2DE] bg-[#FAF9F7] px-4 py-3">
                        <div className="flex items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[rgba(200,30,30,0.28)] bg-[#FDF2F2]">
                                <Image
                                    src="/images/mascot-antena.jpg"
                                    alt="Si Antena"
                                    width={36}
                                    height={36}
                                    className="mascot-img h-full w-full object-cover"
                                />
                            </span>
                            <div>
                                <h2 className="text-sm font-bold text-[#18181B]">
                                    Konsultan Karier
                                </h2>
                                <p className="text-xs text-[#71717A]">
                                    Si Antena · Careerplace
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={handleReset}
                                disabled={loading}
                                className="rounded-lg px-2 py-1 text-xs font-semibold text-[#52525B] transition hover:bg-[#FDF2F2] hover:text-[#C81E1E] disabled:opacity-50"
                            >
                                Reset
                            </button>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Tutup chat"
                                className="rounded-lg px-2 py-1 text-xs font-semibold text-[#52525B] transition hover:bg-[#FDF2F2] hover:text-[#C81E1E]"
                            >
                                Tutup
                            </button>
                        </div>
                    </header>

                    <div className="flex-1 space-y-3 overflow-y-auto bg-[#FAF9F7] p-3.5">
                        {messages.map((msg) => {
                            const isUser = msg.sender === "user";
                            return (
                                <div
                                    key={msg.id}
                                    className={`flex flex-col ${
                                        isUser ? "items-end" : "items-start"
                                    }`}
                                >
                                    <div
                                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                                            isUser
                                                ? "bg-[#C81E1E] text-white"
                                                : "border border-[#E7E2DE] bg-white text-[#18181B]"
                                        }`}
                                    >
                                        <p className="whitespace-pre-line">
                                            {msg.text}
                                        </p>
                                    </div>
                                    <span className="mt-1 text-[11px] text-[#71717A]">
                                        {formatMessageTime(msg.timestamp)}
                                    </span>
                                </div>
                            );
                        })}

                        {loading && (
                            <div className="flex items-start">
                                <div className="rounded-2xl border border-[#E7E2DE] bg-white px-3.5 py-2 text-sm text-[#71717A]">
                                    Mengetik...
                                </div>
                            </div>
                        )}

                        <div ref={bottomRef} />
                    </div>

                    {showQuickQuestions && (
                        <div className="flex flex-wrap gap-1.5 border-t border-[#E7E2DE] bg-white px-3.5 py-2.5">
                            {quickQuestions.map((question) => (
                                <button
                                    key={question}
                                    type="button"
                                    onClick={() => void sendMessage(question)}
                                    className="rounded-full border border-[#E7E2DE] bg-[#FAF9F7] px-2.5 py-1 text-left text-xs font-medium text-[#52525B] transition hover:border-[rgba(200,30,30,0.28)] hover:bg-[#FDF2F2] hover:text-[#C81E1E]"
                                >
                                    {question}
                                </button>
                            ))}
                        </div>
                    )}

                    <form
                        onSubmit={handleSubmit}
                        className="flex items-center gap-2 border-t border-[#E7E2DE] bg-white p-3"
                    >
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            disabled={loading}
                            placeholder="Ceritakan skill atau tanya soal kerja..."
                            aria-label="Tulis pesan untuk konsultan karier"
                            className="flex-1 rounded-xl border border-[#E7E2DE] bg-[#FAF9F7] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#C81E1E] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary px-3.5 py-2 text-sm"
                        >
                            Kirim
                        </button>
                    </form>
                </section>
            )}

            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-full border border-[#C81E1E] bg-[#C81E1E] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(200,30,30,0.45)] transition hover:bg-[#A31616]"
            >
                <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-[#FDF2F2]">
                    <Image
                        src="/images/mascot-antena.jpg"
                        alt=""
                        width={24}
                        height={24}
                        className="mascot-img h-full w-full object-cover"
                    />
                </span>
                <span>{open ? "Tutup Chat" : "Konsultasi Karier"}</span>
            </button>
        </div>
    );
}
