import { describe, expect, it } from 'vitest';
import { collectTelebirrRefundReferences } from '@/lib/booking-telebirr-refund';

describe('collectTelebirrRefundReferences', () => {
    const bookingId = '40d11a98-bfc5-4f81-8689-da76f5567438';

    it('uses the note reference when transactionId is the booking id', () => {
        const refs = collectTelebirrRefundReferences(
            [
                {
                    transactionId: bookingId,
                    paymentType: 'telebirr',
                    isCredit: false,
                    amount: '120.00',
                    note: 'Service fee paid via Telebirr:web17123456',
                },
                {
                    transactionId: 'chapa-ref',
                    paymentType: 'chapa',
                    isCredit: false,
                    amount: '50.00',
                    note: 'Service fee paid via Chapa',
                },
            ],
            bookingId
        );
        expect([...refs.entries()]).toEqual([['web17123456', 120]]);
    });

    it('groups multiple debits by gateway ref and ignores unrelated rows', () => {
        const refs = collectTelebirrRefundReferences(
            [
                {
                    transactionId: 'webAAA',
                    paymentType: 'telebirr',
                    amount: 30,
                    note: 'Remaining balance via Telebirr:webAAA',
                },
                {
                    transactionId: 'webAAA',
                    paymentType: 'telebirr',
                    amount: '20.5',
                    note: 'Extra charge via Telebirr:webAAA',
                },
                {
                    transactionId: bookingId,
                    paymentType: 'wallet',
                    amount: 99,
                    note: 'Booking payment via wallet',
                },
                {
                    transactionId: bookingId,
                    paymentType: 'telebirr',
                    amount: 0,
                    note: 'Zero row ignored via Telebirr:webBBB',
                },
            ],
            bookingId
        );
        expect([...refs.entries()]).toEqual([['webAAA', 50.5]]);
    });
});
