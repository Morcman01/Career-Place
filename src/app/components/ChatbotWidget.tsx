"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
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
        <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end">
            {open && (
                <section
                    aria-label="Konsultan Karier CareerPlace"
                    className="mb-3 flex h-[32rem] w-[22rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg sm:w-96"
                >
                    <header className="flex items-center justify-between border-b border-gray-200 bg-blue-600 px-4 py-3 text-white">
                        <div>
                            <h2 className="text-sm font-semibold">
                                Konsultan Karier
                            </h2>
                            <p className="text-xs text-blue-100">
                                Asisten CareerPlace
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={handleReset}
                                disabled={loading}
                                className="rounded-lg px-2 py-1 text-xs font-medium text-blue-100 hover:bg-blue-700 hover:text-white disabled:opacity-50"
                            >
                                Reset
                            </button>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Tutup chat"
                                className="rounded-lg px-2 py-1 text-xs font-medium text-blue-100 hover:bg-blue-700 hover:text-white"
                            >
                                Tutup
                            </button>
                        </div>
                    </header>

                    <div className="flex-1 space-y-3 overflow-y-auto bg-gray-50 p-3">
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
                                        className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed ${
                                            isUser
                                                ? "bg-blue-600 text-white"
                                                : "border border-gray-200 bg-white text-gray-800"
                                        }`}
                                    >
                                        <p className="whitespace-pre-line">
                                            {msg.text}
                                        </p>
                                    </div>
                                    <span className="mt-1 text-[11px] text-gray-400">
                                        {formatMessageTime(msg.timestamp)}
                                    </span>
                                </div>
                            );
                        })}

                        {loading && (
                            <div className="flex items-start">
                                <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-500">
                                    Mengetik...
                                </div>
                            </div>
                        )}

                        <div ref={bottomRef} />
                    </div>

                    {showQuickQuestions && (
                        <div className="flex flex-wrap gap-1.5 border-t border-gray-100 bg-white px-3 py-2">
                            {quickQuestions.map((question) => (
                                <button
                                    key={question}
                                    type="button"
                                    onClick={() => void sendMessage(question)}
                                    className="rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-left text-xs text-gray-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                                >
                                    {question}
                                </button>
                            ))}
                        </div>
                    )}

                    <form
                        onSubmit={handleSubmit}
                        className="flex items-center gap-2 border-t border-gray-200 bg-white p-3"
                    >
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            disabled={loading}
                            placeholder="Ceritakan skill atau tanya soal kerja..."
                            aria-label="Tulis pesan untuk konsultan karier"
                            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none disabled:bg-gray-100"
                        />
                        <button
                            type="submit"
                            disabled={loading}
                            className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                            Kirim
                        </button>
                    </form>
                </section>
            )}

            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className="rounded-full bg-blue-600 px-4 py-3 text-sm font-medium text-white shadow-md hover:bg-blue-700"
            >
                {open ? "Tutup Chat" : "Konsultasi Karier"}
            </button>
        </div>
    );
}
