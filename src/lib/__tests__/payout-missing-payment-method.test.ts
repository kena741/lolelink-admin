import { describe, expect, it } from 'vitest';
import {
    hasUsablePayoutPaymentMethod,
    isMissingPaymentMethodPayout,
} from '@/lib/payout-missing-payment-method';

describe('payout-missing-payment-method', () => {
    it('requires account, holder, and bank label', () => {
        expect(hasUsablePayoutPaymentMethod(null)).toBe(false);
        expect(hasUsablePayoutPaymentMethod({})).toBe(false);
        expect(
            hasUsablePayoutPaymentMethod({
                accountNumber: '0912345678',
                holderName: 'Ada',
                bankName: 'CBE',
            })
        ).toBe(true);
        expect(
            hasUsablePayoutPaymentMethod({
                accountNumber: '0912345678',
                holderName: 'Ada',
                bankCode: '946',
            })
        ).toBe(true);
    });

    it('accepts Telebirr phone number without holder name', () => {
        expect(
            hasUsablePayoutPaymentMethod({
                paymentMethodId: 'telebirr',
                bankName: 'Telebirr',
                accountNumber: '251911223344',
                holderName: null,
            })
        ).toBe(true);
        expect(
            hasUsablePayoutPaymentMethod({
                paymentMethodId: 'telebirr',
                bankName: 'Telebirr',
                accountNumber: '',
                holderName: null,
            })
        ).toBe(false);
        expect(
            isMissingPaymentMethodPayout('pending', {
                paymentMethodId: 'telebirr',
                bankName: 'Telebirr',
                accountNumber: '251911223344',
                holderName: null,
            })
        ).toBe(false);
        expect(
            isMissingPaymentMethodPayout('pending', {
                paymentMethodId: 'telebirr',
                bankName: 'Telebirr',
                accountNumber: null,
                holderName: null,
            })
        ).toBe(true);
    });

    it('honors explicit raw-row Telebirr classification over fallback bank name', () => {
        // Legacy Chapa row inheriting provider fallback bankName "Telebirr" must
        // still require holder + account like any other Chapa withdrawal.
        expect(
            hasUsablePayoutPaymentMethod({
                isTelebirr: false,
                bankName: 'Telebirr',
                accountNumber: '0912345678',
                holderName: null,
            })
        ).toBe(false);
        // Explicit Telebirr classification does not require holder name.
        expect(
            hasUsablePayoutPaymentMethod({
                isTelebirr: true,
                bankName: 'CBE',
                accountNumber: '251911223344',
                holderName: null,
            })
        ).toBe(true);
    });

    it('only flags pending/approved without usable method', () => {
        expect(isMissingPaymentMethodPayout('pending', null)).toBe(true);
        expect(isMissingPaymentMethodPayout('approved', {})).toBe(true);
        expect(
            isMissingPaymentMethodPayout('completed', null)
        ).toBe(false);
        expect(
            isMissingPaymentMethodPayout('pending', {
                accountNumber: '0912345678',
                holderName: 'Ada',
                bankName: 'CBE',
            })
        ).toBe(false);
    });
});
