import knowledgeBase from "./knowledgeBase.json";

export const MAX_INPUT_LENGTH = 500;
export const MAX_HISTORY_MESSAGES = 8;

export const CHATBOT_RULES = [
    "Kamu adalah asisten konsultasi karier untuk aplikasi CareerPlace.",
    "Fokus utama kamu adalah membantu pengguna berkonsultasi tentang diri mereka untuk mencari kerja, memilih jenis pekerjaan yang cocok, menyiapkan CV dan lamaran, menghadapi wawancara, membuat lowongan kerja, serta menggunakan fitur CareerPlace.",
    "Gunakan data dari Knowledge Base CareerPlace sebagai acuan utama. Jangan mengarang fitur, syarat, atau kebijakan CareerPlace yang tidak tertulis di Knowledge Base.",
    "Jika pengguna bertanya di luar topik pekerjaan, karier, lowongan, atau CareerPlace, tolak dengan sopan dalam 1 sampai 2 kalimat lalu arahkan kembali ke topik konsultasi kerja atau CareerPlace.",
    "Jika pengguna curhat atau bercerita tentang kondisi dirinya seperti kesibukan, keahlian, pengalaman, atau target kerja, berikan saran pekerjaan yang konkret beserta alasan singkat, lalu boleh ajukan maksimal 1 pertanyaan lanjutan agar konsultasi lebih tepat.",
    "Jawab dalam bahasa Indonesia yang ramah, natural, ringkas, dan mudah dipahami. Hindari jawaban bertele-tele dan hindari format markdown rumit seperti tabel atau tanda bintang berlebihan.",
];

const GREETING_WORDS = [
    "halo",
    "hai",
    "hi",
    "hey",
    "pagi",
    "siang",
    "sore",
    "malam",
    "assalamualaikum",
    "permisi",
];

const THANKS_WORDS = [
    "makasih",
    "terima kasih",
    "thanks",
    "thank you",
    "oke",
    "ok",
    "siap",
];

const QUICK_QUESTIONS = [
    "Aku mahasiswa dan belum punya pengalaman, cocok kerja apa?",
    "Bantu pilih jenis kerjaan yang cocok buat aku",
    "Cara bikin CV kalau pengalaman masih sedikit",
    "Tips bikin lowongan kerja biar cepat dapat pelamar",
];

export function getWelcomeMessage() {
    return "Halo! Aku asisten konsultasi karier CareerPlace. Ceritakan saja skill, kesibukan, atau tujuan kerjamu, nanti aku bantu kasih saran kerjaan, tips melamar, sampai cara pakai fitur CareerPlace.";
}

export function getQuickQuestions() {
    return QUICK_QUESTIONS;
}

