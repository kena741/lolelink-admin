import { describe, expect, it } from 'vitest';
import {
    summarizeCustomerHires,
    type CustomerOverviewBooking,
} from '@/lib/customer-overview';

function row(
    id: string,
    status: string,
    hireStage?: string | null,
    extra: Partial<CustomerOverviewBooking> = {}
): CustomerOverviewBooking {
    return {
        id,
        customerId: 'c1',
        providerId: 'p1',
        providerName: 'Provider One',
        serviceName: 'Cleaning',
        status,
        hireStage,
        createdAt: '2026-12-01T00:00:00Z',
        ...extra,
    };
}

describe('summarizeCustomerHires', () => {
    it('shows Hired for pending bookings moved to the hired stage', () => {
        const result = summarizeCustomerHires([
            row('b1', 'pending', 'hired'),
            row('b2', 'pending', 'upcoming'),
        ]);
        expect(result.c1?.state).toBe('hired');
        expect(result.c1?.engagements).toHaveLength(2);
        expect(result.c1?.engagements[0]).toMatchObject({
            bookingId: 'b1',
            providerId: 'p1',
            providerName: 'Provider One',
            state: 'hired',
        });
        expect(result.c1?.engagements[1]?.state).toBe('requested');
    });

    it('maps testing, active jobs, and completed history correctly', () => {
        const result = summarizeCustomerHires([
            row('b1', 'pending', 'testing'),
            row('b2', 'accepted', null, { providerName: 'Provider Two', providerId: 'p2' }),
            row('b3', 'completed', null),
        ]);
        expect(result.c1?.state).toBe('trial');
        expect(result.c1?.engagements.map((e) => e.state)).toEqual(['trial', 'on_job']);
        expect(result.c1?.engagements[1]?.providerName).toBe('Provider Two');
        expect(result.c1?.completed).toBe(1);
    });

    it('supports snake_case hire_stage rows from provider history payloads', () => {
        const result = summarizeCustomerHires([
            {
                id: 'b1',
                customerId: 'c1',
                providerId: 'p1',
                providerName: 'Provider One',
                serviceName: 'Cleaning',
                status: 'pending',
                hireStage: null,
                hire_stage: 'hired',
            },
        ]);
        expect(result.c1?.state).toBe('hired');
    });

    it('excludes cancelled/dead and archived bookings from current hires', () => {
        const result = summarizeCustomerHires([
            row('b1', 'cancelled', 'hired'),
            row('b2', 'rejected'),
            row('b3', 'pending', 'hired', { isArchived: true }),
            row('b4', 'pending', 'upcoming'),
        ]);
        expect(result.c1?.state).toBe('requested');
        expect(result.c1?.engagements.map((e) => e.bookingId)).toEqual(['b4']);
    });

    it('separates customers and keeps strongest state per customer', () => {
        const result = summarizeCustomerHires([
            row('b1', 'pending', null, { customerId: 'c1' }),
            row('b2', 'in_progress', null, { customerId: 'c1' }),
            row('b3', 'completed', null, { customerId: 'c2' }),
        ]);
        expect(result.c1?.state).toBe('on_job');
        expect(result.c2?.state).toBe('available');
        expect(result.c2?.completed).toBe(1);
    });
});
