import { describe, expect, it } from 'vitest';
import { computeHybridSettlement } from '@/lib/booking-settlement';
import {
    remainingServiceBalance,
    resolveBookingPaymentSettlement,
    paidPercentage,
} from '@/lib/booking-payment-progress';
import { formatBookingPaymentStatusLabel } from '@/lib/booking-status';

describe('computeHybridSettlement', () => {
    it('credits platform minus commission for 50% down + cash to provider', () => {
        const settlement = computeHybridSettlement({
            jobTotal: 2000,
            platformCollected: 1000,
            commissionPercent: 10,
        });
        expect(settlement).toEqual({
            jobTotal: 2000,
            platformCollected: 1000,
            cashToProvider: 1000,
            commissionFee: 200,
            walletCredit: 800,
            commissionPercent: 10,
        });
    });

    it('rejects commission larger than platform slice', () => {
        expect(
            computeHybridSettlement({
                jobTotal: 2000,
                platformCollected: 100,
                commissionPercent: 10,
            })
        ).toBeNull();
    });

    it('uses fixed recurring commission amount without percent drift', () => {
        expect(
            computeHybridSettlement({
                jobTotal: 16000,
                platformCollected: 16000,
                commissionAmount: 1000,
            })
        ).toEqual({
            jobTotal: 16000,
            platformCollected: 16000,
            cashToProvider: 0,
            commissionFee: 1000,
            walletCredit: 15000,
            commissionPercent: 6.25,
        });
    });
});

describe('completed underpaid one-time', () => {
    it('labels completed hybrid as partially paid', () => {
        const row = {
            paymentCompleted: true,
            payment_status: 'payment_completed',
            totalAmount: 1000,
            price: 2000,
            subTotal: 2000,
            status: 'completed',
        };
        expect(remainingServiceBalance(row)).toBe(1000);
        expect(resolveBookingPaymentSettlement(row)).toBe('partial');
        expect(paidPercentage(row)).toBe(50);
        expect(formatBookingPaymentStatusLabel('payment_completed', true, row)).toBe(
            'Partially paid (50%)'
        );
    });
});
