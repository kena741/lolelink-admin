import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import addServiceModalReducer, { addService } from '@/features/service/addServiceSlice';

describe('addService', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('sends serviceImage as FastAPI ServiceImageItem objects', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(Response.json({ id: 'svc-1', serviceName: 'Cleaning' }))
            .mockResolvedValueOnce(Response.json({ ok: true }));

        vi.stubGlobal('fetch', fetchMock);

        const store = configureStore({ reducer: { addServiceModal: addServiceModalReducer } });
        const action = await store.dispatch(
            addService({
                service: {
                    serviceName: 'Cleaning',
                    description: 'Deep clean',
                    address: 'Addis Ababa',
                    categoryId: 'cat-1',
                    categoryModel: { id: 'cat-1', name: 'Domestic Help' },
                    subCategoryId: 'sub-1',
                    subCategoryModel: { id: 'sub-1', name: 'Cleaning Service', categoryId: 'cat-1' },
                    price: 100,
                    provider_id: 'provider-1',
                    serviceImage: ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'],
                    reviewCount: 0,
                    reviewSum: 0,
                    feature: false,
                    active: true,
                    type: 'fixed',
                    serviceLocationMode: 'onsite',
                    location: { latitude: 9.03, longitude: 38.74 },
                },
            })
        );

        expect(action.type).toBe('service/addService/fulfilled');

        const postCall = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(postCall[0]).toBe('/api/v1/admin/services');
        expect(postCall[1].method).toBe('POST');

        const body = JSON.parse(String(postCall[1].body));
        expect(body.serviceImage).toEqual([
            { url: 'https://cdn.example/a.jpg', sort_order: 0, is_primary: true },
            { url: 'https://cdn.example/b.jpg', sort_order: 1, is_primary: false },
        ]);
    });
});
