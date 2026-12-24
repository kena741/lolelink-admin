import { compressImageFile } from '@/lib/compress-image';
import { adminFetch } from '@/lib/admin-api';

const UPLOAD_BUCKET = 'zemen_services';

export interface UploadedStorageFile {
    url: string;
    filename: string;
    path?: string | null;
    bucket?: string | null;
}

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

export async function uploadFilesToAdminStorage(
    files: File[],
    folderPath: string
): Promise<UploadedStorageFile[]> {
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
    const payload = (await res.json()) as {
        files?: UploadedStorageFile[];
        urls?: string[];
    };
    const uploaded =
        payload.files ??
        (payload.urls ?? []).map((url) => ({ url, filename: '' }));
    if (uploaded.length === 0) throw new Error('Upload returned no files');
    return uploaded;
}

export async function uploadFilesToSupabase(files: File[], folderPath: string): Promise<string[]> {
    return (await uploadFilesToAdminStorage(files, folderPath)).map((file) => file.url);
}
