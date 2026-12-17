import type { SkillItem } from "./constants";

export type SkillMatchCandidate = {
    title?: string | null;
    description?: string | null;
    category?: {
        name?: string | null;
        slug?: string | null;
    } | null;
};

export type SkillMatchResult = {
    similarity: number;
    matchedSkills: string[];
    directMatches: string[];
    categoryAffinityMatches: string[];
    reason: string | null;
};

type SkillSignals = {
    keywords: string[];
    categoryKeywords: string[];
};

const CATEGORY_AFFINITY_MAP: Record<string, string[]> = {
    "Kuliner, Kafe & F&B": [
        "kuliner",
        "f&b",
        "fnb",
        "food",
        "beverage",
        "makanan",
        "minuman",
        "kafe",
        "cafe",
        "kopi",
        "kedai",
        "restoran",
        "resto",
        "dapur",
        "katering",
        "catering",
        "bakery",
        "warung",
    ],
    "Ritel, Penjualan & Pelayanan": [
        "ritel",
        "retail",
        "toko",
        "penjualan",
        "sales",
        "pelayanan",
        "service",
        "kasir",
        "promosi",
        "marketing",
        "minimarket",
        "supermarket",
        "butik",
        "olshop",
        "online shop",
    ],
    "Administrasi & Operasional UMKM": [
        "administrasi",
        "admin",
        "keuangan",
        "finance",
        "akuntansi",
        "accounting",
        "pembukuan",
        "kantor",
        "office",
        "operasional",
        "umkm",
        "data",
    ],
    "Event, Kreatif & Digital": [
        "event",
        "acara",
        "kreatif",
        "creative",
        "digital",
        "media",
        "desain",
        "design",
        "konten",
        "content",
        "fotografi",
        "videografi",
        "produksi",
        "hiburan",
        "freelance",
    ],
    "Logistik, Gudang & Pengantaran": [
        "logistik",
        "logistics",
        "gudang",
        "warehouse",
        "kurir",
        "pengiriman",
        "pengantaran",
        "delivery",
        "transportasi",
        "ekspedisi",
        "driver",
        "supir",
        "sopir",
    ],
    "Teknis, Kebersihan & Lapangan": [
        "teknis",
        "teknisi",
        "kebersihan",
        "cleaning",
        "housekeeping",
        "lapangan",
        "bangunan",
        "konstruksi",
        "bengkel",
        "otomotif",
        "keamanan",
        "security",
        "perawatan",
        "maintenance",
        "jasa",
        "rumah tangga",
    ],
    "Pendidikan & Jasa Personal": [
        "pendidikan",
        "education",
        "pengajar",
        "guru",
        "tutor",
        "les",
        "bimbel",
        "perawatan",
        "caregiver",
        "babysitter",
        "pengasuh",
        "kesehatan",
        "jasa personal",
        "rumah tangga",
    ],
};

