import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin-auth';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import {
    isTelebirrPayoutConfirmed,
    isTelebirrWalletAlreadyRestoredNote,
    isTelebirrWithdrawal,
} from '@/lib/payout-telebirr';
import {
    restoreProviderWalletForRejectedWithdrawal,
    withdrawalWalletTransactionId,
} from '@/lib/withdrawal-wallet-side-effects';
import {
    buildPayoutActivityMetadata,
    buildPayoutActivitySummary,
    loadWithdrawalActivityContext,
} from '@/lib/payout-activity-log';

export const runtime = 'nodejs';

interface ReviewWithdrawalBody {
    withdrawalId: string;
    action: 'approve' | 'reject';
    adminNote?: string;
    rejectionReason?: string;
}

function normalizePaymentStatus(value: unknown): string {
    return (value ?? '').toString().trim().toLowerCase();
}

function withWalletRestoredNote(adminNote?: string | null): string {
    const existing = (adminNote ?? '').trim();
    if (!existing) return 'Wallet restored by admin';
    if (existing.toLowerCase().includes('wallet restored')) return existing;
    return `${existing}; wallet restored by admin`;
}

export async function POST(request: Request) {
    const auth = await requireAdminPermission(request, 'finance:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const supabaseAdmin = getSupabaseAdminFromRequest(request);

    try {
        const body = (await request.json()) as ReviewWithdrawalBody;
        const withdrawalId = (body.withdrawalId ?? '').trim();
        const action = body.action;

        if (!withdrawalId) {
            return NextResponse.json({ error: 'withdrawalId is required' }, { status: 400 });
        }
        if (action !== 'approve' && action !== 'reject') {
            return NextResponse.json({ error: 'action must be approve or reject' }, { status: 400 });
        }

        const { data: existing, error: existingError } = await supabaseAdmin
            .from('withdrawal_history')
            .select('id, providerId, amount, paymentStatus, note, adminNote, paymentMethodId, bankName')
            .eq('id', withdrawalId)
            .maybeSingle();

        if (existingError) {
            return NextResponse.json(
                { error: existingError.message || 'Failed to load withdrawal request' },
                { status: 500 }
            );
        }
        if (!existing) {
            return NextResponse.json({ error: 'Withdrawal request not found' }, { status: 404 });
        }

        const existingRow = existing as {
            paymentStatus?: string | null;
            note?: string | null;
            adminNote?: string | null;
            paymentMethodId?: string | null;
            bankName?: string | null;
        };
        const isTelebirr = isTelebirrWithdrawal(existingRow);
        const currentStatus = normalizePaymentStatus(existingRow.paymentStatus);

        if (action === 'approve' && isTelebirr) {
            return NextResponse.json(
                {
                    error:
                        'Telebirr withdrawals are paid from the provider app. Confirm the payout as paid after checking Telebirr, or reject it to restore the wallet.',
                },
                { status: 400 }
            );
        }

        if (action === 'reject' && isTelebirr && isTelebirrPayoutConfirmed(existingRow.adminNote)) {
            return NextResponse.json(
                {
                    error:
                        'This Telebirr payout is already marked as sent. Confirm it as completed instead of rejecting it.',
                },
                { status: 409 }
            );
        }

        // Telebirr rejects are idempotent and retryable after a failed wallet
        // restore: the status flips to rejected before restore runs, so an
        // admin retry must be allowed to run the restore again.
        const allowedStatuses =
            action === 'reject' && isTelebirr
                ? ['pending', 'approved', 'rejected']
                : ['pending'];
        if (!allowedStatuses.includes(currentStatus)) {
            return NextResponse.json(
                {
                    error: `Only pending withdrawals can be ${action === 'approve' ? 'approved' : 'rejected'}. Current status is "${existingRow.paymentStatus || 'unknown'}".`,
                },
                { status: 409 }
            );
        }

        const updateData: {
            paymentStatus: string;
            adminNote?: string;
            rejectionReason?: string;
            note?: string;
        } = {
            paymentStatus: action === 'approve' ? 'approved' : 'rejected',
        };

        if (action === 'approve' && body.adminNote?.trim()) {
            updateData.adminNote = body.adminNote.trim();
        }

        let telebirrWalletAlreadyRestored = false;
        if (action === 'reject') {
            const rejectionReason = (body.rejectionReason ?? '').trim();
            if (!rejectionReason) {
                return NextResponse.json({ error: 'rejectionReason is required' }, { status: 400 });
            }
            updateData.rejectionReason = rejectionReason;
            // Mobile shows `${note}` — null interpolates as the literal "null".
            const existingNote = (existingRow.note ?? '').trim();
            if (!existingNote) {
                updateData.note = 'Withdrawal';
            }

            if (isTelebirr && isTelebirrWalletAlreadyRestoredNote(existingRow.adminNote)) {
                telebirrWalletAlreadyRestored = true;
                // The provider app restored the wallet but could not clean up the
                // stale debit ledger. Remove it before rejecting so provider-app
                // refund recovery cannot restore the same debit again.
                const { error: cleanupError } = await supabaseAdmin
                    .from('wallet_transaction')
                    .delete()
                    .eq('transactionId', withdrawalWalletTransactionId(withdrawalId))
                    .eq('isCredit', false);
                if (cleanupError) {
                    return NextResponse.json(
                        {
                            error: `Failed to clean up stale Telebirr payout debit ledger: ${cleanupError.message}`,
                        },
                        { status: 500 }
                    );
                }
            }
        }

        // Status already verified as pending above. Update by id only so casing /
        // empty DB statuses do not produce PostgREST ".single()" 0-row errors.
        const { data, error } = await supabaseAdmin
            .from('withdrawal_history')
            .update(updateData)
            .eq('id', withdrawalId)
            .select()
            .maybeSingle();

        if (error) {
            return NextResponse.json(
                { error: error.message || 'Failed to update withdrawal request' },
                { status: 500 }
            );
        }
        if (!data) {
            return NextResponse.json(
                {
                    error: `Withdrawal could not be ${action}d (it may no longer exist). Refresh and try again.`,
                },
                { status: 409 }
            );
        }

        let walletRestore:
            | { skipped: true; reason: 'already_restored' | 'no_debit' }
            | { skipped: false; amount: number; walletAmount: number }
            | null = null;
        if (action === 'reject' && isTelebirr) {
            if (telebirrWalletAlreadyRestored) {
                walletRestore = { skipped: true, reason: 'already_restored' };
            } else {
                const restored = await restoreProviderWalletForRejectedWithdrawal(
                    supabaseAdmin,
                    withdrawalId
                );
                if (!restored.ok) {
                    return NextResponse.json(
                        { error: `Withdrawal rejected but wallet restore failed: ${restored.error}` },
                        { status: 500 }
                    );
                }
                walletRestore = restored.skipped
                    ? { skipped: true, reason: restored.reason }
                    : { skipped: false, amount: restored.amount, walletAmount: restored.walletAmount };
                if (!restored.skipped || restored.reason === 'already_restored') {
                    const restoredNote = withWalletRestoredNote(existingRow.adminNote);
                    if (restoredNote !== (existingRow.adminNote ?? '').trim()) {
                        const { error: noteError } = await supabaseAdmin
                            .from('withdrawal_history')
                            .update({ adminNote: restoredNote })
                            .eq('id', withdrawalId);
                        if (noteError) {
                            console.error('Failed to record Telebirr wallet restore note on withdrawal', {
                                withdrawalId,
                                error: noteError.message,
                            });
                        } else if (data && typeof data === 'object') {
                            (data as Record<string, unknown>).adminNote = restoredNote;
                        }
                    }
                }
            }
        }

        const payoutContext = await loadWithdrawalActivityContext(supabaseAdmin, withdrawalId);
        const actionVerb = action === 'approve' ? 'Approved' : 'Rejected';

        await logAdminActivity({
            request,
            action: action === 'approve' ? 'approve' : 'reject',
            resource_type: 'withdrawal',
            resource_id: withdrawalId,
            summary: payoutContext
                ? buildPayoutActivitySummary(`${actionVerb} withdrawal`, payoutContext)
                : `${actionVerb} withdrawal ${withdrawalId}`,
            metadata: payoutContext
                ? buildPayoutActivityMetadata(payoutContext, {
                      rejection_reason: action === 'reject' ? updateData.rejectionReason : null,
                      ...(walletRestore ? { wallet_restore: walletRestore } : {}),
                  })
                : {
                      provider_id: (data as { providerId?: string }).providerId,
                      amount: (data as { amount?: string | number }).amount,
                      rejection_reason: action === 'reject' ? updateData.rejectionReason : null,
                      ...(walletRestore ? { wallet_restore: walletRestore } : {}),
                  },
        });

        return NextResponse.json({ status: 'success', data, ...(walletRestore ? { wallet_restore: walletRestore } : {}) });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
