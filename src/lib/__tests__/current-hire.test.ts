import { describe, expect, it } from 'vitest';
import { buildHireLinks, isCurrentHireStatus, pickLatestHireRow } from '../current-hire';

describe('current-hire', () => {
    it('treats open jobs as current hire and completed as not', () => {
        expect(isCurrentHireStatus('pending')).toBe(true);
        expect(isCurrentHireStatus('in_progress')).toBe(true);
        expect(isCurrentHireStatus('completed')).toBe(false);
        expect(isCurrentHireStatus('rejected')).toBe(false);
    });

    it('picks the newest createdAt row', () => {
        const latest = pickLatestHireRow([
            { id: 'a', createdAt: '2026-01-01T00:00:00Z' },
            { id: 'b', createdAt: '2026-02-01T00:00:00Z' },
            { id: 'c', createdAt: '2026-01-15T00:00:00Z' },
        ]);
        expect(latest?.id).toBe('b');
    });

    it('maps one current provider per customer and one current customer per provider', () => {
        const links = buildHireLinks({
            rows: [
                {
                    id: 'old',
                    status: 'pending',
                    customer_id: 'c1',
                    provider_id: 'p1',
                    createdAt: '2026-01-01T00:00:00Z',
                    customerName: 'Cust One',
                    providerName: 'Prov One',
                },
                {
                    id: 'new',
                    status: 'accepted',
                    customer_id: 'c1',
                    provider_id: 'p2',
                    createdAt: '2026-02-01T00:00:00Z',
                    customerName: 'Cust One',
                    providerName: 'Prov Two',
                },
                {
                    id: 'done',
                    status: 'completed',
                    customer_id: 'c1',
                    provider_id: 'p3',
                    createdAt: '2026-03-01T00:00:00Z',
                    customerName: 'Cust One',
                    providerName: 'Prov Three',
                },
            ],
        });

        expect(links.byCustomerId.c1.peerName).toBe('Prov Two');
        expect(links.byCustomerId.c1.bookingId).toBe('new');
        expect(links.byProviderId.p2.peerName).toBe('Cust One');
        expect(links.byProviderId.p1.peerName).toBe('Cust One');
        expect(links.byProviderId.p3).toBeUndefined();
    });
});
