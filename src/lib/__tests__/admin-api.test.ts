import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminFetch } from '@/lib/admin-api';

const refreshSession = vi.fn();

vi.mock('@/lib/supabaseClient', () => ({
    getSupabase: () => ({
        auth: { refreshSession },
    }),
}));

describe('adminFetch', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        refreshSession.mockReset();
    });

    it('refreshes the session and retries once after a 401', async () => {
        refreshSession.mockResolvedValue({ error: null });
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(new Response(null, { status: 401 }))
            .mockResolvedValueOnce(new Response(null, { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        const response = await adminFetch('/api/admin/settings');

        expect(response.status).toBe(200);
        expect(refreshSession).toHaveBeenCalledOnce();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('returns the original 401 when session refresh fails', async () => {
        refreshSession.mockResolvedValue({ error: new Error('refresh failed') });
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
        vi.stubGlobal('fetch', fetchMock);

        const response = await adminFetch('/api/admin/settings');

        expect(response.status).toBe(401);
        expect(refreshSession).toHaveBeenCalledOnce();
        expect(fetchMock).toHaveBeenCalledOnce();
    });
});
