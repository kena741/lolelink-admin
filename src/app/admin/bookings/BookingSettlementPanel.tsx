'use client';

import { useEffect, useMemo, useState } from 'react';
import type { BookedService } from '@/features/bookedService/bookedServiceSlice';
import { suggestBookingCommission } from '@/lib/booking-admin-commission';
import { formatBookingAmount, parseBookingAmount } from '@/lib/booking-display';
import { computeHybridSettlement } from '@/lib/booking-settlement';
import {
    customerObligationAmount,
    remainingServiceBalance,
} from '@/lib/booking-payment-progress';
import { isRecurringBooking } from '@/lib/recurring-payments';
import { cn } from '@/lib/utils';

export interface BookingSettlementPayload {
    jobTotal: number;
    platformCollected: number;
    cashToProvider: number;
    commissionPercent: number;
    commissionAmount?: number;
    completeJob: boolean;
    replaceExistingPayout: boolean;
}

function moneyInputValue(value: number): string {
    if (!Number.isFinite(value)) return '';
    return String(value);
}

const fieldInputClassName =
    'mt-1 h-10 w-full rounded-md border border-border bg-card px-3 text-sm tabular-nums text-text-primary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60';

export function BookingSettlementPanel({
    booking,
    disabled = false,
    busy = false,
    onSettle,
}: {
    booking: BookedService;
    disabled?: boolean;
    busy?: boolean;
    onSettle: (payload: BookingSettlementPayload) => Promise<void>;
}) {
    const obligation = customerObligationAmount({
        totalAmount: booking.totalAmount,
        subTotal: booking.subTotal,
        price: booking.price,
        quantity: booking.quantity,
        paymentCompleted: booking.paymentCompleted,
        payment_status: booking.payment_status,
        status: booking.status,
        nextCycleDue: booking.nextCycleDue,
        currentPeriodStart: booking.currentPeriodStart,
        currentPeriodEnd: booking.currentPeriodEnd,
    });
    const collected = parseBookingAmount(booking.totalAmount) ?? 0;
    const remaining = remainingServiceBalance({
        totalAmount: booking.totalAmount,
        subTotal: booking.subTotal,
        price: booking.price,
        quantity: booking.quantity,
        paymentCompleted: booking.paymentCompleted,
        payment_status: booking.payment_status,
        status: booking.status,
        nextCycleDue: booking.nextCycleDue,
        currentPeriodStart: booking.currentPeriodStart,
        currentPeriodEnd: booking.currentPeriodEnd,
    });
    const storedCommission = parseBookingAmount(booking.adminCommission) ?? 0;
    const recurring = isRecurringBooking(booking);
    const jobStatus = String(booking.status ?? '')
        .trim()
        .toLowerCase();
    const isCompleted = jobStatus === 'completed';

    const suggested = suggestBookingCommission({
        isRecurring: recurring,
        baseAmount: obligation || collected || 0,
        storedCommission,
    });

    const [jobTotal, setJobTotal] = useState(moneyInputValue(obligation || collected || 0));
    const [platformCollected, setPlatformCollected] = useState(
        moneyInputValue(collected > 0 ? collected : obligation > 0 ? obligation / 2 : 0)
    );
    const [commissionPercent, setCommissionPercent] = useState(String(suggested.percent));
    const [commissionAmount, setCommissionAmount] = useState(moneyInputValue(suggested.fee));
    const [completeJob, setCompleteJob] = useState(!isCompleted);
    const [replaceExistingPayout, setReplaceExistingPayout] = useState(isCompleted);

    useEffect(() => {
        const nextObligation = customerObligationAmount({
            totalAmount: booking.totalAmount,
            subTotal: booking.subTotal,
            price: booking.price,
            quantity: booking.quantity,
        });
        const nextCollected = parseBookingAmount(booking.totalAmount) ?? 0;
        const nextSuggested = suggestBookingCommission({
            isRecurring: isRecurringBooking(booking),
            baseAmount: nextObligation || nextCollected || 0,
            storedCommission: parseBookingAmount(booking.adminCommission) ?? 0,
        });
        setJobTotal(moneyInputValue(nextObligation || nextCollected || 0));
        setPlatformCollected(
            moneyInputValue(
                nextCollected > 0 ? nextCollected : nextObligation > 0 ? nextObligation / 2 : 0
            )
        );
        setCommissionPercent(String(nextSuggested.percent));
        setCommissionAmount(moneyInputValue(nextSuggested.fee));
        setCompleteJob(String(booking.status ?? '').toLowerCase() !== 'completed');
        setReplaceExistingPayout(String(booking.status ?? '').toLowerCase() === 'completed');
    }, [
        booking.id,
        booking.totalAmount,
        booking.subTotal,
        booking.price,
        booking.quantity,
        booking.status,
        booking.adminCommission,
        booking.nextCycleDue,
        booking.currentPeriodStart,
        booking.currentPeriodEnd,
        booking.serviceDetails,
    ]);

    const preview = useMemo(() => {
        if (recurring) {
            return computeHybridSettlement({
                jobTotal: Number(jobTotal),
                platformCollected: Number(platformCollected),
                commissionAmount: Number(commissionAmount),
            });
        }
        return computeHybridSettlement({
            jobTotal: Number(jobTotal),
            platformCollected: Number(platformCollected),
            commissionPercent: Number(commissionPercent),
        });
    }, [jobTotal, platformCollected, commissionPercent, commissionAmount, recurring]);

    const canSubmit = Boolean(preview) && !disabled && !busy;

    return (
        <section
            className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 lg:p-5"
            aria-labelledby="booking-settlement-heading"
        >
            <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="flex flex-col gap-1">
                    <h3
                        id="booking-settlement-heading"
                        className="text-[13px] font-semibold text-text-primary"
                    >
                        Off-platform settlement
                    </h3>
                    <p className="max-w-prose text-pretty text-[12px] leading-relaxed text-text-secondary">
                        Use when part of the job was paid on-platform and the rest went cash to the
                        provider. Wallet credit = platform collected − commission (fee is taken from
                        the platform slice).
                        {recurring
                            ? ' Recurring fee: ETB 1,000 under 20k / ETB 2,000 at or above.'
                            : ' One-time fee defaults to 10%.'}
                    </p>
                </div>
                {remaining > 0 ? (
                    <span className="w-fit shrink-0 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold tabular-nums text-amber-900 ring-1 ring-amber-200">
                        Balance off-platform {formatBookingAmount(remaining)}
                    </span>
                ) : null}
            </header>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-[12px] font-medium text-text-secondary">
                    Job total (ETB)
                    <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={jobTotal}
                        disabled={disabled || busy}
                        onChange={(event) => setJobTotal(event.target.value)}
                        className={fieldInputClassName}
                    />
                </label>
                <label className="block text-[12px] font-medium text-text-secondary">
                    Collected on platform
                    <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={platformCollected}
                        disabled={disabled || busy}
                        onChange={(event) => setPlatformCollected(event.target.value)}
                        className={fieldInputClassName}
                    />
                </label>
                {recurring ? (
                    <label className="block text-[12px] font-medium text-text-secondary">
                        Commission (ETB)
                        <input
                            type="number"
                            min={0}
                            step={0.01}
                            value={commissionAmount}
                            disabled={disabled || busy}
                            onChange={(event) => setCommissionAmount(event.target.value)}
                            className={fieldInputClassName}
                        />
                    </label>
                ) : (
                    <label className="block text-[12px] font-medium text-text-secondary">
                        Commission (%)
                        <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.01}
                            value={commissionPercent}
                            disabled={disabled || busy}
                            onChange={(event) => setCommissionPercent(event.target.value)}
                            className={fieldInputClassName}
                        />
                    </label>
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-lg bg-muted p-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-text-secondary">Cash to provider</span>
                    <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                        {preview ? formatBookingAmount(preview.cashToProvider) : '—'}
                    </span>
                </div>
                <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-text-secondary">Platform commission</span>
                    <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                        {preview ? formatBookingAmount(preview.commissionFee) : '—'}
                    </span>
                </div>
                <div
                    className={cn(
                        'flex flex-col gap-1 rounded-md px-3 py-1.5',
                        preview
                            ? 'bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200'
                            : 'bg-rose-50 text-rose-900 ring-1 ring-rose-200'
                    )}
                >
                    <span className="text-[11px] font-semibold">Provider wallet credit</span>
                    <span className="text-[13px] font-semibold tabular-nums">
                        {preview ? formatBookingAmount(preview.walletCredit) : '—'}
                    </span>
                </div>
            </div>

            {preview ? (
                <p className="-mt-2 text-[12px] tabular-nums text-text-secondary">
                    {formatBookingAmount(preview.platformCollected)} −{' '}
                    {formatBookingAmount(preview.commissionFee)} commission
                </p>
            ) : (
                <p role="alert" className="-mt-2 text-[12px] font-medium text-rose-700">
                    Enter a valid job total and platform amount (platform ≤ total).
                </p>
            )}

            <footer className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-text-primary">
                        <input
                            type="checkbox"
                            checked={completeJob}
                            disabled={disabled || busy || isCompleted}
                            onChange={(event) => setCompleteJob(event.target.checked)}
                            className="h-4 w-4 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        Mark job completed
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-text-primary">
                        <input
                            type="checkbox"
                            checked={replaceExistingPayout}
                            disabled={disabled || busy}
                            onChange={(event) => setReplaceExistingPayout(event.target.checked)}
                            className="h-4 w-4 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        Replace existing wallet credit
                    </label>
                </div>
                <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => {
                        if (!preview) return;
                        void onSettle({
                            jobTotal: preview.jobTotal,
                            platformCollected: preview.platformCollected,
                            cashToProvider: preview.cashToProvider,
                            commissionPercent: preview.commissionPercent,
                            commissionAmount: recurring ? preview.commissionFee : undefined,
                            completeJob: isCompleted ? false : completeJob,
                            replaceExistingPayout,
                        });
                    }}
                    className={cn(
                        'inline-flex h-10 w-fit items-center justify-center rounded-full px-5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                        canSubmit
                            ? 'bg-primary text-primary-foreground hover:bg-accent'
                            : 'cursor-not-allowed bg-muted text-text-hint'
                    )}
                >
                    {busy ? 'Applying…' : 'Apply settlement'}
                </button>
            </footer>
        </section>
    );
}
