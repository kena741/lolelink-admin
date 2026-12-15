import { compressImageFile } from '@/lib/compress-image';
import { adminFetch } from '@/lib/admin-api';

const UPLOAD_BUCKET = 'zemen_services';

export async function deleteStorageFilesFromUrls(urls: string[]): Promise<void> {
    for (const url of urls) {
        if (!url?.trim()) continue;
        try {
            const res = await adminFetch(
                `/api/admin/storage/delete?url=${encodeURIComponent(url)}`,
                { method: 'DELETE' }
            );
            if (!res.ok) {
                console.warn('Storage delete failed:', url, res.status);
            }
        } catch (error) {
            console.warn('Storage delete failed:', url, error);
        }
    }
}

export async function uploadFilesToSupabase(files: File[], folderPath: string): Promise<string[]> {
    if (files.length === 0) return [];

    const form = new FormData();
    for (const rawFile of files) {
        const file = rawFile.type.startsWith('image/')
            ? await compressImageFile(rawFile)
            : rawFile;
        form.append('files', file, file.name || 'file');
    }

    const folder = folderPath.replace(/^\/+|\/+$/g, '') || 'media';
    const res = await adminFetch(
        `/api/admin/storage/upload-batch?folder=${encodeURIComponent(folder)}&bucket=${encodeURIComponent(UPLOAD_BUCKET)}`,
        { method: 'POST', body: form }
    );
    if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
        throw new Error(payload?.error || payload?.detail || `Upload failed (${res.status})`);
    }
    const payload = (await res.json()) as { urls?: string[] };
    const urls = payload.urls ?? [];
    if (urls.length === 0) throw new Error('Upload returned no URLs');
    return urls;
}
