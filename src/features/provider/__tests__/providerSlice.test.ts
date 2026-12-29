import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import providerReducer, { fetchProviderById, fetchProviders } from '@/features/provider/providerSlice';

describe('provider detail loading', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.clear();
    });

    it('keeps provider-list errors from appearing as provider-detail errors', async () => {
        const providerId = 'provider-1';
        vi.stubGlobal(
            'fetch',
            vi.fn((input: RequestInfo | URL) => {
                const url = String(input);
                if (url.includes(`/providers/${providerId}`)) {
                    return Promise.resolve(
                        Response.json({
                            data: {
                                id: providerId,
                                userId: 'user-1',
                                firstName: 'Aster',
                                lastName: 'Bekele',
                                companyLicenseUrl: 'https://storage.example/license.pdf',
                                companyRejectionReason: 'Needs a clearer scan',
                                updatedAt: '2026-12-24T09:00:00Z',
                            },
                        })
                    );
                }
                return Promise.resolve(
                    Response.json({ detail: 'Provider not found' }, { status: 404 })
                );
            })
        );

        const store = configureStore({ reducer: { provider: providerReducer } });
        await Promise.all([
            store.dispatch(fetchProviderById(providerId)),
            store.dispatch(fetchProviders()),
        ]);

        const state = store.getState().provider;
        expect(state.selected).toMatchObject({
            id: providerId,
            user_id: 'user-1',
            userId: 'user-1',
            companyLicenseUrl: 'https://storage.example/license.pdf',
            company_license_url: 'https://storage.example/license.pdf',
            companyRejectionReason: 'Needs a clearer scan',
            company_rejection_reason: 'Needs a clearer scan',
            updateAt: '2026-12-24T09:00:00Z',
            updatedAt: '2026-12-24T09:00:00Z',
        });
        expect(state.error).toBe('Provider not found');
        expect(state.selectedError).toBeNull();
    });

    it('ignores a stale failed provider request after a newer one succeeds', async () => {
        const providerId = 'provider-1';
        let resolveFirst!: (value: Response) => void;
        const firstResponse = new Promise<Response>((resolve) => {
            resolveFirst = resolve;
        });
        const fetchMock = vi
            .fn()
            .mockImplementationOnce(() => firstResponse)
            .mockImplementationOnce(() =>
                Promise.resolve(
                    Response.json({
                        data: { id: providerId, firstName: 'Aster', lastName: 'Bekele' },
                    })
                )
            );
        vi.stubGlobal('fetch', fetchMock);

        const store = configureStore({ reducer: { provider: providerReducer } });
        const firstRequest = store.dispatch(fetchProviderById(providerId));
        const secondRequest = store.dispatch(fetchProviderById(providerId));

        await secondRequest;
        resolveFirst(Response.json({ detail: 'Provider not found' }, { status: 404 }));
        await firstRequest;

        const state = store.getState().provider;
        expect(state.selected).toMatchObject({ id: providerId, firstName: 'Aster' });
        expect(state.selectedError).toBeNull();
        expect(state.selectedLoading).toBe(false);
    });
});
