import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import bookedServiceReducer, {
    createBooking,
    updateBookingStatus,
} from '@/features/bookedService/bookedServiceSlice';

function captureFetch() {
    const bodies: Array<{ url: string; body: Record<string, unknown> | null }> = [];
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            bodies.push({
                url: String(input),
                body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
            });
            return Promise.resolve(
                Response.json({ data: { id: 'booking-1' }, providerPayout: null })
            );
        })
    );
    const store = configureStore({ reducer: { bookedService: bookedServiceReducer } });
    return { bodies, store };
}

describe('booking API payload fields', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.clear();
    });

    it('sends payment_path on create (not payment_mode)', async () => {
        const { bodies, store } = captureFetch();
        await store.dispatch(
            createBooking({
                provider_id: 'p1',
                service_id: 's1',
                customer_id: 'c1',
                payment_path: 'wallet',
            })
        );
        expect(bodies[0]?.body?.payment_path).toBe('wallet');
        expect(bodies[0]?.body).not.toHaveProperty('payment_mode');
    });

    it('sends commissionPercent on status change (not commissionAmount)', async () => {
        const { bodies, store } = captureFetch();
        await store.dispatch(
            updateBookingStatus({
                bookingId: 'booking-1',
                status: 'completed' as never,
                applyCommission: true,
                commissionPercent: 10,
            })
        );
        expect(bodies[0]?.body?.commissionPercent).toBe(10);
        expect(bodies[0]?.body).not.toHaveProperty('commissionAmount');
    });
});
