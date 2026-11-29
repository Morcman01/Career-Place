const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
    return (deg * Math.PI) / 180;
}

export function calculateDistanceKm(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
): number {
    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) *
            Math.cos(toRadians(lat2)) *
            Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function getBoundingBox(
    lat: number,
    lon: number,
    radiusKm: number
): {
    minLat: number;
    maxLat: number;
    minLon: number | null;
    maxLon: number | null;
} {
    // Use slight conservative margin (~1%) so Haversine rounding never drops border points
    const bufferedKm = radiusKm * 1.01 + 0.1;
    const latDelta = bufferedKm / 110.574;
    const minLat = Math.max(-90, lat - latDelta);
    const maxLat = Math.min(90, lat + latDelta);

    const cosLat = Math.cos(toRadians(lat));
    if (cosLat <= 0.01) {
        return { minLat, maxLat, minLon: null, maxLon: null };
    }

    const lonDelta = bufferedKm / (111.32 * cosLat);
    if (lon - lonDelta < -180 || lon + lonDelta > 180) {
        return { minLat, maxLat, minLon: null, maxLon: null };
    }

    return {
        minLat,
        maxLat,
        minLon: lon - lonDelta,
        maxLon: lon + lonDelta,
    };
}

export function normalizeRegion(value: string | null | undefined): string {
    if (!value) return "";
    return value
        .trim()
        .toLowerCase()
        .replace(/^(kota|kabupaten|kab\.?|provinsi|prov\.?)\s+/i, "")
        .replace(/\s+/g, " ");
}

export function regionsMatch(
    a: string | null | undefined,
    b: string | null | undefined
): boolean {
    const na = normalizeRegion(a);
    const nb = normalizeRegion(b);
    if (!na || !nb) return false;
    return na === nb || na.includes(nb) || nb.includes(na);
}
