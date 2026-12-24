import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadFilesToAdminStorage } from '@/lib/upload';

describe('uploadFilesToAdminStorage', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('returns the GCS path needed to register an internal document', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            Response.json({
                urls: ['https://storage.example/internal-documents/unique.pdf'],
                files: [
                    {
                        url: 'https://storage.example/internal-documents/unique.pdf',
                        filename: 'unique.pdf',
                        path: 'internal-documents/unique.pdf',
                        bucket: 'zemen_services',
                    },
                ],
            })
        );
        vi.stubGlobal('fetch', fetchMock);

        const file = new File(['pdf'], 'provider-agreement.pdf', { type: 'application/pdf' });
        const result = await uploadFilesToAdminStorage([file], 'internal-documents');

        expect(result[0]).toMatchObject({
            url: 'https://storage.example/internal-documents/unique.pdf',
            path: 'internal-documents/unique.pdf',
        });
        const requestBody = fetchMock.mock.calls[0][1]?.body as FormData;
        expect((requestBody.get('files') as File).name).toBe('provider-agreement.pdf');
    });
});
