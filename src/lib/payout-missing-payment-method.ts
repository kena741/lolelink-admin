import { isTelebirrPaymentMethod } from '@/lib/payout-telebirr';

export interface PayoutPaymentMethodDetails {
    paymentMethodId?: string | null;
    /** Explicit raw-row classification so fallback provider bank names do not misclassify. */
    isTelebirr?: boolean;
    accountNumber?: string | null;
    holderName?: string | null;
    bankName?: string | null;
    bankCode?: string | null;
}

/** Same required fields Chapa transfer rejects when missing; Telebirr has no holder name. */
export function hasUsablePayoutPaymentMethod(
    details: PayoutPaymentMethodDetails | null | undefined
): boolean {
    if (!details) return false;
    const accountNumber = (details.accountNumber ?? '').trim();
    const isTelebirr =
        details.isTelebirr ?? isTelebirrPaymentMethod(details.paymentMethodId, details.bankName);
    if (isTelebirr) {
        return Boolean(accountNumber);
    }
    const holderName = (details.holderName ?? '').trim();
    const bankLabel = (details.bankName ?? '').trim() || (details.bankCode ?? '').trim();
    return Boolean(accountNumber && holderName && bankLabel);
}

export function isMissingPaymentMethodPayout(
    paymentStatus: string | null | undefined,
    details: PayoutPaymentMethodDetails | null | undefined
): boolean {
    const status = (paymentStatus ?? '').trim().toLowerCase();
    if (!['pending', 'approved'].includes(status)) return false;
    return !hasUsablePayoutPaymentMethod(details);
}