const SKILL_SIGNALS_BY_SLUG: Record<string, SkillSignals> = {
    // 1. Kuliner, Kafe & F&B
    memasak: {
        keywords: [
            "memasak",
            "masak",
            "koki",
            "cook",
            "chef",
            "juru masak",
            "kitchen",
            "dapur",
            "kuliner",
            "goreng",
            "tumis",
            "warung",
            "katering",
            "catering",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    "barista-racik-minuman": {
        keywords: [
            "barista",
            "racik minuman",
            "peracik minuman",
            "kopi",
            "coffee",
            "espresso",
            "latte",
            "kedai kopi",
            "coffee shop",
            "kafe",
            "cafe",
            "boba",
            "teh",
            "minuman",
            "beverage",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    "baking-pastry": {
        keywords: [
            "baking",
            "baker",
            "pastry",
            "bakery",
            "roti",
            "kue",
            "cake",
            "oven",
            "adonan",
            "patisserie",
            "donut",
            "donat",
            "dessert",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    "persiapan-bahan-dapur": {
        keywords: [
            "kitchen prep",
            "prep",
            "persiapan bahan",
            "cook helper",
            "kitchen helper",
            "asisten dapur",
            "bantu dapur",
            "crew dapur",
            "kru dapur",
            "potong bahan",
            "commis",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    pramusaji: {
        keywords: [
            "pramusaji",
            "waiter",
            "waitress",
            "server",
            "pelayan restoran",
            "pelayan kafe",
            "pelayan kedai",
            "pelayan",
            "menyajikan",
            "antar pesanan",
            "dining",
            "floor crew",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    "cuci-piring-kebersihan-dapur": {
        keywords: [
            "cuci piring",
            "dishwasher",
            "steward",
            "kebersihan dapur",
            "bersih dapur",
            "kitchen cleaner",
            "cuci peralatan",
            "dapur",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    "pengemasan-makanan-minuman": {
        keywords: [
            "pengemasan makanan",
            "kemas makanan",
            "packing makanan",
            "packaging",
            "kemasan",
            "bungkus makanan",
            "cup sealer",
            "takeaway",
            "katering",
            "catering",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    "keamanan-higiene-pangan": {
        keywords: [
            "higiene",
            "hygiene",
            "sanitasi",
            "keamanan pangan",
            "food safety",
            "kebersihan makanan",
            "halal",
            "qc makanan",
            "produksi makanan",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },
    "manajemen-bahan-stok-dapur": {
        keywords: [
            "stok dapur",
            "bahan baku",
            "belanja bahan",
            "inventaris dapur",
            "inventory dapur",
            "purchasing dapur",
            "stock opname dapur",
            "gudang dapur",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Kuliner, Kafe & F&B"],
    },

    // 2. Ritel, Penjualan & Pelayanan
    "pelayanan-pelanggan": {
        keywords: [
            "pelayanan pelanggan",
            "customer service",
            "cs",
            "pelayanan",
            "melayani pelanggan",
            "frontliner",
            "resepsionis",
            "receptionist",
            "hospitality",
            "ramah",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },
    "kasir-mesin-pos": {
        keywords: [
            "kasir",
            "cashier",
            "pos",
            "mesin pos",
            "point of sale",
            "transaksi",
            "pembayaran",
            "qris",
            "edc",
            "moka",
            "majoo",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },
    "penjualan-promosi-spg-spb": {
        keywords: [
            "spg",
            "spb",
            "sales",
            "promosi",
            "promoter",
            "penjualan",
            "selling",
            "jaga booth",
            "jaga stand",
            "stand",
            "booth",
            "bazar",
            "bazaar",
            "pameran",
            "canvassing",
            "flyer",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },
    "jaga-toko-display": {
        keywords: [
            "jaga toko",
            "penjaga toko",
            "shopkeeper",
            "store crew",
            "kru toko",
            "pramuniaga",
            "display",
            "penataan barang",
            "merchandiser",
            "minimarket",
            "toko",
            "gerai",
            "outlet",
            "butik",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },
    "live-streaming-jualan": {
        keywords: [
            "live streaming",
            "host live",
            "live host",
            "tiktok live",
            "shopee live",
            "live jualan",
            "streamer",
            "host",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },
    "penanganan-komplain-pelanggan": {
        keywords: [
            "komplain",
            "keluhan pelanggan",
            "customer care",
            "customer support",
            "customer service",
            "after sales",
            "pelayanan",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },
    "packing-pengiriman-online": {
        keywords: [
            "packing",
            "pack",
            "pengemasan",
            "paket",
            "resi",
            "olshop",
            "online shop",
            "pesanan online",
            "orderan",
            "kirim paket",
            "expedisi",
            "ekspedisi",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },
    "negosiasi-komunikasi-persuasif": {
        keywords: [
            "negosiasi",
            "komunikasi",
            "persuasif",
            "sales",
            "marketing",
            "penawaran",
            "closing",
            "telemarketing",
            "business development",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Ritel, Penjualan & Pelayanan"],
    },

    // 3. Administrasi & Operasional UMKM
    "pembukuan-bookkeeping": {
        keywords: [
            "pembukuan",
            "bookkeeping",
            "akuntansi",
            "accounting",
            "keuangan",
            "finance",
            "jurnal",
            "nota",
            "invoice",
            "faktur",
            "neraca",
            "laporan keuangan",
            "rekap keuangan",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Administrasi & Operasional UMKM"],
    },
    "microsoft-excel-spreadsheet": {
        keywords: [
            "excel",
            "microsoft excel",
            "ms excel",
            "spreadsheet",
            "google sheets",
            "google sheet",
            "rumus",
            "vlookup",
            "pivot",
            "rekap",
            "microsoft office",
            "ms office",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Administrasi & Operasional UMKM"],
    },
    "input-olah-data": {
        keywords: [
            "data entry",
            "input data",
            "olah data",
            "entri data",
            "operator data",
            "mengetik",
            "ketik",
            "rekap data",
            "database",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Administrasi & Operasional UMKM"],
    },
    "administrasi-umum-pengarsipan": {
        keywords: [
            "administrasi",
            "admin",
            "pengarsipan",
            "arsip",
            "dokumen",
            "surat menyurat",
            "staff admin",
            "staf admin",
            "office",
            "sekretaris",
            "back office",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Administrasi & Operasional UMKM"],
    },
    "admin-marketplace": {
        keywords: [
            "admin marketplace",
            "marketplace",
            "shopee",
            "tokopedia",
            "lazada",
            "tiktok shop",
            "blibli",
            "admin olshop",
            "admin toko online",
            "e commerce",
            "ecommerce",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Administrasi & Operasional UMKM"],
    },
    "admin-chat-whatsapp": {
        keywords: [
            "whatsapp",
            "wa",
            "admin chat",
            "balas chat",
            "chat pelanggan",
            "pemesanan",
            "cs online",
            "admin online",
            "fast response",
            "order",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Administrasi & Operasional UMKM"],
    },
    "manajemen-kas-laporan-harian": {
        keywords: [
            "kas",
            "petty cash",
            "laporan harian",
            "rekap harian",
            "tutup kasir",
            "setoran",
            "omzet",
            "omset",
            "keuangan harian",
            "pembukuan",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Administrasi & Operasional UMKM"],
    },

    // 4. Event, Kreatif & Digital
    "kru-event-logistik-acara": {
        keywords: [
            "kru event",
            "crew event",
            "event crew",
            "event",
            "acara",
            "eo",
            "event organizer",
            "konser",
            "festival",
            "pameran",
            "expo",
            "wedding",
            "pernikahan",
            "stage crew",
            "runner",
            "loading",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    "usher-registrasi-tamu": {
        keywords: [
            "usher",
            "registrasi",
            "buku tamu",
            "penerima tamu",
            "jaga meja registrasi",
            "lo",
            "liaison officer",
            "resepsi",
            "seminar",
            "acara",
            "event",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    fotografi: {
        keywords: [
            "fotografi",
            "fotografer",
            "photographer",
            "foto",
            "foto produk",
            "dokumentasi",
            "kamera",
            "dslr",
            "mirrorless",
            "lightroom",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    videografi: {
        keywords: [
            "videografi",
            "videografer",
            "videographer",
            "video",
            "shooting",
            "syuting",
            "kameramen",
            "cameraman",
            "dokumentasi video",
            "reels",
            "tiktok",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    "editing-video": {
        keywords: [
            "editing video",
            "edit video",
            "video editor",
            "editor video",
            "capcut",
            "premiere",
            "after effects",
            "davinci",
            "reels",
            "shorts",
            "tiktok",
            "konten video",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    "desain-grafis": {
        keywords: [
            "desain grafis",
            "graphic design",
            "designer",
            "desainer",
            "desain",
            "canva",
            "photoshop",
            "illustrator",
            "coreldraw",
            "figma",
            "poster",
            "banner",
            "feed",
            "konten visual",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    "admin-media-sosial": {
        keywords: [
            "media sosial",
            "sosial media",
            "social media",
            "sosmed",
            "admin sosmed",
            "admin ig",
            "instagram",
            "tiktok",
            "facebook",
            "content creator",
            "konten kreator",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    "penulisan-konten-copywriting": {
        keywords: [
            "copywriting",
            "copywriter",
            "content writer",
            "penulis",
            "tulis artikel",
            "menulis",
            "artikel",
            "caption",
            "script",
            "naskah",
            "blog",
            "seo writer",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },
    "operator-sound-pencahayaan": {
        keywords: [
            "sound system",
            "soundman",
            "audio",
            "mixer",
            "lighting",
            "pencahayaan",
            "operator sound",
            "operator audio",
            "teknisi panggung",
            "panggung",
            "event",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Event, Kreatif & Digital"],
    },

    // 5. Logistik, Gudang & Pengantaran
    "kurir-pengantaran-barang": {
        keywords: [
            "kurir",
            "courier",
            "pengantaran",
            "antar barang",
            "delivery",
            "pengiriman",
            "paket",
            "ekspedisi",
            "rider",
            "messenger",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Logistik, Gudang & Pengantaran"],
    },
    "mengemudi-motor-sim-c": {
        keywords: [
            "sim c",
            "motor",
            "sepeda motor",
            "kurir motor",
            "rider",
            "driver motor",
            "pengendara motor",
            "antar jemput",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Logistik, Gudang & Pengantaran"],
    },
    "mengemudi-mobil-sim-a": {
        keywords: [
            "sim a",
            "sim b",
            "supir",
            "sopir",
            "driver",
            "pengemudi",
            "mobil",
            "box",
            "pickup",
            "pick up",
            "blind van",
            "antar barang",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Logistik, Gudang & Pengantaran"],
    },
    "bongkar-muat-angkut-barang": {
        keywords: [
            "bongkar muat",
            "angkut barang",
            "helper gudang",
            "kuli",
            "porter",
            "loading",
            "unloading",
            "pindahan",
            "angkat barang",
            "helper",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Logistik, Gudang & Pengantaran"],
    },
    "manajemen-gudang-stock-opname": {
        keywords: [
            "gudang",
            "warehouse",
            "stock opname",
            "stok opname",
            "inventory",
            "inventaris",
            "stok barang",
            "admin gudang",
            "staff gudang",
            "logistik",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Logistik, Gudang & Pengantaran"],
    },
    "sortir-cek-kualitas-qc": {
        keywords: [
            "sortir",
            "sorter",
            "qc",
            "quality control",
            "cek kualitas",
            "inspeksi",
            "sorting",
            "gudang",
            "produksi",
        ],
        categoryKeywords:
            CATEGORY_AFFINITY_MAP["Logistik, Gudang & Pengantaran"],
    },

    // 6. Teknis, Kebersihan & Lapangan
    "kebersihan-housekeeping": {
        keywords: [
            "kebersihan",
            "housekeeping",
            "cleaning service",
            "cleaner",
            "office boy",
            "ob",
            "office girl",
            "og",
            "room attendant",
            "bersih bersih",
            "petugas kebersihan",
            "art",
            "asisten rumah tangga",
            "kost",
            "kos",
            "hotel",
            "villa",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },
    "laundry-setrika": {
        keywords: [
            "laundry",
            "londri",
            "setrika",
            "gosok",
            "cuci baju",
            "cuci pakaian",
            "dry clean",
            "lipat pakaian",
            "setrika uap",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },
    "perbaikan-listrik-dasar": {
        keywords: [
            "listrik",
            "kelistrikan",
            "teknisi listrik",
            "elektrik",
            "instalasi listrik",
            "lampu",
            "kabel",
            "maintenance",
            "teknisi gedung",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },
    "perbaikan-ac-elektronik-ringan": {
        keywords: [
            "ac",
            "cuci ac",
            "servis ac",
            "service ac",
            "teknisi ac",
            "elektronik",
            "kulkas",
            "mesin cuci",
            "reparasi",
            "teknisi",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },
    "tukang-bangunan-pertukangan": {
        keywords: [
            "tukang",
            "bangunan",
            "pertukangan",
            "renovasi",
            "kuli bangunan",
            "kenek",
            "cat",
            "mengecat",
            "kayu",
            "las",
            "proyek",
            "konstruksi",
            "plumbing",
            "pipa",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },
    "mekanik-motor-bengkel": {
        keywords: [
            "mekanik",
            "bengkel",
            "servis motor",
            "service motor",
            "montir",
            "otomotif",
            "ganti oli",
            "cuci motor",
            "cuci mobil",
            "steam",
            "sparepart",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },
    "penjagaan-keamanan": {
        keywords: [
            "satpam",
            "security",
            "sekuriti",
            "keamanan",
            "jaga malam",
            "penjaga",
            "parkir",
            "tukang parkir",
            "juru parkir",
            "patroli",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },
    "perawatan-taman-kebun": {
        keywords: [
            "taman",
            "kebun",
            "tukang kebun",
            "gardener",
            "tanaman",
            "potong rumput",
            "rumput",
            "landscape",
            "pertamanan",
            "nursery",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Teknis, Kebersihan & Lapangan"],
    },

    // 7. Pendidikan & Jasa Personal
    "mengajar-les-privat": {
        keywords: [
            "mengajar",
            "guru",
            "tutor",
            "les",
            "les privat",
            "privat",
            "bimbel",
            "pengajar",
            "mentor",
            "tentor",
            "kursus",
            "pelatih",
            "coach",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Pendidikan & Jasa Personal"],
    },
    "pengasuhan-anak-babysitting": {
        keywords: [
            "babysitter",
            "babysitting",
            "baby sitter",
            "pengasuh anak",
            "pengasuh",
            "jaga anak",
            "momong",
            "daycare",
            "nanny",
            "paud",
            "balita",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Pendidikan & Jasa Personal"],
    },
    "perawatan-lansia-caregiver": {
        keywords: [
            "lansia",
            "caregiver",
            "perawat lansia",
            "jaga lansia",
            "homecare",
            "home care",
            "pendamping lansia",
            "perawat",
            "orang tua",
        ],
        categoryKeywords: CATEGORY_AFFINITY_MAP["Pendidikan & Jasa Personal"],
    },
};

function normalizeTokens(value: string | null | undefined): string {
    if (!value) return "";
    return value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

function toPaddedTokens(value: string | null | undefined): string {
    const normalized = normalizeTokens(value);
    return normalized ? ` ${normalized} ` : "";
}

function containsAnyKeyword(paddedText: string, keywords: string[]): boolean {
    if (!paddedText) return false;
    for (const raw of keywords) {
        const kw = normalizeTokens(raw);
        if (!kw) continue;
        if (paddedText.includes(` ${kw} `)) {
            return true;
        }
    }
    return false;
}

function getFallbackSignals(skill: SkillItem): SkillSignals {
    const stopWords = new Set([
        "dan",
        "atau",
        "yang",
        "di",
        "ke",
        "dari",
        "untuk",
        "dengan",
    ]);
    const nameTokens = normalizeTokens(skill.name)
        .split(" ")
        .filter((t) => t.length >= 3 && !stopWords.has(t));
    const categoryKeywords =
        CATEGORY_AFFINITY_MAP[skill.category] ??
        normalizeTokens(skill.category)
            .split(" ")
            .filter((t) => t.length >= 3 && !stopWords.has(t));

    return {
        keywords: [skill.name, ...nameTokens],
        categoryKeywords,
    };
}

function clamp01(value: number): number {
    return Math.max(0, Math.min(1, value));
}

export function calculateSkillMatch(
    userSkills: SkillItem[],
    job: SkillMatchCandidate
): SkillMatchResult | null {
    if (!userSkills || userSkills.length === 0) {
        return null;
    }

    const paddedTitle = toPaddedTokens(job.title);
    const paddedDescription = toPaddedTokens(job.description);
    const paddedCategory = toPaddedTokens(
        `${job.category?.name ?? ""} ${job.category?.slug ?? ""}`
    );

    const perSkillScores: number[] = [];
    const directMatches: string[] = [];
    const categoryAffinityMatches: string[] = [];

    for (const skill of userSkills) {
        const signals =
            SKILL_SIGNALS_BY_SLUG[skill.slug] ?? getFallbackSignals(skill);

        if (containsAnyKeyword(paddedTitle, signals.keywords)) {
            perSkillScores.push(1.0);
            directMatches.push(skill.name);
            continue;
        }

        if (containsAnyKeyword(paddedDescription, signals.keywords)) {
            perSkillScores.push(0.8);
            directMatches.push(skill.name);
            continue;
        }

        if (
            containsAnyKeyword(paddedCategory, signals.categoryKeywords) ||
            containsAnyKeyword(paddedTitle, signals.categoryKeywords)
        ) {
            perSkillScores.push(0.35);
            categoryAffinityMatches.push(skill.name);
            continue;
        }

        perSkillScores.push(0);
    }

    perSkillScores.sort((a, b) => b - a);
    const best = perSkillScores[0] ?? 0;

    if (best === 0) {
        return {
            similarity: 0,
            matchedSkills: [],
            directMatches: [],
            categoryAffinityMatches: [],
            reason: null,
        };
    }

    // Best-match dominant + bonus for each additional direct skill match
    const extraDirectCount = Math.max(0, directMatches.length - 1);
    const similarity = clamp01(best + extraDirectCount * 0.1);

    const matchedSkills =
        directMatches.length > 0 ? directMatches : categoryAffinityMatches;

    let reason: string | null = null;
    if (directMatches.length === 1) {
        reason = `Cocok dengan keahlianmu: ${directMatches[0]}`;
    } else if (directMatches.length === 2) {
        reason = `Cocok dengan keahlianmu: ${directMatches[0]}, ${directMatches[1]}`;
    } else if (directMatches.length > 2) {
        reason = `Cocok dengan keahlianmu: ${directMatches[0]}, ${directMatches[1]} (+${directMatches.length - 2} lainnya)`;
    } else if (categoryAffinityMatches.length > 0) {
        reason = "Sesuai bidang keahlianmu";
    }

    return {
        similarity,
        matchedSkills,
        directMatches,
        categoryAffinityMatches,
        reason,
    };
}
