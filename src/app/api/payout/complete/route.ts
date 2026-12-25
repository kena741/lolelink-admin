import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin-auth';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import {
    isTelebirrPayoutUnknown,
    isTelebirrWalletAlreadyRestoredNote,
    isTelebirrWithdrawal,
} from '@/lib/payout-telebirr';
import {
    deductProviderWalletForWithdrawal,
    hasWithdrawalDebitLedger,
} from '@/lib/withdrawal-wallet-side-effects';
import {
    buildPayoutActivityMetadata,
    buildPayoutActivitySummary,
    loadWithdrawalActivityContext,
} from '@/lib/payout-activity-log';

export const runtime = 'nodejs';

interface CompleteWithdrawalBody {
    withdrawalId: string;
    adminNote?: string;
}

export async function POST(request: Request) {
    const auth = await requireAdminPermission(request, 'finance:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    try {
        const body = (await request.json()) as CompleteWithdrawalBody;
        const withdrawalId = (body.withdrawalId ?? '').trim();
        if (!withdrawalId) {
            return NextResponse.json({ error: 'withdrawalId is required' }, { status: 400 });
        }

        const { data: existing, error: existingError } = await supabaseAdmin
            .from('withdrawal_history')
            .select('id, paymentStatus, adminNote, paymentMethodId, bankName')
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
            id: string;
            paymentStatus?: string | null;
            adminNote?: string | null;
            paymentMethodId?: string | null;
            bankName?: string | null;
        };
        const isTelebirr = isTelebirrWithdrawal(existingRow);
        const currentStatus = (existingRow.paymentStatus ?? '').trim().toLowerCase();
        if (isTelebirr && currentStatus === 'rejected') {
            return NextResponse.json(
                { error: 'Rejected Telebirr withdrawals cannot be marked completed.' },
                { status: 409 }
            );
        }
        if (isTelebirr && isTelebirrWalletAlreadyRestoredNote(existingRow.adminNote)) {
            return NextResponse.json(
                {
                    error:
                        'Telebirr payout failed and the provider wallet was already restored. Reject this request instead of confirming paid.',
                },
                { status: 409 }
            );
        }

        let telebirrDebitExists = false;
        if (isTelebirr) {
            const debitLedger = await hasWithdrawalDebitLedger(supabaseAdmin, withdrawalId);
            if (!debitLedger.ok) {
                return NextResponse.json(
                    { error: `Failed to check Telebirr wallet ledger: ${debitLedger.error}` },
                    { status: 500 }
                );
            }
            telebirrDebitExists = debitLedger.exists;
        }

        const updateData: {
            paymentStatus: string;
            paymentDate: string;
            adminNote?: string;
        } = {
            paymentStatus: 'completed',
            paymentDate: new Date().toISOString(),
        };

        if (body.adminNote?.trim()) {
            updateData.adminNote = body.adminNote.trim();
        } else if (
            isTelebirr &&
            (!existingRow.adminNote?.trim() || isTelebirrPayoutUnknown(existingRow.adminNote))
        ) {
            updateData.adminNote = 'Telebirr payout confirmed by admin';
        }

        const { data, error } = await supabaseAdmin
            .from('withdrawal_history')
            .update(updateData)
            .eq('id', withdrawalId)
            .select(
                'id, providerId, amount, paymentStatus, adminNote, createdDate, paymentDate, note, paymentMethodId, bankName, bankCode, accountNumber, holderName, swiftCode'
            )
            .single();

        if (error || !data) {
            return NextResponse.json(
                { error: error?.message || 'Failed to complete withdrawal request' },
                { status: 500 }
            );
        }

        let walletResult:
            | { ok: true; skipped: true; reason: 'already_deducted' | 'zero_amount' | 'telebirr_no_wallet_debit' }
            | { ok: true; skipped: false; amount: number; walletAmount: number }
            | { ok: false; error: string };

        if (isTelebirr) {
            // Provider Telebirr withdrawals are debited before the gateway call.
            // Customer Telebirr withdrawals are queued without a provider debit.
            walletResult = telebirrDebitExists
                ? { ok: true, skipped: true, reason: 'already_deducted' }
                : { ok: true, skipped: true, reason: 'telebirr_no_wallet_debit' };
        } else {
            walletResult = await deductProviderWalletForWithdrawal(supabaseAdmin, withdrawalId);
        }
        if (!walletResult.ok) {
            return NextResponse.json(
                {
                    error: `Withdrawal marked completed but wallet deduction failed: ${walletResult.error}`,
                    withdrawal: data,
                },
                { status: 500 }
            );
        }

        const payoutContext = await loadWithdrawalActivityContext(supabaseAdmin, withdrawalId);

        await logAdminActivity({
            request,
            action: 'transfer',
            resource_type: 'withdrawal',
            resource_id: withdrawalId,
            summary: payoutContext
                ? buildPayoutActivitySummary('Marked withdrawal as completed', payoutContext)
                : `Marked withdrawal ${withdrawalId} as completed`,
            metadata: payoutContext
                ? buildPayoutActivityMetadata(payoutContext, {
                      wallet_deducted: !walletResult.skipped,
                      wallet_skipped_reason: walletResult.skipped ? walletResult.reason : null,
                  })
                : {
                      provider_id: (data as { providerId?: string }).providerId,
                      amount: (data as { amount?: string | number }).amount,
                      wallet_deducted: !walletResult.skipped,
                      wallet_skipped_reason: walletResult.skipped ? walletResult.reason : null,
                  },
        });

        return NextResponse.json({
            status: 'success',
            data,
            wallet: walletResult,
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
