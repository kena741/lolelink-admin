import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import editServiceReducer, { updateService } from '@/features/service/editServiceSlice';

describe('updateService', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('sends serviceImage as FastAPI ServiceImageItem objects', async () => {
        const row = {
            id: 'svc-1',
            providerId: 'provider-1',
            serviceName: 'Cleaning',
            description: 'Deep clean',
            address: 'Addis Ababa',
            categoryId: 'cat-1',
            subCategoryId: 'sub-1',
            type: 'fixed',
            serviceLocationMode: 'onsite',
            price: 100,
            pricing_type: 'ONE_TIME',
            serviceImage: [{ url: 'https://cdn.example/a.jpg', sort_order: 0, is_primary: true }],
            approved: true,
            feature: false,
            status: true,
            createdAt: '2026-01-01T00:00:00Z',
        };

        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(Response.json({ data: [row] }))
            .mockResolvedValueOnce(
                Response.json({
                    ...row,
                    serviceImage: [
                        { url: 'https://cdn.example/a.jpg', sort_order: 0, is_primary: true },
                        { url: 'https://cdn.example/b.jpg', sort_order: 1, is_primary: false },
                    ],
                })
            )
            .mockResolvedValueOnce(Response.json({ ok: true }));

        vi.stubGlobal('fetch', fetchMock);

        const store = configureStore({ reducer: { editService: editServiceReducer } });
        const action = await store.dispatch(
            updateService({
                id: 'svc-1',
                serviceImage: ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'],
            })
        );

        expect(action.type).toBe('editService/updateService/fulfilled');

        const patchCall = fetchMock.mock.calls[1] as [string, RequestInit];
        expect(patchCall[0]).toBe('/api/v1/admin/services/svc-1');
        expect(patchCall[1].method).toBe('PATCH');

        const body = JSON.parse(String(patchCall[1].body));
        expect(body.serviceImage).toEqual([
            { url: 'https://cdn.example/a.jpg', sort_order: 0, is_primary: true },
            { url: 'https://cdn.example/b.jpg', sort_order: 1, is_primary: false },
        ]);
    });

    it('omits location when the list API does not return coordinates', async () => {
        const row = {
            id: 'svc-2',
            providerId: 'provider-1',
            serviceName: 'Cleaning',
            description: 'Deep clean',
            address: 'Botswana',
            categoryId: 'cat-1',
            subCategoryId: 'sub-1',
            type: 'fixed',
            serviceLocationMode: 'onsite',
            price: 100,
            pricing_type: 'ONE_TIME',
            serviceImage: [],
            approved: true,
            feature: false,
            status: true,
            createdAt: '2026-01-01T00:00:00Z',
        };

        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(Response.json({ data: [row] }))
            .mockResolvedValueOnce(Response.json({ ...row, serviceName: 'Cleaning 2' }))
            .mockResolvedValueOnce(Response.json({ ok: true }));

        vi.stubGlobal('fetch', fetchMock);

        const store = configureStore({ reducer: { editService: editServiceReducer } });
        const action = await store.dispatch(
            updateService({ id: 'svc-2', serviceName: 'Cleaning 2', location: undefined })
        );

        expect(action.type).toBe('editService/updateService/fulfilled');

        const patchCall = fetchMock.mock.calls[1] as [string, RequestInit];
        const body = JSON.parse(String(patchCall[1].body));
        expect(body.serviceName).toBe('Cleaning 2');
        expect(body).not.toHaveProperty('location');
    });
});
