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

    const sourceLabel = fromEreft
        ? `Ereft${companyName ? ` · ${companyName}` : ''}`
        : companyName
          ? companyName
          : null;

    return (
        <div className="space-y-3 sm:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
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
                        placeholder="What the provider wants"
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
                                className={`h-10 flex-1 ${
                                    paymentPlan === option ? 'border-primary/40 bg-secondary' : ''
                                }`}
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
                <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
                            <span className="text-[11px] font-semibold text-text-secondary">
                                Customer monthly
                            </span>
                            <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                                {formatBookingAmount(live.customerMonthly)}
                            </span>
                        </div>
                        <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
                            <span className="text-[11px] font-semibold text-text-secondary">
                                Platform fee
                            </span>
                            <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                                {formatBookingAmount(live.platformFee)}
                            </span>
                        </div>
                        <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
                            <span className="text-[11px] font-semibold text-text-secondary">
                                Agreement fee (first month)
                            </span>
                            <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                                {formatBookingAmount(live.agreementFee)}
                            </span>
                        </div>
                        <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
                            <span className="text-[11px] font-semibold text-text-secondary">
                                First day due
                            </span>
                            <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                                {formatBookingAmount(live.firstDayDue)}
                            </span>
                        </div>
                        {paymentPlan === 'half' ? (
                            <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
                                <span className="text-[11px] font-semibold text-text-secondary">
                                    Then biweekly
                                </span>
                                <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                                    {formatBookingAmount(live.biweeklyDue)}
                                </span>
                            </div>
                        ) : null}
                        {sourceLabel ? (
                            <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
                                <span className="text-[11px] font-semibold text-text-secondary">
                                    Source
                                </span>
                                <span className="text-[13px] font-semibold text-text-primary">
                                    {sourceLabel}
                                </span>
                            </div>
                        ) : null}
                    </div>
                </div>
            ) : (
                <p className="text-[13px] text-text-secondary">
                    Enter salary to see customer monthly and first-day due.
                </p>
            )}
        </div>
    );
}
