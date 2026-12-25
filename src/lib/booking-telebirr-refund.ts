import type { SupabaseClient } from '@supabase/supabase-js';
import { loadTelebirrConfig, refundTelebirrOrder } from '@/lib/telebirr';

function parseAmount(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Find customer Telebirr debit rows for a booking and group their paid amounts
 * by Telebirr merch order id. `transactionId` is the booking id when the note
 * carries `via Telebirr:<ref>`, or the gateway ref itself for older rows.
 */
export function collectTelebirrRefundReferences(
    rows: unknown[],
    bookingId: string
): Map<string, number> {
    const id = bookingId.trim();
    const byRef = new Map<string, number>();
    for (const raw of rows) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const row = raw as Record<string, unknown>;
        const paymentType = String(row.paymentType ?? '').toLowerCase();
        const note = String(row.note ?? '');
        if (!paymentType.includes('telebirr') && !note.toLowerCase().includes('telebirr')) {
            continue;
        }
        const transactionId = String(row.transactionId ?? '').trim();
        const noteRef = /via Telebirr:([A-Za-z0-9]+)/i.exec(note)?.[1];
        const txRef =
            transactionId && transactionId !== id ? transactionId : (noteRef ?? '').trim();
        if (!txRef) continue;
        const amount = parseAmount(row.amount);
        if (amount <= 0) continue;
        byRef.set(txRef, (byRef.get(txRef) ?? 0) + amount);
    }
    return byRef;
}

/**
 * Refund paid Telebirr booking transactions through the gateway. Returns how
 * much was refunded to Telebirr so the caller can credit any remainder to the
 * customer wallet.
 */
export async function refundTelebirrBookingPayments(params: {
    admin: SupabaseClient;
    bookingId: string;
    amount: number;
    reason: string;
}): Promise<{ refunded: number; error: string | null }> {
    const { admin, bookingId } = params;
    const { data: rows, error } = await admin
        .from('wallet_transaction')
        .select('amount, transactionId, note, paymentType, isCredit, type')
        .eq('type', 'customer')
        .eq('isCredit', false)
        .or(`transactionId.eq.${bookingId},note.like.%booking:${bookingId}%`);
    if (error) return { refunded: 0, error: error.message };

    const byRef = collectTelebirrRefundReferences(rows ?? [], bookingId);
    if (byRef.size === 0) {
        return { refunded: 0, error: 'No Telebirr payment reference' };
    }

    const config = await loadTelebirrConfig(admin);
    if (!config) return { refunded: 0, error: 'Telebirr not configured' };

    let remaining = params.amount;
    let refunded = 0;
    let lastError: string | null = null;
    let index = 0;
    for (const [txRef, paid] of byRef) {
        if (remaining <= 0.009) break;
        index += 1;
        const part = Math.min(remaining, paid);
        if (part <= 0) continue;
        const result = await refundTelebirrOrder({
            config,
            merchOrderId: txRef,
            refundRequestNo: `br${bookingId.replace(/[^A-Za-z0-9]/g, '')}${index}`,
            amount: part,
            reason: params.reason,
        });
        if (result.ok) {
            refunded += part;
            remaining -= part;
        } else {
            lastError = result.error;
        }
    }
    return {
        refunded: Math.round(refunded * 100) / 100,
        error: lastError,
    };
}
