import crypto from "crypto";
import type { PaymentStatus } from "@/app/lib/payments/types";

const SANDBOX_SNAP_BASE_URL = "https://app.sandbox.midtrans.com";
const SANDBOX_API_BASE_URL = "https://api.sandbox.midtrans.com";
const PRODUCTION_SNAP_BASE_URL = "https://app.midtrans.com";
const PRODUCTION_API_BASE_URL = "https://api.midtrans.com";
const MIDTRANS_TIMEOUT_MS = 15_000;

export class MidtransConfigError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "MidtransConfigError";
    }
}

export class MidtransApiError extends Error {
    status: number;
    midtransMessages: string[];

    constructor(message: string, status: number, midtransMessages: string[] = []) {
        super(message);
        this.name = "MidtransApiError";
        this.status = status;
        this.midtransMessages = midtransMessages;
    }
}

export type MidtransConfig = {
    isProduction: boolean;
    serverKey: string;
    signatureSecretKey: string;
    clientKey: string;
    snapBaseUrl: string;
    apiBaseUrl: string;
    snapScriptUrl: string;
};

export function getSnapScriptUrl(isProduction?: boolean): string {
    const prod =
        typeof isProduction === "boolean"
            ? isProduction
            : process.env.MIDTRANS_IS_PRODUCTION === "true";
    const base = prod ? PRODUCTION_SNAP_BASE_URL : SANDBOX_SNAP_BASE_URL;
    return `${base}/snap/snap.js`;
}

export function getMidtransConfig(): MidtransConfig {
    const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";
    const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() || "";
    const signatureSecretKey =
        process.env.MIDTRANS_SIGNATURE_SECRET_KEY?.trim() || "";
    const clientKey = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY?.trim() || "";
    const snapBaseUrl = isProduction
        ? PRODUCTION_SNAP_BASE_URL
        : SANDBOX_SNAP_BASE_URL;
    const apiBaseUrl = isProduction
        ? PRODUCTION_API_BASE_URL
        : SANDBOX_API_BASE_URL;

    return {
        isProduction,
        serverKey,
        signatureSecretKey,
        clientKey,
        snapBaseUrl,
        apiBaseUrl,
        snapScriptUrl: getSnapScriptUrl(isProduction),
    };
}

function buildBasicAuthHeader(serverKey: string): string {
    const encoded = Buffer.from(`${serverKey}:`).toString("base64");
    return `Basic ${encoded}`;
}

export type CreateSnapTransactionParams = {
    orderId: string;
    amount: number;
    itemId: string;
    itemName: string;
    customerName?: string | null;
    customerEmail?: string | null;
};

export type SnapTransactionResult = {
    token: string;
    redirectUrl: string;
};

export async function createSnapTransaction(
    params: CreateSnapTransactionParams
): Promise<SnapTransactionResult> {
    const config = getMidtransConfig();
    if (!config.serverKey) {
        throw new MidtransConfigError(
            "Konfigurasi MIDTRANS_SERVER_KEY belum diatur di server."
        );
    }

    const safeItemName =
        params.itemName.trim().slice(0, 50) || "Pembayaran Pekerjaan";
    const safeCustomerName =
        params.customerName?.trim().slice(0, 50) || "Pemberi Kerja";

    const payload = {
        transaction_details: {
            order_id: params.orderId,
            gross_amount: params.amount,
        },
        item_details: [
            {
                id: params.itemId.slice(0, 50),
                price: params.amount,
                quantity: 1,
                name: safeItemName,
            },
        ],
        customer_details: {
            first_name: safeCustomerName,
            ...(params.customerEmail?.trim()
                ? { email: params.customerEmail.trim() }
                : {}),
        },
    };

    const response = await fetch(`${config.snapBaseUrl}/snap/v1/transactions`, {
        method: "POST",
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: buildBasicAuthHeader(config.serverKey),
        },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.timeout(MIDTRANS_TIMEOUT_MS),
    });

    const data = (await response.json().catch(() => null)) as {
        token?: string;
        redirect_url?: string;
        error_messages?: string[];
    } | null;

    if (!response.ok || !data?.token || !data?.redirect_url) {
        const messages = Array.isArray(data?.error_messages)
            ? data.error_messages
            : [];
        throw new MidtransApiError(
            messages[0] || "Gagal membuat transaksi Midtrans Snap.",
            response.status || 502,
            messages
        );
    }

    return {
        token: data.token,
        redirectUrl: data.redirect_url,
    };
}

