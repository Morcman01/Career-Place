export const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
    return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Early check on Content-Length header before buffering multipart formData in memory.
 */
export function isContentLengthTooLarge(
    request: Request,
    maxBytesWithOverhead: number
): boolean {
    const raw = request.headers.get("content-length");
    if (!raw) return false;
    const length = Number(raw);
    return Number.isFinite(length) && length > maxBytesWithOverhead;
}

/**
 * Verifies PDF magic bytes ("%PDF-").
 */
export function isPdfBytes(bytes: Uint8Array): boolean {
    return (
        bytes.length >= 5 &&
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46 &&
        bytes[4] === 0x2d
    );
}

export type DetectedCvType = {
    mime: string;
    ext: "pdf" | "doc" | "docx";
};

/**
 * Detects allowed CV document types from magic bytes (PDF, legacy OLE .doc, or OOXML .docx).
 */
export function detectCvFileType(
    bytes: Uint8Array,
    claimedMime?: string
): DetectedCvType | null {
    if (isPdfBytes(bytes)) {
        return { mime: "application/pdf", ext: "pdf" };
    }

    // Legacy Word (.doc): OLE Compound Document D0 CF 11 E0 A1 B1 1A E1
    if (
        bytes.length >= 8 &&
        bytes[0] === 0xd0 &&
        bytes[1] === 0xcf &&
        bytes[2] === 0x11 &&
        bytes[3] === 0xe0 &&
        bytes[4] === 0xa1 &&
        bytes[5] === 0xb1 &&
        bytes[6] === 0x1a &&
        bytes[7] === 0xe1 &&
        (!claimedMime || claimedMime === "application/msword")
    ) {
        return { mime: "application/msword", ext: "doc" };
    }

    // Modern Word (.docx): ZIP container PK\x03\x04 (require DOCX mime claim so arbitrary .zip is rejected)
    if (
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        bytes[2] === 0x03 &&
        bytes[3] === 0x04 &&
        claimedMime ===
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
        return {
            mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ext: "docx",
        };
    }

    return null;
}

export type DetectedImageInfo = {
    mime: "image/jpeg" | "image/png" | "image/webp";
    width: number;
    height: number;
};

function readUint16BE(bytes: Uint8Array, offset: number): number {
    return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
    return (
        bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16)
    );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
    return (
        ((bytes[offset] << 24) >>> 0) +
        (bytes[offset + 1] << 16) +
        (bytes[offset + 2] << 8) +
        bytes[offset + 3]
    );
}

function parseJpegDimensions(
    bytes: Uint8Array
): { width: number; height: number } | null {
    let offset = 2;
    while (offset + 4 < bytes.length) {
        if (bytes[offset] !== 0xff) {
            offset += 1;
            continue;
        }
        while (offset < bytes.length && bytes[offset] === 0xff) {
            offset += 1;
        }
        if (offset >= bytes.length) break;
        const marker = bytes[offset];
        offset += 1;

        // Standalone markers (no length payload)
        if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
            continue;
        }
        if (offset + 2 > bytes.length) break;
        const segmentLen = readUint16BE(bytes, offset);
        if (segmentLen < 2 || offset + segmentLen > bytes.length) break;

        // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
        const isSof =
            (marker >= 0xc0 && marker <= 0xc3) ||
            (marker >= 0xc5 && marker <= 0xc7) ||
            (marker >= 0xc9 && marker <= 0xcb) ||
            (marker >= 0xcd && marker <= 0xcf);
        if (isSof && segmentLen >= 7) {
            const height = readUint16BE(bytes, offset + 3);
            const width = readUint16BE(bytes, offset + 5);
            return { width, height };
        }

        offset += segmentLen;
    }
    return null;
}

function parseWebpDimensions(
    bytes: Uint8Array
): { width: number; height: number } | null {
    if (bytes.length < 30) return null;
    const chunk = String.fromCharCode(
        bytes[12],
        bytes[13],
        bytes[14],
        bytes[15]
    );

    if (chunk === "VP8X") {
        const width = readUint24LE(bytes, 24) + 1;
        const height = readUint24LE(bytes, 27) + 1;
        return { width, height };
    }

    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
        const width = readUint16LE(bytes, 26) & 0x3fff;
        const height = readUint16LE(bytes, 28) & 0x3fff;
        return { width, height };
    }

    if (chunk === "VP8L" && bytes[20] === 0x2f) {
        const bits =
            bytes[21] |
            (bytes[22] << 8) |
            (bytes[23] << 16) |
            (bytes[24] << 24);
        const width = (bits & 0x3fff) + 1;
        const height = ((bits >> 14) & 0x3fff) + 1;
        return { width, height };
    }

    return null;
}

/**
 * Verifies image magic bytes AND parses real pixel dimensions from headers
 * to guard against spoofed MIME types and pixel-flood / decompression bombs.
 */
export function detectImageInfo(bytes: Uint8Array): DetectedImageInfo | null {
    if (bytes.length < 24) return null;

    // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR chunk
    if (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a &&
        bytes[12] === 0x49 &&
        bytes[13] === 0x48 &&
        bytes[14] === 0x44 &&
        bytes[15] === 0x52
    ) {
        const width = readUint32BE(bytes, 16);
        const height = readUint32BE(bytes, 20);
        return { mime: "image/png", width, height };
    }

    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        const dims = parseJpegDimensions(bytes);
        if (!dims) return null;
        return { mime: "image/jpeg", ...dims };
    }

    // WebP: RIFF....WEBP
    if (
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
    ) {
        const dims = parseWebpDimensions(bytes);
        if (!dims) return null;
        return { mime: "image/webp", ...dims };
    }

    return null;
}
