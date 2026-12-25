import type { SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'crypto';
import {
    isTelebirrPayoutConfirmed,
    isTelebirrWalletAlreadyRestoredNote,
    isTelebirrWithdrawal,
} from '@/lib/payout-telebirr';
import { resolveProviderAuthUserId } from '@/lib/wallet-transaction-user';
import { walletTransactionProfileColumns } from '@/lib/wallet-transaction-profile';
import {
    calculateWithdrawalPayoutBreakdown,
    formatWithdrawalPayoutBreakdownNote,
    parseWithdrawalAmount,
} from '@/lib/withdrawal-payout';

function parseAmount(value: string | number | null | undefined): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

export function withdrawalWalletTransactionId(withdrawalId: string): string {
    return `withdrawal:${withdrawalId}`;
}

export function withdrawalRefundTransactionId(withdrawalId: string): string {
    return `withdrawal-refund:${withdrawalId}`;
}

/** Stable UUID so concurrent restores collide on the ledger primary key. */
function claimUuid(seed: string): string {
    const h = createHash('sha256').update(seed).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function hasWithdrawalDebitLedger(
    admin: SupabaseClient,
    withdrawalId: string
): Promise<{ ok: true; exists: boolean } | { ok: false; error: string }> {
    const normalizedWithdrawalId = withdrawalId.trim();
    if (!normalizedWithdrawalId) {
        return { ok: false, error: 'withdrawalId is required' };
    }
    const { data, error } = await admin
        .from('wallet_transaction')
        .select('id')
        .eq('transactionId', withdrawalWalletTransactionId(normalizedWithdrawalId))
        .eq('isCredit', false)
        .maybeSingle();
    if (error) return { ok: false, error: error.message };
    return { ok: true, exists: Boolean(data) };
}

/**
 * Restore a provider's pre-debited wallet when a payout is rejected and the
 * `withdrawal:{id}` debit ledger row is still present. Idempotent via
 * `withdrawal-refund:{id}` (also honored by the provider app's own restore).
 */
export async function restoreProviderWalletForRejectedWithdrawal(
    admin: SupabaseClient,
    withdrawalId: string
): Promise<
    | { ok: true; skipped: true; reason: 'already_restored' | 'no_debit' }
    | { ok: true; skipped: false; amount: number; walletAmount: number }
    | { ok: false; error: string }
> {
    const normalizedWithdrawalId = withdrawalId.trim();
    if (!normalizedWithdrawalId) {
        return { ok: false, error: 'withdrawalId is required' };
    }

    const refundTxId = withdrawalRefundTransactionId(normalizedWithdrawalId);
    const { data: existingRefund, error: refundLookupError } = await admin
        .from('wallet_transaction')
        .select('id')
        .eq('transactionId', refundTxId)
        .eq('isCredit', true)
        .maybeSingle();
    if (refundLookupError) {
        return { ok: false, error: refundLookupError.message };
    }
    if (existingRefund) {
        return { ok: true, skipped: true, reason: 'already_restored' };
    }

    const { data: debitRaw, error: debitError } = await admin
        .from('wallet_transaction')
        .select('id, amount')
        .eq('transactionId', withdrawalWalletTransactionId(normalizedWithdrawalId))
        .eq('isCredit', false)
        .maybeSingle();
    if (debitError) {
        return { ok: false, error: debitError.message };
    }
    if (!debitRaw) {
        return { ok: true, skipped: true, reason: 'no_debit' };
    }

    const { data: withdrawalRaw, error: withdrawalError } = await admin
        .from('withdrawal_history')
        .select('id, providerId, paymentStatus, adminNote, paymentMethodId, bankName')
        .eq('id', normalizedWithdrawalId)
        .maybeSingle();
    if (withdrawalError) {
        return { ok: false, error: withdrawalError.message };
    }
    if (!withdrawalRaw) {
        return { ok: false, error: 'Withdrawal request not found' };
    }

    const withdrawal = withdrawalRaw as {
        id: string;
        providerId?: string | null;
        paymentStatus?: string | null;
        adminNote?: string | null;
        paymentMethodId?: string | null;
        bankName?: string | null;
    };
    const status = (withdrawal.paymentStatus ?? '').trim().toLowerCase();
    if (!['rejected', 'failed', 'declined'].includes(status)) {
        return {
            ok: false,
            error: `Withdrawal status is "${withdrawal.paymentStatus ?? 'unknown'}", not rejected`,
        };
    }
    if (isTelebirrPayoutConfirmed(withdrawal.adminNote) && isTelebirrWithdrawal(withdrawal)) {
        return {
            ok: false,
            error: 'Payout is marked as sent; refusing to restore the provider wallet',
        };
    }
    if (isTelebirrWithdrawal(withdrawal) && isTelebirrWalletAlreadyRestoredNote(withdrawal.adminNote)) {
        return { ok: true, skipped: true, reason: 'already_restored' };
    }

    const providerId = (withdrawal.providerId ?? '').trim();
    if (!providerId) {
        return { ok: false, error: 'Provider is missing on withdrawal request' };
    }

    const authUser = await resolveProviderAuthUserId(admin, providerId);
    if (!authUser.ok) {
        return { ok: false, error: authUser.error };
    }

    const { data: providerRaw, error: providerError } = await admin
        .from('provider')
        .select('id, walletAmount')
        .eq('id', providerId)
        .maybeSingle();
    if (providerError) {
        return { ok: false, error: providerError.message };
    }
    if (!providerRaw) {
        return { ok: false, error: 'Provider not found' };
    }

    const restoreAmount = parseAmount((debitRaw as { amount?: string | number }).amount);
    if (restoreAmount <= 0) {
        return { ok: true, skipped: true, reason: 'no_debit' };
    }

    const currentWallet = parseAmount((providerRaw as { walletAmount?: string | number }).walletAmount);
    const nextWallet = Math.round((currentWallet + restoreAmount) * 100) / 100;

    const claimId = claimUuid(refundTxId);
    const { error: insertError } = await admin.from('wallet_transaction').insert({
        id: claimId,
        amount: restoreAmount.toFixed(2),
        createdDate: new Date().toISOString(),
        isCredit: true,
        note: `Withdrawal rejected — funds restored (${normalizedWithdrawalId})`,
        paymentType: 'wallet',
        transactionId: refundTxId,
        type: 'provider',
        ...walletTransactionProfileColumns({
            type: 'provider',
            authUserId: authUser.authUserId,
            providerId,
        }),
    });

    if (insertError) {
        const code = (insertError as { code?: string }).code;
        if (code === '23505' || insertError.message.toLowerCase().includes('duplicate')) {
            return { ok: true, skipped: true, reason: 'already_restored' };
        }
        return { ok: false, error: insertError.message };
    }

    const { error: walletUpdateError } = await admin
        .from('provider')
        .update({ walletAmount: nextWallet.toFixed(2) })
        .eq('id', providerId);
    if (walletUpdateError) {
        // Release the credit claim so a retry can restore the wallet balance.
        await admin.from('wallet_transaction').delete().eq('id', claimId);
        return { ok: false, error: walletUpdateError.message };
    }

    return { ok: true, skipped: false, amount: restoreAmount, walletAmount: nextWallet };
}

export async function deductProviderWalletForWithdrawal(
    admin: SupabaseClient,
    withdrawalId: string
): Promise<
    | { ok: true; skipped: true; reason: 'already_deducted' | 'zero_amount' }
    | { ok: true; skipped: false; amount: number; walletAmount: number }
    | { ok: false; error: string }
> {
    const normalizedWithdrawalId = withdrawalId.trim();
    if (!normalizedWithdrawalId) {
        return { ok: false, error: 'withdrawalId is required' };
    }

    const transactionId = withdrawalWalletTransactionId(normalizedWithdrawalId);

    const { data: existingTx, error: existingTxError } = await admin
        .from('wallet_transaction')
        .select('id')
        .eq('transactionId', transactionId)
        .eq('isCredit', false)
        .maybeSingle();

    if (existingTxError) {
        return { ok: false, error: existingTxError.message };
    }
    if (existingTx) {
        return { ok: true, skipped: true, reason: 'already_deducted' };
    }

    const { data: withdrawalRaw, error: withdrawalError } = await admin
        .from('withdrawal_history')
        .select('id, providerId, amount, paymentStatus, paymentDate')
        .eq('id', normalizedWithdrawalId)
        .maybeSingle();

    if (withdrawalError) {
        return { ok: false, error: withdrawalError.message };
    }
    if (!withdrawalRaw) {
        return { ok: false, error: 'Withdrawal request not found' };
    }

    const withdrawal = withdrawalRaw as {
        id: string;
        providerId: string;
        amount: string | number;
        paymentStatus?: string | null;
        paymentDate?: string | null;
    };

    const paymentStatus = (withdrawal.paymentStatus ?? '').toString().trim().toLowerCase();
    if (paymentStatus !== 'completed') {
        return { ok: false, error: `Withdrawal status is "${withdrawal.paymentStatus ?? 'unknown'}", not completed` };
    }

    const amount = parseWithdrawalAmount(withdrawal.amount);
    if (amount <= 0) {
        return { ok: true, skipped: true, reason: 'zero_amount' };
    }

    const payoutBreakdown = calculateWithdrawalPayoutBreakdown(amount);
    const ledgerDebitAmount = payoutBreakdown.grossAmount;
    const paymentDate =
        typeof withdrawal.paymentDate === 'string' && withdrawal.paymentDate.trim()
            ? withdrawal.paymentDate.trim()
            : new Date().toISOString();

    const providerId = (withdrawal.providerId ?? '').trim();
    if (!providerId) {
        return { ok: false, error: 'Provider is missing on withdrawal request' };
    }

    const authUser = await resolveProviderAuthUserId(admin, providerId);
    if (!authUser.ok) {
        return { ok: false, error: authUser.error };
    }

    const { data: providerRaw, error: providerError } = await admin
        .from('provider')
        .select('id, walletAmount')
        .eq('id', providerId)
        .maybeSingle();

    if (providerError) {
        return { ok: false, error: providerError.message };
    }
    if (!providerRaw) {
        return { ok: false, error: 'Provider not found' };
    }

    const currentWallet = parseAmount((providerRaw as { walletAmount?: string | number }).walletAmount);
    const nextWallet = Math.round((currentWallet - ledgerDebitAmount) * 100) / 100;

    const { error: walletTxError } = await admin.from('wallet_transaction').insert({
        amount: ledgerDebitAmount.toFixed(2),
        createdDate: paymentDate,
        isCredit: false,
        note: `Withdrawal payout ${normalizedWithdrawalId} (${formatWithdrawalPayoutBreakdownNote(payoutBreakdown)})`,
        paymentType: 'wallet',
        transactionId,
        type: 'provider',
        ...walletTransactionProfileColumns({
            type: 'provider',
            authUserId: authUser.authUserId,
            providerId,
        }),
    });

    if (walletTxError) {
        return { ok: false, error: walletTxError.message };
    }

    const { error: walletUpdateError } = await admin
        .from('provider')
        .update({ walletAmount: nextWallet.toFixed(2) })
        .eq('id', providerId);

    if (walletUpdateError) {
        return { ok: false, error: walletUpdateError.message };
    }

    return { ok: true, skipped: false, amount: ledgerDebitAmount, walletAmount: nextWallet };
}
