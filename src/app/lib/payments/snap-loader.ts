export type MidtransSnapResult = {
    order_id?: string;
    transaction_id?: string;
    transaction_status?: string;
    payment_type?: string;
    gross_amount?: string;
    status_code?: string;
    status_message?: string;
};

export type MidtransSnapCallbacks = {
    onSuccess?: (result: MidtransSnapResult) => void;
    onPending?: (result: MidtransSnapResult) => void;
    onError?: (result: MidtransSnapResult) => void;
    onClose?: () => void;
};

export type MidtransSnap = {
    pay: (snapToken: string, callbacks?: MidtransSnapCallbacks) => void;
    hide?: () => void;
};

declare global {
    interface Window {
        snap?: MidtransSnap;
    }
}

const SNAP_SCRIPT_ATTR = "data-midtrans-snap";

let activeLoad: Promise<MidtransSnap> | null = null;
let activeCacheKey: string | null = null;
let loadedCacheKey: string | null = null;

export function loadMidtransSnap(
    scriptUrl: string,
    clientKey: string
): Promise<MidtransSnap> {
    if (typeof window === "undefined" || typeof document === "undefined") {
        return Promise.reject(
            new Error("Midtrans Snap hanya dapat dimuat di browser.")
        );
    }

    const normalizedUrl = scriptUrl.trim();
    const normalizedKey = clientKey.trim();

    if (!normalizedUrl || !normalizedKey) {
        return Promise.reject(
            new Error("Konfigurasi Midtrans Snap belum lengkap.")
        );
    }

    const cacheKey = `${normalizedUrl}::${normalizedKey}`;

    if (window.snap && loadedCacheKey === cacheKey) {
        return Promise.resolve(window.snap);
    }

    if (activeLoad && activeCacheKey === cacheKey) {
        return activeLoad;
    }

    const existingScript = document.head.querySelector<HTMLScriptElement>(
        `script[${SNAP_SCRIPT_ATTR}="true"]`
    );

    if (existingScript) {
        const sameScript =
            existingScript.getAttribute("src") === normalizedUrl &&
            existingScript.getAttribute("data-client-key") === normalizedKey;

        if (sameScript && window.snap) {
            loadedCacheKey = cacheKey;
            return Promise.resolve(window.snap);
        }

        existingScript.remove();
        if (!sameScript) {
            loadedCacheKey = null;
        }
    }

    activeCacheKey = cacheKey;
    activeLoad = new Promise<MidtransSnap>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = normalizedUrl;
        script.async = true;
        script.setAttribute("data-client-key", normalizedKey);
        script.setAttribute(SNAP_SCRIPT_ATTR, "true");

        const cleanupOnFailure = () => {
            script.remove();
            if (activeCacheKey === cacheKey) {
                activeLoad = null;
                activeCacheKey = null;
            }
        };

        script.addEventListener("load", () => {
            if (window.snap) {
                loadedCacheKey = cacheKey;
                activeLoad = null;
                resolve(window.snap);
                return;
            }

            cleanupOnFailure();
            reject(
                new Error(
                    "Layanan pembayaran Midtrans tidak tersedia saat ini."
                )
            );
        });

        script.addEventListener("error", () => {
            cleanupOnFailure();
            reject(
                new Error(
                    "Gagal memuat jendela pembayaran Midtrans. Periksa koneksi internetmu."
                )
            );
        });

        document.head.appendChild(script);
    });

    return activeLoad;
}
