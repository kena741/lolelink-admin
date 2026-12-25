import { describe, expect, it } from 'vitest';
import {
    hasChapaTransferStartedNote,
    isTelebirrPaymentMethod,
    isTelebirrPayoutConfirmed,
    isTelebirrPayoutUnknown,
    isTelebirrRejectedNeedingRestore,
    isTelebirrWalletAlreadyRestoredNote,
    isTelebirrWalletRestoreFailedNote,
    isTelebirrWithdrawal,
    toPayoutBankDetails,
} from '@/lib/payout-telebirr';
import { getPayoutStatusLabel } from '@/app/admin/finance/payout-request/payout-request-display';

describe('payout-telebirr helpers', () => {
    it('detects Telebirr from paymentMethodId or bankName', () => {
        expect(isTelebirrPaymentMethod('telebirr', null)).toBe(true);
        expect(isTelebirrPaymentMethod('Telebirr', null)).toBe(true);
        expect(isTelebirrPaymentMethod(null, 'Telebirr')).toBe(true);
        expect(isTelebirrPaymentMethod('chapa', 'Telebirr')).toBe(false);
        expect(isTelebirrPaymentMethod(null, 'CBE')).toBe(false);
        expect(isTelebirrWithdrawal(null)).toBe(false);
    });

    it('distinguishes uncertain, sent, and confirmed Telebirr notes', () => {
        expect(isTelebirrPayoutUnknown('Payout result unknown (timeout); check Telebirr before retrying.')).toBe(true);
        expect(isTelebirrPayoutUnknown('Telebirr payout 12345')).toBe(false);
        expect(isTelebirrPayoutConfirmed('Telebirr payout 12345')).toBe(true);
        expect(isTelebirrPayoutConfirmed('Telebirr payout sent')).toBe(true);
        expect(isTelebirrPayoutConfirmed('Telebirr payout confirmed by admin')).toBe(true);
        expect(isTelebirrPayoutConfirmed('Payout result unknown (timeout); check Telebirr before retrying.')).toBe(false);
        expect(isTelebirrPayoutConfirmed('Telebirr payout failed')).toBe(false);
        expect(isTelebirrPayoutConfirmed('Telebirr payout rejected by Telebirr')).toBe(false);
        expect(
            isTelebirrWalletAlreadyRestoredNote(
                'Payout failed (timeout); wallet restored; debit ledger clean-up failed.'
            )
        ).toBe(true);
        expect(
            isTelebirrWalletAlreadyRestoredNote(
                'Payout failed (timeout); wallet restore failed. Check wallet manually.'
            )
        ).toBe(false);
        expect(
            isTelebirrWalletRestoreFailedNote(
                'Payout failed (timeout); wallet restore failed. Check wallet manually.'
            )
        ).toBe(true);
    });

    it('flags rejected Telebirr rows that still need an admin restore retry', () => {
        const base = { paymentMethodId: 'telebirr', bankName: 'Telebirr', paymentStatus: 'rejected' };
        expect(
            isTelebirrRejectedNeedingRestore({
                ...base,
                adminNote: 'Payout failed (timeout); wallet restore failed. Check wallet manually.',
            })
        ).toBe(true);
        expect(isTelebirrRejectedNeedingRestore({ ...base, adminNote: null })).toBe(true);
        expect(
            isTelebirrRejectedNeedingRestore({
                ...base,
                adminNote: 'Payout result unknown (timeout); check Telebirr before retrying.',
            })
        ).toBe(true);
        // Provider rollback succeeded and the debit ledger was cleaned up.
        expect(isTelebirrRejectedNeedingRestore({ ...base, adminNote: 'Telebirr payout failed' })).toBe(false);
        expect(
            isTelebirrRejectedNeedingRestore({
                ...base,
                adminNote: 'Payout failed (timeout); wallet restored; debit ledger clean-up failed.',
            })
        ).toBe(false);
        expect(
            isTelebirrRejectedNeedingRestore({
                ...base,
                paymentStatus: 'pending',
                adminNote: null,
            })
        ).toBe(false);
    });

    it('keeps Chapa transfer note detection off Telebirr rows', () => {
        const chapaNote = 'Chapa transfer sent. reference=wd-123';
        expect(hasChapaTransferStartedNote(chapaNote, { paymentMethodId: 'chapa' })).toBe(true);
        expect(hasChapaTransferStartedNote(chapaNote, { paymentMethodId: 'telebirr', bankName: 'Telebirr' })).toBe(false);
    });

    it('prefers withdrawal row destination and never inherits provider bank for Telebirr', () => {
        const fallback = {
            bankName: 'Provider Bank',
            bankCode: '946',
            accountNumber: '1000000000',
            holderName: 'Provider Holder',
            swiftCode: 'PROVETW',
        };

        const telebirr = toPayoutBankDetails(
            {
                paymentMethodId: 'telebirr',
                bankName: 'Telebirr',
                accountNumber: '251911223344',
                holderName: null,
            },
            fallback
        );
        expect(telebirr).toEqual({
            bankName: 'Telebirr',
            bankCode: undefined,
            accountNumber: '251911223344',
            holderName: undefined,
            swiftCode: undefined,
            branchCity: undefined,
            branchCountry: undefined,
        });

        const legacyChapaRow = {
            paymentMethodId: null,
            bankName: null,
            accountNumber: null,
            holderName: null,
        };
        // Legacy Chapa rows still inherit provider bank details for display, but
        // must not be classified as Telebirr just because the fallback is Telebirr.
        expect(isTelebirrWithdrawal(legacyChapaRow)).toBe(false);
        expect(
            toPayoutBankDetails(legacyChapaRow, { ...fallback, bankName: 'Telebirr' })?.bankName
        ).toBe('Telebirr');

        const legacyChapa = toPayoutBankDetails(legacyChapaRow, fallback);
        expect(legacyChapa).toEqual(fallback);

        const snapshotChapa = toPayoutBankDetails(
            {
                paymentMethodId: 'chapa',
                bankName: 'CBE',
                accountNumber: '1000000001',
                holderName: 'Row Holder',
                swiftCode: 'CBETETAA',
            },
            fallback
        );
        expect(snapshotChapa).toMatchObject({
            bankName: 'CBE',
            accountNumber: '1000000001',
            holderName: 'Row Holder',
            swiftCode: 'CBETETAA',
        });
    });

    it('labels uncertain Telebirr payouts distinctly', () => {
        expect(
            getPayoutStatusLabel('pending', false, { isTelebirr: true, isTelebirrUnknown: true })
        ).toEqual({ label: 'Payout unknown', tone: 'warning' });
        expect(
            getPayoutStatusLabel('pending', false, { isTelebirr: true, isTelebirrUnknown: false })
        ).toEqual({ label: 'Pending', tone: 'pending' });
    });
});
