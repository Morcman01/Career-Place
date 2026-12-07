import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import {
    buildSystemInstruction,
    getFallbackReply,
    sanitizeHistory,
    validateChatInput,
} from "@/app/lib/chatbot/rules";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

type GeminiPart = {
    text?: string;
};

type GeminiResponse = {
    candidates?: Array<{
        content?: {
            parts?: GeminiPart[];
        };
    }>;
};

function extractGeminiText(data: GeminiResponse): string {
    const parts = data.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) {
        return "";
    }
    return parts
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("")
        .trim();
}

export async function POST(request: Request) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
        return NextResponse.json(
            { error: "Kamu harus login terlebih dahulu." },
            { status: 401 }
        );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
        return NextResponse.json(
            { error: "Format permintaan tidak valid." },
            { status: 400 }
        );
    }

    const validation = validateChatInput(body.message);
    if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
        return NextResponse.json({
            reply: getFallbackReply(validation.message),
            source: "fallback",
        });
    }

    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    const systemInstruction = buildSystemInstruction(validation.message);
    const history = sanitizeHistory(body.history);

    const contents = [
        ...history.map((item) => ({
            role: item.role,
            parts: [{ text: item.text }],
        })),
        {
            role: "user",
            parts: [{ text: validation.message }],
        },
    ];

    try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const geminiRes = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
                system_instruction: {
                    parts: [{ text: systemInstruction }],
                },
                contents,
                generationConfig: {
                    temperature: 0.4,
                    maxOutputTokens: 1024,
                },
            }),
        });

        if (!geminiRes.ok) {
            return NextResponse.json({
                reply: getFallbackReply(validation.message),
                source: "fallback",
            });
        }

        const geminiData = (await geminiRes.json()) as GeminiResponse;
        const replyText = extractGeminiText(geminiData);

        if (!replyText) {
            return NextResponse.json({
                reply: getFallbackReply(validation.message),
                source: "fallback",
            });
        }

        return NextResponse.json({
            reply: replyText,
            source: "gemini",
        });
    } catch {
        return NextResponse.json({
            reply: getFallbackReply(validation.message),
            source: "fallback",
        });
    }
}
