'use client';

import { useEffect, useMemo, useState } from 'react';
import type { BookedService } from '@/features/bookedService/bookedServiceSlice';
import { adminFetch } from '@/lib/admin-api';
import {
    allocationTotal,
    parsePaymentReceipts,
    recurringStillOwed,
    suggestBankToAdminAllocation,
    sumReceiptsByRail,
    type BankAllocation,
    type BankPaymentPlan,
} from '@/lib/booking-payment-receipts';
import { formatBookingAmount, formatBookingDateTime, parseBookingAmount } from '@/lib/booking-display';
import { platformCollectedAmount } from '@/lib/booking-payment-progress';
import type { ClearanceMeta } from '@/lib/booking-admin-commission';
import { cn } from '@/lib/utils';

function planFromClearance(meta?: ClearanceMeta | null): BankPaymentPlan {
    return meta?.paymentPlan === 'full' ? 'full' : 'half';
}

export function BookingPaymentOpsPanel({
    booking,
    clearanceMeta,
    readOnly = false,
    onSaved,
}: {
    booking: BookedService;
    clearanceMeta?: ClearanceMeta | null;
    readOnly?: boolean;
    onSaved?: () => void | Promise<void>;
}) {
    const receipts = useMemo(
        () => parsePaymentReceipts(booking.paymentReceipts),
        [booking.paymentReceipts]
    );
    const jobTotal =
        parseBookingAmount(booking.price ?? booking.subTotal ?? booking.totalAmount) ?? 0;
    const platformCollected = platformCollectedAmount({
        paymentCompleted: booking.paymentCompleted,
        payment_status: booking.payment_status,
        totalAmount: booking.totalAmount,
        subTotal: booking.subTotal,
        price: booking.price,
    });
    const bankCollected = sumReceiptsByRail(receipts, 'bank_to_admin');
    const collectedTowardJob = Math.round((platformCollected + bankCollected) * 100) / 100;

    const [jobTotalInput, setJobTotalInput] = useState(String(jobTotal || ''));
    useEffect(() => {
        setJobTotalInput(String(jobTotal || ''));
    }, [booking.id, jobTotal]);
    const [savingPrice, setSavingPrice] = useState(false);
    const [downpaymentInput, setDownpaymentInput] = useState(
        platformCollected > 0 ? String(platformCollected) : ''
    );
    useEffect(() => {
        setDownpaymentInput(platformCollected > 0 ? String(platformCollected) : '');
    }, [booking.id, platformCollected]);
    const [savingDownpayment, setSavingDownpayment] = useState(false);
    const [receiptAmount, setReceiptAmount] = useState('');
    const [receiptRef, setReceiptRef] = useState('');
    const [receiptNote, setReceiptNote] = useState('');
    const [useSuggestedSplit, setUseSuggestedSplit] = useState(true);
    const [bankSplitPlan, setBankSplitPlan] = useState<BankPaymentPlan>(() =>
        planFromClearance(clearanceMeta)
    );
    const [savingReceipt, setSavingReceipt] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setBankSplitPlan(planFromClearance(clearanceMeta));
    }, [booking.id, clearanceMeta?.paymentPlan]);

    const suggested = useMemo(() => {
        const fee =
            clearanceMeta?.platformFee ??
            parseBookingAmount(booking.adminCommission) ??
            1000;
        const fromEreft = clearanceMeta?.fromEreft === true;
        return suggestBankToAdminAllocation({
            jobTotal: Number(jobTotalInput) || jobTotal,
            providerSalary: clearanceMeta?.providerSalary ?? null,
            platformFee: fee,
            agreementPercent: fromEreft ? 30 : 15,
            isFirstMonth: true,
            paymentPlan: bankSplitPlan,
        });
    }, [
        jobTotalInput,
        jobTotal,
        clearanceMeta?.providerSalary,
        clearanceMeta?.platformFee,
        clearanceMeta?.fromEreft,
        booking.adminCommission,
        bankSplitPlan,
    ]);
    const suggestedTotal = allocationTotal(suggested);
    const salaryShareLabel = bankSplitPlan === 'full' ? 'full salary' : 'half salary';
    const feeShareLabel =
        bankSplitPlan === 'full' ? 'full commission' : 'half commission';

    useEffect(() => {
        setReceiptAmount(suggestedTotal > 0 ? String(suggestedTotal) : '');
    }, [booking.id, suggestedTotal]);
    // Still owed = remaining salary + recurring fee; initial % does not shrink it.
    const stillOwed = recurringStillOwed({
        jobTotal,
        collected: collectedTowardJob,
        allocation: suggested,
    });

    async function saveJobTotal() {
        if (readOnly) return;
        const next = Number(jobTotalInput);
        if (!Number.isFinite(next) || next < 0) {
            setError('Job total must be a non-negative number');
            return;
        }
        setSavingPrice(true);
        setError(null);
        try {
            const res = await adminFetch(
                `/api/admin/bookings/${encodeURIComponent(booking.id)}`,
                {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobTotal: next }),
                }
            );
            const payload = (await res.json().catch(() => null)) as {
                error?: string;
            } | null;
            if (!res.ok) throw new Error(payload?.error || 'Failed to update job total');
            await onSaved?.();
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to update job total');
        } finally {
            setSavingPrice(false);
        }
    }

    async function savePlatformDownpayment() {
        if (readOnly) return;
        const amount = Number(downpaymentInput);
        if (!Number.isFinite(amount) || amount <= 0) {
            setError('Platform downpayment must be a positive amount (e.g. 1200)');
            return;
        }
        setSavingDownpayment(true);
        setError(null);
        try {
            const res = await adminFetch(
                `/api/admin/bookings/${encodeURIComponent(booking.id)}`,
                {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ platformDownpayment: amount }),
                }
            );
            const payload = (await res.json().catch(() => null)) as {
                error?: string;
            } | null;
            if (!res.ok) throw new Error(payload?.error || 'Failed to record downpayment');
            await onSaved?.();
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to record downpayment');
        } finally {
            setSavingDownpayment(false);
        }
    }

    async function saveBankReceipt() {
        if (readOnly) return;
        const amount = Number(receiptAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            setError('Bank receipt amount must be positive');
            return;
        }
        setSavingReceipt(true);
        setError(null);
        try {
            const allocation: BankAllocation | null = useSuggestedSplit
                ? suggested
                : null;
            const res = await adminFetch(
                `/api/admin/bookings/${encodeURIComponent(booking.id)}`,
                {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        paymentReceipt: {
                            rail: 'bank_to_admin',
                            amount,
                            reference: receiptRef || null,
                            note: receiptNote || null,
                            allocation,
                        },
                    }),
                }
            );
            const payload = (await res.json().catch(() => null)) as {
                error?: string;
            } | null;
            if (!res.ok) throw new Error(payload?.error || 'Failed to record bank receipt');
            setReceiptAmount('');
            setReceiptRef('');
            setReceiptNote('');
            await onSaved?.();
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to record bank receipt');
        } finally {
            setSavingReceipt(false);
        }
    }

    return (
        <section className="rounded-xl border border-gray-200 bg-white px-4 py-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3 className="text-[13px] font-semibold text-gray-900">
                        Payments &amp; job total
                    </h3>
                    <p className="mt-1 max-w-prose text-[12px] leading-snug text-gray-600">
                        Job total is the agreed price. Collected only counts money actually taken
                        (platform downpayment or bank to Admas) — not the quote sitting on an unpaid
                        booking.
                    </p>
                </div>
                <div className="text-right text-[12px] text-gray-600">
                    <p>
                        Collected{' '}
                        <span className="font-semibold tabular-nums text-gray-900">
                            {formatBookingAmount(collectedTowardJob)}
                        </span>
                        {' / '}
                        <span className="tabular-nums">{formatBookingAmount(jobTotal)}</span>
                    </p>
                    <p className="mt-0.5">
                        Still owed{' '}
                        <span className="font-semibold tabular-nums text-gray-900">
                            {formatBookingAmount(stillOwed)}
                        </span>
                    </p>
                    <p className="mt-0.5">
                        Platform {formatBookingAmount(platformCollected)} · Bank{' '}
                        {formatBookingAmount(bankCollected)}
                    </p>
                </div>
            </div>

            {error ? (
                <p className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-800">
                    {error}
                </p>
            ) : null}

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="block text-[12px] font-medium text-gray-700">
                    Job total (agreed price)
                    <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={jobTotalInput}
                        disabled={readOnly || savingPrice}
                        onChange={(e) => setJobTotalInput(e.target.value)}
                        className="mt-1 h-10 w-full rounded-md border border-gray-200 px-3 text-sm text-gray-900"
                    />
                </label>
                <button
                    type="button"
                    disabled={readOnly || savingPrice}
                    onClick={() => void saveJobTotal()}
                    className={cn(
                        'inline-flex h-10 items-center justify-center rounded-md px-4 text-[13px] font-semibold',
                        'bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-50'
                    )}
                >
                    {savingPrice ? 'Saving…' : 'Update price'}
                </button>
            </div>

            <div className="mt-5 border-t border-gray-100 pt-4">
                <p className="text-[12px] font-semibold text-gray-900">
                    Record on-platform downpayment
                </p>
                <p className="mt-1 text-[12px] text-gray-600">
                    Use when the customer paid a slice through Zemen (e.g. 10% = ETB 1,200 of
                    12,000). This is not the full job total and not bank-to-Admas.
                </p>
                <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                    <label className="block text-[12px] font-medium text-gray-700">
                        Amount on platform
                        <input
                            type="number"
                            min={0}
                            step={0.01}
                            value={downpaymentInput}
                            disabled={readOnly || savingDownpayment}
                            onChange={(e) => setDownpaymentInput(e.target.value)}
                            className="mt-1 h-10 w-full rounded-md border border-gray-200 px-3 text-sm"
                            placeholder="1200"
                        />
                    </label>
                    <button
                        type="button"
                        disabled={readOnly || savingDownpayment}
                        onClick={() => void savePlatformDownpayment()}
                        className={cn(
                            'inline-flex h-10 items-center justify-center rounded-md px-4 text-[13px] font-semibold',
                            'bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50'
                        )}
                    >
                        {savingDownpayment ? 'Saving…' : 'Save downpayment'}
                    </button>
                </div>
            </div>

            <div className="mt-5 border-t border-gray-100 pt-4">
                <p className="text-[12px] font-semibold text-gray-900">Record bank to admin</p>
                <p className="mt-1 text-[12px] text-gray-600">
                    First collection split follows the plan below. Full = 100% monthly (salary +
                    fee) + initial % of job total.
                </p>
                <div
                    role="group"
                    aria-label="Bank first-collection plan"
                    className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md"
                >
                    {(
                        [
                            {
                                value: 'half' as const,
                                title: 'Half',
                                detail: '50% salary + 50% fee + initial',
                            },
                            {
                                value: 'full' as const,
                                title: 'Full',
                                detail: '100% monthly + initial',
                            },
                        ] as const
                    ).map((option) => {
                        const selected = bankSplitPlan === option.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                disabled={readOnly || savingReceipt}
                                aria-pressed={selected}
                                onClick={() => setBankSplitPlan(option.value)}
                                className={cn(
                                    'rounded-md border px-3 py-2 text-left disabled:opacity-50',
                                    selected
                                        ? 'border-gray-900 bg-gray-50 ring-1 ring-gray-900'
                                        : 'border-gray-200 bg-white'
                                )}
                            >
                                <span className="block text-[13px] font-semibold text-gray-900">
                                    {option.title}
                                </span>
                                <span className="mt-0.5 block text-[11px] text-gray-500">
                                    {option.detail}
                                </span>
                            </button>
                        );
                    })}
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-[12px] font-medium text-gray-700">
                        Amount received
                        <input
                            type="number"
                            min={0}
                            step={0.01}
                            value={receiptAmount}
                            disabled={readOnly || savingReceipt}
                            onChange={(e) => setReceiptAmount(e.target.value)}
                            className="mt-1 h-10 w-full rounded-md border border-gray-200 px-3 text-sm"
                        />
                    </label>
                    <label className="block text-[12px] font-medium text-gray-700">
                        Reference (optional)
                        <input
                            type="text"
                            value={receiptRef}
                            disabled={readOnly || savingReceipt}
                            onChange={(e) => setReceiptRef(e.target.value)}
                            className="mt-1 h-10 w-full rounded-md border border-gray-200 px-3 text-sm"
                            placeholder="Bank ref / date"
                        />
                    </label>
                </div>
                <label className="mt-2 block text-[12px] font-medium text-gray-700">
                    Note (optional)
                    <input
                        type="text"
                        value={receiptNote}
                        disabled={readOnly || savingReceipt}
                        onChange={(e) => setReceiptNote(e.target.value)}
                        className="mt-1 h-10 w-full rounded-md border border-gray-200 px-3 text-sm"
                    />
                </label>
                <label className="mt-3 flex items-start gap-2 text-[12px] text-gray-700">
                    <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={useSuggestedSplit}
                        disabled={readOnly || savingReceipt}
                        onChange={(e) => setUseSuggestedSplit(e.target.checked)}
                    />
                    <span>
                        Attach suggested split ({salaryShareLabel}{' '}
                        {formatBookingAmount(suggested.halfSalary)}, agreement{' '}
                        {formatBookingAmount(suggested.agreementFee)}, {feeShareLabel}{' '}
                        {formatBookingAmount(suggested.halfCommission)} · total{' '}
                        {formatBookingAmount(suggestedTotal)})
                    </span>
                </label>
                <button
                    type="button"
                    disabled={readOnly || savingReceipt}
                    onClick={() => void saveBankReceipt()}
                    className={cn(
                        'mt-3 inline-flex h-10 items-center justify-center rounded-md px-4 text-[13px] font-semibold',
                        'bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50'
                    )}
                >
                    {savingReceipt ? 'Saving…' : 'Save bank receipt'}
                </button>
            </div>

            <div className="mt-5 border-t border-gray-100 pt-4">
                <p className="text-[12px] font-semibold text-gray-900">Payment timeline</p>
                <ul className="mt-2 space-y-2">
                    {platformCollected > 0 ? (
                        <li className="rounded-md border border-gray-100 bg-gray-50 px-3 py-2 text-[13px]">
                            <span className="font-medium text-gray-900">On platform</span>
                            <span className="ml-2 tabular-nums font-semibold">
                                {formatBookingAmount(platformCollected)}
                            </span>
                            <span className="ml-2 text-[12px] text-gray-500">
                                {platformCollected + 0.009 < jobTotal
                                    ? 'Downpayment (partial)'
                                    : 'Full on-platform'}
                            </span>
                        </li>
                    ) : null}
                    {receipts.map((r) => (
                        <li
                            key={r.id}
                            className="rounded-md border border-gray-100 bg-gray-50 px-3 py-2 text-[13px]"
                        >
                            <div className="flex flex-wrap items-baseline gap-x-2">
                                <span className="font-medium text-gray-900">
                                    {r.rail === 'bank_to_admin'
                                        ? 'Bank to admin'
                                        : r.rail === 'cash_to_provider'
                                          ? 'Cash to provider'
                                          : 'On platform'}
                                </span>
                                <span className="tabular-nums font-semibold">
                                    {formatBookingAmount(r.amount)}
                                </span>
                                <span className="text-[12px] text-gray-500">
                                    {formatBookingDateTime(r.receivedAt)}
                                </span>
                            </div>
                            {r.reference ? (
                                <p className="mt-0.5 text-[12px] text-gray-600">
                                    Ref: {r.reference}
                                </p>
                            ) : null}
                            {r.allocation ? (
                                <p className="mt-0.5 text-[12px] text-gray-600">
                                    Split: salary {formatBookingAmount(r.allocation.halfSalary)} ·
                                    agreement {formatBookingAmount(r.allocation.agreementFee)} ·
                                    commission{' '}
                                    {formatBookingAmount(r.allocation.halfCommission)}
                                    {r.allocation.other > 0
                                        ? ` · other ${formatBookingAmount(r.allocation.other)}`
                                        : ''}
                                </p>
                            ) : null}
                            {r.note ? (
                                <p className="mt-0.5 text-[12px] text-gray-600">{r.note}</p>
                            ) : null}
                        </li>
                    ))}
                    {platformCollected <= 0 && receipts.length === 0 ? (
                        <li className="text-[13px] text-gray-500">
                            No collections yet. The job total alone is not a payment — record a
                            platform downpayment or bank receipt above.
                        </li>
                    ) : null}
                </ul>
            </div>
        </section>
    );
}
