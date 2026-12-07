export const AVATAR_BUCKET = "avatars";
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const AVATAR_MAX_RAW_BYTES = 10 * 1024 * 1024; // 10 MB before client resize
export const AVATAR_TARGET_SIZE = 512;

export const AVATAR_ALLOWED_TYPES: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
};

function loadImage(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error("Gagal membaca file gambar."));
        };
        img.src = objectUrl;
    });
}

function canvasToBlob(
    canvas: HTMLCanvasElement,
    type: string,
    quality: number
): Promise<Blob | null> {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), type, quality);
    });
}

/**
 * Center-crops and resizes an image file to a square <= 512x512 WebP (or JPEG fallback)
 * so uploads stay fast and lightweight.
 */
export async function prepareAvatarFile(file: File): Promise<File> {
    if (!AVATAR_ALLOWED_TYPES[file.type]) {
        throw new Error("Format gambar harus JPG, PNG, atau WebP.");
    }
    if (file.size > AVATAR_MAX_RAW_BYTES) {
        throw new Error("Ukuran gambar terlalu besar (maksimal 10 MB).");
    }

    const img = await loadImage(file);
    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const targetSize = Math.min(AVATAR_TARGET_SIZE, minSide);
    const sx = Math.floor((img.naturalWidth - minSide) / 2);
    const sy = Math.floor((img.naturalHeight - minSide) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = targetSize;
    canvas.height = targetSize;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
        return file;
    }

    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

    let blob = await canvasToBlob(canvas, "image/webp", 0.85);
    let outputType = "image/webp";
    let ext = "webp";

    if (!blob || blob.type !== "image/webp") {
        blob = await canvasToBlob(canvas, "image/jpeg", 0.85);
        outputType = "image/jpeg";
        ext = "jpg";
    }

    if (!blob) {
        return file;
    }

    if (blob.size > AVATAR_MAX_BYTES) {
        const smallerBlob = await canvasToBlob(canvas, "image/jpeg", 0.72);
        if (smallerBlob && smallerBlob.size <= AVATAR_MAX_BYTES) {
            return new File([smallerBlob], "avatar.jpg", {
                type: "image/jpeg",
            });
        }
        throw new Error("Ukuran foto setelah kompresi masih melebihi 2 MB.");
    }

    return new File([blob], `avatar.${ext}`, { type: outputType });
}
