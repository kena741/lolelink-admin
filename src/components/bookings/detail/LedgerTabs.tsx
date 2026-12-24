'use client';

import { Receipt, Wallet } from 'lucide-react';
import {
    formatBookingAmount,
    formatBookingDateTime,
} from '@/lib/booking-display';
import { cn } from '@/lib/utils';
import { DetailCard } from './primitives';
import type { WalletLedgerRow } from './useBookingDetailData';

export interface BookingTransactionRow {
    id: string;
    date: string | null | undefined;
    reason: string;
    type: string;
    receipt: string;
    amount: number | null;
}

export function TransactionsTab({ transactions }: { transactions: BookingTransactionRow[] }) {
    return (
        <DetailCard
            title="Transactions & receipts"
            action={
                <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                    {transactions.length} {transactions.length === 1 ? 'record' : 'records'}
                </span>
            }
        >
            {transactions.length === 0 ? (
                <p className="text-[13px] text-text-secondary">
                    No payment has been recorded for this booking yet.
                </p>
            ) : (
                <div className="-mx-1 overflow-x-auto">
                    <table className="w-full min-w-120 text-left text-[13px]">
                        <thead>
                            <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                                <th className="pb-2 pr-3 font-semibold">Date</th>
                                <th className="pb-2 pr-3 font-semibold">Reason</th>
                                <th className="pb-2 pr-3 font-semibold">Type</th>
                                <th className="pb-2 pr-3 font-semibold">Receipt</th>
                                <th className="pb-2 text-right font-semibold">Amount</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {transactions.map((row) => (
                                <tr key={row.id}>
                                    <td className="whitespace-nowrap py-2.5 pr-3 text-text-secondary">
                                        {formatBookingDateTime(row.date)}
                                    </td>
                                    <td className="py-2.5 pr-3 font-semibold text-emerald-700">{row.reason}</td>
                                    <td className="py-2.5 pr-3">
                                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-accent">
                                            {row.type}
                                        </span>
                                    </td>
                                    <td className="py-2.5 pr-3 text-text-primary">
                                        <span className="inline-flex items-center gap-1.5">
                                            <Receipt className="h-3.5 w-3.5 text-primary" aria-hidden />
                                            {row.receipt}
                                        </span>
                                    </td>
                                    <td className="py-2.5 text-right font-semibold tabular-nums text-text-primary">
                                        {formatBookingAmount(row.amount)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <p className="mt-3 border-t border-border pt-3 text-[12px] text-text-secondary">
                Provider payouts and refunds for this booking appear in the Wallet tab.
            </p>
        </DetailCard>
    );
}

export function WalletTab({
    rows,
    loading,
}: {
    rows: WalletLedgerRow[];
    loading: boolean;
}) {
    return (
        <DetailCard
            title="Wallet ledger"
            action={
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-secondary">
                    <Wallet className="h-3.5 w-3.5" aria-hidden />
                    {rows.length} {rows.length === 1 ? 'row' : 'rows'}
                </span>
            }
        >
            {loading ? <p className="text-[13px] text-text-secondary">Loading wallet rows…</p> : null}
            {!loading && rows.length === 0 ? (
                <p className="text-[13px] text-text-secondary">
                    No wallet movements linked to this booking.
                </p>
            ) : null}
            {!loading && rows.length > 0 ? (
                <div className="-mx-1 overflow-x-auto">
                    <table className="w-full min-w-120 text-left text-[13px]">
                        <thead>
                            <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                                <th className="pb-2 pr-3 font-semibold">When</th>
                                <th className="pb-2 pr-3 font-semibold">Dir</th>
                                <th className="pb-2 pr-3 font-semibold">Amount</th>
                                <th className="pb-2 pr-3 font-semibold">Type</th>
                                <th className="pb-2 font-semibold">Note</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {rows.map((row) => (
                                <tr key={row.id}>
                                    <td className="whitespace-nowrap py-2.5 pr-3 text-text-secondary">
                                        {formatBookingDateTime(row.createdDate)}
                                    </td>
                                    <td className="py-2.5 pr-3">
                                        <span
                                            className={cn(
                                                'inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
                                                row.isCredit
                                                    ? 'bg-emerald-50 text-emerald-700'
                                                    : 'bg-rose-50 text-rose-700'
                                            )}
                                        >
                                            {row.isCredit ? 'Credit' : 'Debit'}
                                        </span>
                                    </td>
                                    <td className="py-2.5 pr-3 font-medium tabular-nums text-text-primary">
                                        {formatBookingAmount(row.amount)}
                                    </td>
                                    <td className="py-2.5 pr-3 text-text-primary">{row.type || '—'}</td>
                                    <td className="py-2.5 text-text-secondary">{row.note || '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : null}
        </DetailCard>
    );
}
