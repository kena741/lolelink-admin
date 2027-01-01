import { describe, expect, it } from 'vitest';
import { normalizeCustomerServiceHistory } from '@/lib/customer-service-history';

describe('normalizeCustomerServiceHistory', () => {
    it('handles the staging bare array and keeps provider fields when present', () => {
        const result = normalizeCustomerServiceHistory([
            {
                id: 'b1',
                serviceName: 'Deep clean',
                status: 'completed',
                paymentStatus: 'completed',
                paymentCompleted: true,
                amount: 1200,
                createdAt: '2026-12-01T10:00:00Z',
                bookingDate: '2026-12-01T10:00:00Z',
                customerId: 'c1',
                customerName: 'Aster',
                providerId: 'p1',
                providerName: 'Bekele Cleaning',
                hiredBefore: true,
                priorCompletedCount: 1,
            },
            {
                id: 'b2',
                serviceName: 'Fix tap',
                status: 'pending',
                paymentStatus: 'pending',
                paymentCompleted: false,
                amount: 500,
                createdAt: '2026-12-02T10:00:00Z',
                bookingDate: '2026-12-02T10:00:00Z',
            },
        ]);
        expect(result.items).toHaveLength(2);
        expect(result.items[0]).toMatchObject({
            providerId: 'p1',
            providerName: 'Bekele Cleaning',
            amount: '1200',
            hiredBefore: true,
            priorCompletedCount: 1,
        });
        expect(result.items[1]).toMatchObject({ providerId: '', providerName: '' });
        expect(result.stats).toMatchObject({
            bookingCount: 2,
            completedCount: 1,
            activeCount: 1,
            completedRevenue: 1200,
        });
    });
});
