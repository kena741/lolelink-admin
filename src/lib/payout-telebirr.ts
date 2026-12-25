export interface PayoutMethodLike {
    paymentMethodId?: string | null;
    bankName?: string | null;
}

export interface PayoutBankDetails {
    bankName?: string;
    bankCode?: string;
    accountNumber?: string;
    holderName?: string;
    swiftCode?: string;
    branchCity?: string;
    branchCountry?: string;
}

export interface WithdrawalDestinationRow extends PayoutMethodLike {
    bankName?: string | null;
    bankCode?: string | null;
    accountNumber?: string | null;
    holderName?: string | null;
    swiftCode?: string | null;
    branchCity?: string | null;
    branchCountry?: string | null;
}

function normalizeText(value: string | null | undefined): string {
    return (value ?? '').trim();
}

/** Telebirr withdrawals store `paymentMethodId: "telebirr"` and `bankName: "Telebirr"`. */
export function isTelebirrPaymentMethod(
    paymentMethodId?: string | null,
    bankName?: string | null
): boolean {
    const method = normalizeText(paymentMethodId).toLowerCase();
    if (method === 'telebirr') return true;
    if (method) return false;
    return normalizeText(bankName).toLowerCase().includes('telebirr');
}

export function isTelebirrWithdrawal(row: PayoutMethodLike | null | undefined): boolean {
    if (!row) return false;
    return isTelebirrPaymentMethod(row.paymentMethodId, row.bankName);
}

export function isTelebirrPayoutUnknown(adminNote?: string | null): boolean {
    return normalizeText(adminNote).toLowerCase().includes('payout result unknown');
}

/** Provider app recorded a failed payout whose wallet rollback already succeeded. */
export function isTelebirrWalletAlreadyRestoredNote(adminNote?: string | null): boolean {
    return normalizeText(adminNote).toLowerCase().includes('wallet restored');
}

/** Provider app recorded a failed payout whose wallet rollback also failed. */
export function isTelebirrWalletRestoreFailedNote(adminNote?: string | null): boolean {
    return normalizeText(adminNote).toLowerCase().includes('wallet restore failed');
}

const TELEBIRR_FAILURE_NOTE_MARKERS = [
    'failed',
    'failure',
    'error',
    'unknown',
    'rejected',
    'cancelled',
    'canceled',
    'declined',
    'restore',
    'invalid',
    'unable',
    'timeout',
];

/** True once Telebirr reports a payout order id / sent confirmation. */
export function isTelebirrPayoutConfirmed(adminNote?: string | null): boolean {
    const note = normalizeText(adminNote).toLowerCase();
    if (!note) return false;
    if (note.includes('payout result unknown')) return false;
    if (TELEBIRR_FAILURE_NOTE_MARKERS.some((marker) => note.includes(marker))) {
        return false;
    }
    return (
        note === 'telebirr payout' ||
        note.startsWith('telebirr payout ') ||
        note.startsWith('telebirr payout sent') ||
        note.startsWith('telebirr payout confirmed')
    );
}

/**
 * Rejected Telebirr rows whose failed payout likely still has a wallet debit
 * and needs an admin reject/restore retry. Rows whose provider rollback
 * succeeded carry only the provider failure reason (no restore markers) and
 * are excluded, as are rows whose wallet was already restored.
 */
export function isTelebirrRejectedNeedingRestore(
    row:
        | (PayoutMethodLike & {
              paymentStatus?: string | null;
              adminNote?: string | null;
          })
        | null
        | undefined
): boolean {
    if (!isTelebirrWithdrawal(row)) return false;
    if (normalizeText(row?.paymentStatus).toLowerCase() !== 'rejected') return false;
    const note = normalizeText(row?.adminNote);
    if (isTelebirrPayoutConfirmed(note)) return false;
    if (isTelebirrWalletAlreadyRestoredNote(note)) return false;
    return (
        isTelebirrWalletRestoreFailedNote(note) ||
        isTelebirrPayoutUnknown(note) ||
        !note
    );
}

export function hasChapaTransferStartedNote(
    adminNote?: string | null,
    row?: PayoutMethodLike | null
): boolean {
    if (row && isTelebirrWithdrawal(row)) return false;
    const note = normalizeText(adminNote).toLowerCase();
    return (
        note.includes('chapa transfer sent.') ||
        note.includes('chapa transfer reference:') ||
        note.includes('reference=')
    );
}

export function hasRowPayoutDestination(row: WithdrawalDestinationRow): boolean {
    return Boolean(
        normalizeText(row.bankName) ||
            normalizeText(row.bankCode) ||
            normalizeText(row.accountNumber) ||
            normalizeText(row.holderName) ||
            normalizeText(row.swiftCode) ||
            normalizeText(row.branchCity) ||
            normalizeText(row.branchCountry)
    );
}

/**
 * Prefer destination fields stored on the withdrawal row (especially Telebirr,
 * which has `holderName: null` and must never inherit the provider's bank
 * account). Fall back to the provider's default payment method for legacy
 * Chapa rows that did not snapshot destination details.
 */
export function toPayoutBankDetails(
    row: WithdrawalDestinationRow,
    fallback?: PayoutBankDetails | null
): PayoutBankDetails | null {
    if (isTelebirrWithdrawal(row)) {
        return {
            bankName: normalizeText(row.bankName) || 'Telebirr',
            bankCode: normalizeText(row.bankCode) || undefined,
            accountNumber: normalizeText(row.accountNumber) || undefined,
            holderName: normalizeText(row.holderName) || undefined,
            swiftCode: normalizeText(row.swiftCode) || undefined,
            branchCity: normalizeText(row.branchCity) || undefined,
            branchCountry: normalizeText(row.branchCountry) || undefined,
        };
    }

    if (!hasRowPayoutDestination(row)) {
        return fallback ?? null;
    }

    return {
        bankName: normalizeText(row.bankName) || fallback?.bankName,
        bankCode: normalizeText(row.bankCode) || fallback?.bankCode,
        accountNumber: normalizeText(row.accountNumber) || fallback?.accountNumber,
        holderName: normalizeText(row.holderName) || fallback?.holderName,
        swiftCode: normalizeText(row.swiftCode) || fallback?.swiftCode,
        branchCity: normalizeText(row.branchCity) || fallback?.branchCity,
        branchCountry: normalizeText(row.branchCountry) || fallback?.branchCountry,
    };
}
