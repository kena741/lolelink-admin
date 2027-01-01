import { describe, expect, it } from 'vitest';
import { normalizeCustomerDetail, normalizeCustomerStats } from '@/lib/customer-detail';

describe('normalizeCustomerDetail', () => {
    it('maps staging camelCase fields to the page shape', () => {
        const detail = normalizeCustomerDetail({
            id: 'c1',
            userId: 'u1',
            firstName: 'Aster',
            lastName: 'Bekele',
            phone: '0911223344',
            walletAmount: 250.5,
            active: true,
            signupSource: 'qr',
            adminNote: 'VIP',
            createdAt: '2026-12-01T10:00:00Z',
            updatedAt: '2026-12-02T10:00:00Z',
            archivedAt: null,
        });
        expect(detail).toMatchObject({
            first_name: 'Aster',
            last_name: 'Bekele',
            phone: '0911223344',
            wallet_amount: 250.5,
            active: true,
            signup_source: 'qr',
            admin_note: 'VIP',
            user_id: 'u1',
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-02T10:00:00Z',
            archived_at: null,
        });
    });
});

describe('normalizeCustomerStats', () => {
    it('maps staging stats keys', () => {
        expect(
            normalizeCustomerStats({
                completedBookings: 4,
                activeBookings: 1,
                totalSpend: 900,
                lastBookingDate: '2026-12-20T09:00:00Z',
            })
        ).toEqual({
            bookingCount: 5,
            completedBookings: 4,
            activeBookings: 1,
            totalSpent: 900,
            jobRequestCount: 0,
            lastBookingAt: '2026-12-20T09:00:00Z',
        });
    });

    it('keeps legacy keys working', () => {
        expect(
            normalizeCustomerStats({
                bookingCount: 3,
                totalSpent: 120,
                jobRequestCount: 2,
                lastBookingAt: '2026-12-01T09:00:00Z',
            })
        ).toMatchObject({ bookingCount: 3, totalSpent: 120, jobRequestCount: 2 });
    });
});
