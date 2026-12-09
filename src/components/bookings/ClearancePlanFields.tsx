'use client';

import { useMemo } from 'react';
import {
    suggestRecurringClearance,
    type PaymentPlan,
} from '@/lib/booking-admin-commission';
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
                                    paymentPlan === option ? 'border-strong bg-subtle' : ''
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
                <p className="text-[13px] leading-relaxed text-secondary">
                    Customer monthly <span className="font-semibold text-primary">{live.customerMonthly}</span>
                    {' · '}
                    fee <span className="font-semibold text-primary">{live.platformFee}</span>
                    {' · '}
                    agreement <span className="font-semibold text-primary">{live.agreementFee}</span>
                    {' · '}
                    first day <span className="font-semibold text-primary">{live.firstDayDue}</span>
                    {paymentPlan === 'half' ? (
                        <>
                            {' · '}
                            then biweekly <span className="font-semibold text-primary">{live.biweeklyDue}</span>
                        </>
                    ) : null}
                    {sourceLabel ? (
                        <>
                            {' · '}
                            <span className="font-medium text-primary">{sourceLabel}</span>
                        </>
                    ) : null}
                    <span className="text-secondary"> ETB</span>
                </p>
            ) : (
                <p className="text-[13px] text-secondary">Enter salary to see customer monthly and first-day due.</p>
            )}
        </div>
    );
}