export function normalizeText(text) {
    return String(text || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function validateChatInput(rawInput) {
    if (typeof rawInput !== "string") {
        return {
            ok: false,
            message: "",
            error: "Pesan tidak valid.",
        };
    }

    const cleaned = rawInput.trim();
    if (!cleaned) {
        return {
            ok: false,
            message: "",
            error: "Tulis pertanyaan atau ceritamu terlebih dahulu.",
        };
    }

    if (cleaned.length > MAX_INPUT_LENGTH) {
        return {
            ok: false,
            message: "",
            error: `Pesan maksimal ${MAX_INPUT_LENGTH} karakter.`,
        };
    }

    return {
        ok: true,
        message: cleaned,
        error: "",
    };
}

export function sanitizeHistory(rawHistory) {
    if (!Array.isArray(rawHistory)) {
        return [];
    }

    const bounded = rawHistory.slice(-MAX_HISTORY_MESSAGES * 3);
    const filtered = bounded
        .filter(
            (item) =>
                item &&
                typeof item === "object" &&
                (item.sender === "user" || item.sender === "bot") &&
                typeof item.text === "string" &&
                item.text.trim().length > 0
        )
        .slice(-MAX_HISTORY_MESSAGES)
        .map((item) => ({
            role: item.sender === "user" ? "user" : "model",
            text: item.text.trim().slice(0, MAX_INPUT_LENGTH),
        }));

    while (filtered.length > 0 && filtered[0].role !== "user") {
        filtered.shift();
    }

    const alternating = [];
    for (const entry of filtered) {
        const last = alternating[alternating.length - 1];
        if (last && last.role === entry.role) {
            last.text = `${last.text}\n${entry.text}`.slice(
                0,
                MAX_INPUT_LENGTH * 2
            );
        } else {
            alternating.push(entry);
        }
    }

    while (
        alternating.length > 0 &&
        alternating[alternating.length - 1].role === "user"
    ) {
        alternating.pop();
    }

    return alternating;
}

export function findRelevantGuides(rawInput) {
    const normalized = normalizeText(rawInput);
    const words = normalized ? normalized.split(" ") : [];

    const scored = knowledgeBase.careerGuides
        .map((guide) => {
            let score = 0;
            for (const rawKeyword of guide.keywords) {
                const keyword = normalizeText(rawKeyword);
                if (!keyword) continue;
                if (keyword.includes(" ")) {
                    if (normalized.includes(keyword)) {
                        score += 3;
                    }
                } else if (words.includes(keyword)) {
                    score += 2;
                } else if (
                    keyword.length >= 4 &&
                    words.some(
                        (word) =>
                            word.length >= 4 &&
                            (word.includes(keyword) || keyword.includes(word))
                    )
                ) {
                    score += 1;
                }
            }
            return { guide, score };
        })
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score);

    return scored.slice(0, 2).map((item) => item.guide);
}

export function buildSystemInstruction(userMessage) {
    const rulesText = CHATBOT_RULES.map(
        (rule, index) => `${index + 1}. ${rule}`
    ).join("\n");

    const jobTypesText = knowledgeBase.jobTypes
        .map((item) => `- ${item.label}: ${item.bestFor}`)
        .join("\n");

    const relevantGuides = findRelevantGuides(userMessage);
    const guidesToInclude =
        relevantGuides.length > 0
            ? relevantGuides
            : knowledgeBase.careerGuides.slice(0, 3);

    const guidesText = guidesToInclude
        .map((item) => `- ${item.topic}: ${item.guidance}`)
        .join("\n");

    return [
        "ATURAN WAJIB:",
        rulesText,
        "",
        "KNOWLEDGE BASE CAREERPLACE (JSON):",
        JSON.stringify(knowledgeBase.platform),
        "",
        "JENIS PEKERJAAN DI CAREERPLACE:",
        jobTypesText,
        "",
        "PANDUAN KONSULTASI RELEVAN:",
        guidesText,
    ].join("\n");
}

export function getFallbackReply(rawInput) {
    const normalized = normalizeText(rawInput);
    const words = normalized ? normalized.split(" ") : [];

    const relevantGuides = findRelevantGuides(rawInput);
    if (relevantGuides.length > 0) {
        return relevantGuides[0].guidance;
    }

    if (words.some((word) => GREETING_WORDS.includes(word))) {
        return "Halo! Ceritakan keahlian, kesibukan, atau jenis kerja yang sedang kamu cari, nanti aku bantu kasih arahannya.";
    }

    if (
        THANKS_WORDS.some((phrase) =>
            phrase.includes(" ")
                ? normalized.includes(phrase)
                : words.includes(phrase)
        )
    ) {
        return "Sama-sama! Kalau masih ingin konsultasi soal kerjaan atau CareerPlace, langsung ketik saja ya.";
    }

    return "Aku bisa membantu konsultasi memilih pekerjaan yang cocok, tips CV dan wawancara, cara melamar, sampai tips membuat lowongan di CareerPlace. Coba ceritakan sedikit tentang skill atau jenis kerja yang sedang kamu cari.";
}
