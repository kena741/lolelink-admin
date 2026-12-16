const BUCKET = 'betegnabucket';

export function isPlaceholderMediaUrl(url: string | null | undefined): boolean {
    if (!url?.trim()) return true;
    const lower = url.toLowerCase();
    return (
        lower.includes('firebasestorage.googleapis.com') ||
        lower.includes('placeholder') ||
        lower.includes('user-placeholder')
    );
}

export function getDisplayImageUrl(url: string | null | undefined): string | null {
    if (!url?.trim()) return null;
    if (isPlaceholderMediaUrl(url)) return null;
    return url.trim();
}

interface ProfileImageSource {
    profileImage?: string | null;
    profile_image?: string | null;
    avatar_url?: string | null;
}

export function resolveProfileImageUrl(
    source: ProfileImageSource | null | undefined
): string | null {
    if (!source) return null;
    return (
        getDisplayImageUrl(source.profileImage) ??
        getDisplayImageUrl(source.profile_image) ??
        getDisplayImageUrl(source.avatar_url)
    );
}

export function extractSupabaseStoragePath(url: string): string | null {
    const marker = `/storage/v1/object/public/${BUCKET}/`;
    const idx = url.indexOf(marker);
    if (idx === -1) return null;
    return url.slice(idx + marker.length).replace(/%20/g, ' ');
}

export function getRemovedStorageUrls(previous: string[], next: string[]): string[] {
    const nextSet = new Set(next);
    // ponytail: delete any dropped http(s) media URL via admin storage API
    return previous.filter((url) => Boolean(url) && !nextSet.has(url) && /^https?:\/\//i.test(url));
}

/**
 * The admin API returns `serviceImage` either as plain URL strings or as
 * `{ url, sort_order, is_primary }` objects depending on the backend version.
 * Normalize both shapes (plus common aliases) into a clean string[].
 */
export function normalizeServiceImageUrls(value: unknown): string[] {
    const items = Array.isArray(value) ? value : value == null ? [] : [value];
    const urls: string[] = [];

    for (const item of items) {
        if (typeof item === 'string') {
            const trimmed = item.trim();
            if (trimmed) urls.push(trimmed);
            continue;
        }
        if (typeof item === 'object' && item !== null) {
            const record = item as Record<string, unknown>;
            for (const key of ['url', 'uri', 'image_url', 'imageUrl', 'src', 'path']) {
                const candidate = record[key];
                if (typeof candidate === 'string' && candidate.trim()) {
                    urls.push(candidate.trim());
                    break;
                }
            }
        }
    }

    return Array.from(new Set(urls));
}

export function getServiceImageUrls(service: Record<string, unknown>): string[] {
    return normalizeServiceImageUrls(
        service.serviceImage ?? service.serviceImages ?? service.images ?? service.image
    );
}

export interface ServiceImageItem {
    url: string;
    sort_order: number;
    is_primary: boolean;
}

/**
 * Admin service create/update expects `serviceImage` as
 * `{ url, sort_order, is_primary }[]` (FastAPI `ServiceImageItem`), while the
 * UI keeps a plain string[]. The first image is used as the cover.
 */
export function toServiceImageItems(urls: string[]): ServiceImageItem[] {
    return normalizeServiceImageUrls(urls).map((url, index) => ({
        url,
        sort_order: index,
        is_primary: index === 0,
    }));
}