export type MidtransTransactionStatusResponse = {
    status_code: string;
    status_message?: string;
    transaction_id?: string;
    order_id?: string;
    gross_amount?: string;
    payment_type?: string;
    transaction_status?: string;
    fraud_status?: string;
    settlement_time?: string;
};

export async function getMidtransTransactionStatus(
    orderId: string
): Promise<MidtransTransactionStatusResponse | null> {
    const config = getMidtransConfig();
    if (!config.serverKey) {
        throw new MidtransConfigError(
            "Konfigurasi MIDTRANS_SERVER_KEY belum diatur di server."
        );
    }

    const response = await fetch(
        `${config.apiBaseUrl}/v2/${encodeURIComponent(orderId)}/status`,
        {
            method: "GET",
            headers: {
                Accept: "application/json",
                Authorization: buildBasicAuthHeader(config.serverKey),
            },
            cache: "no-store",
            signal: AbortSignal.timeout(MIDTRANS_TIMEOUT_MS),
        }
    );

    const data = (await response.json().catch(() => null)) as
        | MidtransTransactionStatusResponse
        | null;

    // Midtrans mengembalikan status_code "404" jika user belum memilih metode pembayaran di popup Snap.
    if (response.status === 404 || data?.status_code === "404") {
        return null;
    }

    if (!response.ok || !data) {
        throw new MidtransApiError(
            data?.status_message || "Gagal memeriksa status transaksi ke Midtrans.",
            response.status || 502
        );
    }

    return data;
}

export function verifyMidtransSignature(params: {
    orderId: string;
    statusCode: string;
    grossAmount: string;
    signatureKey: string;
}): boolean {
    const config = getMidtransConfig();
    const signingKey = config.signatureSecretKey || config.serverKey;
    if (
        !signingKey ||
        !params.orderId ||
        !params.statusCode ||
        !params.grossAmount ||
        !params.signatureKey
    ) {
        return false;
    }

    const expected = crypto
        .createHash("sha512")
        .update(
            `${params.orderId}${params.statusCode}${params.grossAmount}${signingKey}`
        )
        .digest("hex");

    const received = params.signatureKey.trim().toLowerCase();
    const expectedBuf = Buffer.from(expected, "utf8");
    const receivedBuf = Buffer.from(received, "utf8");

    if (expectedBuf.length !== receivedBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function mapMidtransStatus(
    transactionStatus?: string | null,
    fraudStatus?: string | null
): PaymentStatus {
    const tx = (transactionStatus ?? "").toLowerCase();
    const fraud = (fraudStatus ?? "").toLowerCase();

    if (tx === "settlement") {
        return "paid";
    }

    if (tx === "capture") {
        if (fraud === "deny") return "failed";
        if (fraud === "challenge") return "pending";
        return "paid";
    }

    if (tx === "pending") return "pending";
    if (tx === "expire") return "expired";
    if (tx === "cancel") return "cancelled";
    if (tx === "deny" || tx === "failure") return "failed";
    if (tx === "refund" || tx === "partial_refund" || tx === "chargeback") {
        return "refunded";
    }

    return "pending";
}

export function resolveNextPaymentStatus(
    currentStatus: PaymentStatus,
    incomingStatus: PaymentStatus
): PaymentStatus {
    if (currentStatus === "paid") {
        return incomingStatus === "refunded" ? "refunded" : "paid";
    }
    if (currentStatus === "refunded") {
        return "refunded";
    }
    return incomingStatus;
}

export function generatePaymentOrderId(): string {
    const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    return `CP-${Date.now()}-${suffix}`;
}
