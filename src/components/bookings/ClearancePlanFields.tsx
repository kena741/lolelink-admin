'use client';

import { useMemo } from 'react';
import {
    suggestRecurringClearance,
    type PaymentPlan,
} from '@/lib/booking-admin-commission';
import { formatBookingAmount } from '@/lib/booking-display';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface ClearancePlanFieldsProps {
    idPrefix: string;
    salary: string;
    paymentPlan: PaymentPlan;
    fromEreft?: boolean;
    companyName?: string | null;
    disabled?: boolean;
    onSalaryChange: (value: string) => void;
    onPaymentPlanChange: (value: PaymentPlan) => void;
}

export function ClearancePlanFields({
    idPrefix,
    salary,
    paymentPlan,
    fromEreft = false,
    companyName,
    disabled = false,
    onSalaryChange,
    onPaymentPlanChange,
}: ClearancePlanFieldsProps) {
    const live = useMemo(() => {
        const providerSalary = Number(salary);
        if (!Number.isFinite(providerSalary) || providerSalary < 0) return null;
        return suggestRecurringClearance({
            providerSalary,
            fromEreft,
            isFirstMonth: true,
            paymentPlan,
        });
    }, [salary, paymentPlan, fromEreft]);

    const agreementPct = live ? Math.round(live.agreementRate * 100) : fromEreft ? 30 : 15;
    const sourceLabel = fromEreft
        ? `Ereft${companyName ? ` · ${companyName}` : ''}`
        : companyName
          ? companyName
          : null;

    return (
        <div className="space-y-3 sm:col-span-2">
            <div className="grid gap-3 sm:grid-cols-2">
                <div>
                    <Label htmlFor={`${idPrefix}-salary`}>Provider salary (ETB)</Label>
                    <Input
                        id={`${idPrefix}-salary`}
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        value={salary}
                        disabled={disabled}
                        onChange={(event) => onSalaryChange(event.target.value)}
                        placeholder="e.g. 15000 — not job total"
                        className="mt-1.5"
                        required
                    />
                </div>
                <div>
                    <Label>Payment plan</Label>
                    <div className="mt-1.5 flex gap-2">
                        {(['half', 'full'] as const).map((option) => (
                            <Button
                                key={option}
                                type="button"
                                variant="outline"
                                aria-pressed={paymentPlan === option}
                                className={cn(
                                    'h-10 flex-1',
                                    paymentPlan === option
                                        ? 'border-gray-900 bg-gray-50 ring-1 ring-gray-900'
                                        : ''
                                )}
                                disabled={disabled}
                                onClick={() => onPaymentPlanChange(option)}
                            >
                                {option === 'half' ? '50%' : '100%'}
                            </Button>
                        ))}
                    </div>
                </div>
            </div>

            {live ? (
                <p className="text-[13px] leading-relaxed text-gray-700">
                    Monthly{' '}
                    <span className="font-semibold tabular-nums text-gray-900">
                        {formatBookingAmount(live.customerMonthly)}
                    </span>
                    <span className="text-gray-500">
                        {' '}
                        (salary + {formatBookingAmount(live.platformFee)} fee)
                    </span>
                    {' · '}
                    agreement{' '}
                    <span className="font-semibold tabular-nums text-gray-900">
                        {formatBookingAmount(live.agreementFee)}
                    </span>
                    <span className="text-gray-500"> ({agreementPct}% of salary)</span>
                    {' · '}
                    first day{' '}
                    <span className="font-semibold tabular-nums text-gray-900">
                        {formatBookingAmount(live.firstDayDue)}
                    </span>
                    {paymentPlan === 'half' ? (
                        <>
                            {' · '}
                            then biweekly{' '}
                            <span className="font-semibold tabular-nums text-gray-900">
                                {formatBookingAmount(live.biweeklyDue)}
                            </span>
                        </>
                    ) : null}
                    {sourceLabel ? (
                        <span className="text-gray-500"> · {sourceLabel}</span>
                    ) : null}
                </p>
            ) : (
                <p className="text-[13px] text-gray-500">
                    Enter salary (not job total) to see monthly and first-day due.
                </p>
            )}
        </div>
    );
}
