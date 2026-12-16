import { describe, expect, it } from 'vitest';
import {
    getServiceImageUrls,
    normalizeServiceImageUrls,
    toServiceImageItems,
} from '@/lib/media-url';
import { mapServiceRowToEditServiceModel } from '@/features/service/editServiceSlice';

describe('normalizeServiceImageUrls', () => {
    it('returns an empty array for missing values', () => {
        expect(normalizeServiceImageUrls(undefined)).toEqual([]);
        expect(normalizeServiceImageUrls(null)).toEqual([]);
        expect(normalizeServiceImageUrls('')).toEqual([]);
    });

    it('accepts plain strings and string arrays', () => {
        expect(normalizeServiceImageUrls('https://cdn.example/a.jpg')).toEqual([
            'https://cdn.example/a.jpg',
        ]);
        expect(
            normalizeServiceImageUrls([' https://cdn.example/a.jpg ', 'https://cdn.example/b.jpg'])
        ).toEqual(['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg']);
    });

    it('accepts FastAPI image objects', () => {
        const value = [
            { url: 'https://cdn.example/a.jpg', sort_order: 0, is_primary: true },
            { url: 'https://cdn.example/b.jpg', sort_order: 1, is_primary: false },
        ];
        expect(normalizeServiceImageUrls(value)).toEqual([
            'https://cdn.example/a.jpg',
            'https://cdn.example/b.jpg',
        ]);
    });

    it('deduplicates urls', () => {
        expect(
            normalizeServiceImageUrls([
                'https://cdn.example/a.jpg',
                { url: 'https://cdn.example/a.jpg' },
            ])
        ).toEqual(['https://cdn.example/a.jpg']);
    });
});

describe('getServiceImageUrls', () => {
    it('reads object-shaped serviceImage rows', () => {
        expect(
            getServiceImageUrls({
                serviceImage: [{ url: 'https://cdn.example/a.jpg', is_primary: true }],
            })
        ).toEqual(['https://cdn.example/a.jpg']);
    });
});

describe('toServiceImageItems', () => {
    it('converts UI urls into FastAPI ServiceImageItem objects', () => {
        expect(toServiceImageItems(['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'])).toEqual([
            { url: 'https://cdn.example/a.jpg', sort_order: 0, is_primary: true },
            { url: 'https://cdn.example/b.jpg', sort_order: 1, is_primary: false },
        ]);
    });

    it('returns an empty array when there are no images', () => {
        expect(toServiceImageItems([])).toEqual([]);
    });
});

describe('mapServiceRowToEditServiceModel', () => {
    const baseRow = {
        id: 'svc-1',
        providerId: 'provider-1',
        serviceName: 'Cleaning',
        address: 'Addis Ababa',
        categoryId: 'cat-1',
        subCategoryId: 'sub-1',
    };

    it('normalizes object-shaped serviceImage into string urls', () => {
        const mapped = mapServiceRowToEditServiceModel({
            ...baseRow,
            serviceImage: [{ url: 'https://cdn.example/a.jpg', is_primary: true }],
        });

        expect(mapped.serviceImage).toEqual(['https://cdn.example/a.jpg']);
        expect(mapped.provider_id).toBe('provider-1');
    });

    it('reads coordinates from position.geopoint when location is absent', () => {
        const mapped = mapServiceRowToEditServiceModel({
            ...baseRow,
            position: { geohash: 'xyz', geopoint: { latitude: 9.03, longitude: 38.74 } },
        });

        expect(mapped.location).toEqual({ latitude: 9.03, longitude: 38.74 });
    });
});
