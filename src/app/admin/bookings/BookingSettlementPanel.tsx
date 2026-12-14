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
    const [commissionMode, setCommissionMode] = useState<'fixed' | 'percent'>(
        suggested.mode === 'fixed' ? 'fixed' : 'percent'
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
        setCommissionMode(nextSuggested.mode === 'fixed' ? 'fixed' : 'percent');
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
        if (commissionMode === 'fixed') {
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
    }, [jobTotal, platformCollected, commissionPercent, commissionAmount, commissionMode]);

    const canSubmit = Boolean(preview) && !disabled && !busy;

    return (
        <section
            className="rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            aria-labelledby="booking-settlement-heading"
        >
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3
                        id="booking-settlement-heading"
                        className="text-[13px] font-semibold tracking-wide text-slate-900"
                    >
                        Settlement
                    </h3>
                    <p className="mt-1 max-w-prose text-[12px] leading-relaxed text-slate-600">
                        Records a downpayment on platform and the rest as cash to the provider.
                        Updates job total and downpayment together. Wallet credit = downpayment −
                        fee (ETB 1k/2k or %). Fee comes from the platform slice.
                    </p>
                </div>
                {remaining > 0 ? (
                    <span className="rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200">
                        Balance off-platform {formatBookingAmount(remaining)}
                    </span>
                ) : null}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="block text-[12px] font-medium text-slate-700">
                    Job total (editable)
                    <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={jobTotal}
                        disabled={disabled || busy}
                        onChange={(event) => setJobTotal(event.target.value)}
                        className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    />
                </label>
                <label className="block text-[12px] font-medium text-slate-700">
                    Downpayment / on platform
                    <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={platformCollected}
                        disabled={disabled || busy}
                        onChange={(event) => setPlatformCollected(event.target.value)}
                        className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    />
                </label>
                <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                    <button
                        type="button"
                        disabled={disabled || busy}
                        onClick={() => setCommissionMode('fixed')}
                        className={cn(
                            'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors',
                            commissionMode === 'fixed'
                                ? 'border-slate-800 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                    >
                        Fixed ETB
                    </button>
                    <button
                        type="button"
                        disabled={disabled || busy}
                        onClick={() => setCommissionMode('percent')}
                        className={cn(
                            'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors',
                            commissionMode === 'percent'
                                ? 'border-slate-800 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                    >
                        Percent
                    </button>
                    {commissionMode === 'fixed' ? (
                        <>
                            {(['1000', '2000'] as const).map((preset) => (
                                <button
                                    key={preset}
                                    type="button"
                                    disabled={disabled || busy}
                                    onClick={() => setCommissionAmount(preset)}
                                    className={cn(
                                        'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors',
                                        commissionAmount === preset
                                            ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                    )}
                                >
                                    ETB {Number(preset).toLocaleString('en-US')}
                                </button>
                            ))}
                        </>
                    ) : (
                        <>
                            {(['10', '7'] as const).map((preset) => (
                                <button
                                    key={preset}
                                    type="button"
                                    disabled={disabled || busy}
                                    onClick={() => setCommissionPercent(preset)}
                                    className={cn(
                                        'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors',
                                        commissionPercent === preset
                                            ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                    )}
                                >
                                    {preset}%
                                </button>
                            ))}
                        </>
                    )}
                </div>
                {commissionMode === 'fixed' ? (
                    <label className="block text-[12px] font-medium text-slate-700">
                        Commission (ETB)
                        <input
                            type="number"
                            min={0}
                            step={0.01}
                            value={commissionAmount}
                            disabled={disabled || busy}
                            onChange={(event) => setCommissionAmount(event.target.value)}
                            className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        />
                    </label>
                ) : (
                    <label className="block text-[12px] font-medium text-slate-700">
                        Commission %
                        <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.01}
                            value={commissionPercent}
                            disabled={disabled || busy}
                            onChange={(event) => setCommissionPercent(event.target.value)}
                            className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        />
                    </label>
                )}
                <div className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-[12px] text-slate-700">
                    <p>
                        Cash to provider:{' '}
                        <span className="font-semibold tabular-nums text-slate-900">
                            {preview ? formatBookingAmount(preview.cashToProvider) : '—'}
                        </span>
                    </p>
                    <p className="mt-1">
                        Commission:{' '}
                        <span className="font-semibold tabular-nums text-slate-900">
                            {preview ? formatBookingAmount(preview.commissionFee) : '—'}
                        </span>
                    </p>
                </div>
            </div>

            <div
                className={cn(
                    'mt-3 rounded-lg px-3 py-3 text-[13px]',
                    preview
                        ? 'bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200'
                        : 'bg-rose-50 text-rose-900 ring-1 ring-rose-200'
                )}
            >
                {preview ? (
                    <p>
                        Provider wallet credit{' '}
                        <span className="font-semibold tabular-nums">
                            {formatBookingAmount(preview.walletCredit)}
                        </span>
                        <span className="text-emerald-800">
                            {' '}
                            ({formatBookingAmount(preview.platformCollected)} −{' '}
                            {formatBookingAmount(preview.commissionFee)})
                        </span>
                    </p>
                ) : (
                    <p>Enter a valid job total and platform amount (platform ≤ total).</p>
                )}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <label className="inline-flex items-center gap-2 text-[12px] font-medium text-slate-700">
                    <input
                        type="checkbox"
                        checked={completeJob}
                        disabled={disabled || busy || isCompleted}
                        onChange={(event) => setCompleteJob(event.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-slate-900 focus-visible:ring-2 focus-visible:ring-slate-400"
                    />
                    Mark job completed
                </label>
                <label className="inline-flex items-center gap-2 text-[12px] font-medium text-slate-700">
                    <input
                        type="checkbox"
                        checked={replaceExistingPayout}
                        disabled={disabled || busy}
                        onChange={(event) => setReplaceExistingPayout(event.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-slate-900 focus-visible:ring-2 focus-visible:ring-slate-400"
                    />
                    Replace existing wallet credit
                </label>
            </div>

            <div className="mt-4">
                <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => {
                        if (!preview) return;
                        if (
                            replaceExistingPayout &&
                            !window.confirm(
                                'Replace the existing wallet credit for this booking? The prior payout will be overwritten.'
                            )
                        ) {
                            return;
                        }
                        if (
                            !isCompleted &&
                            completeJob &&
                            !window.confirm(
                                `Mark job completed and credit the provider wallet ${formatBookingAmount(preview.walletCredit)} (after commission ${formatBookingAmount(preview.commissionFee)})?`
                            )
                        ) {
                            return;
                        }
                        void onSettle({
                            jobTotal: preview.jobTotal,
                            platformCollected: preview.platformCollected,
                            cashToProvider: preview.cashToProvider,
                            commissionPercent: preview.commissionPercent,
                            commissionAmount:
                                commissionMode === 'fixed' ? preview.commissionFee : undefined,
                            completeJob: isCompleted ? false : completeJob,
                            replaceExistingPayout,
                        });
                    }}
                    className={cn(
                        'inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400',
                        canSubmit
                            ? 'bg-slate-900 text-white hover:bg-slate-800'
                            : 'cursor-not-allowed bg-slate-200 text-slate-500'
                    )}
                >
                    {busy ? 'Applying…' : 'Apply settlement'}
                </button>
            </div>
        </section>
    );
}
