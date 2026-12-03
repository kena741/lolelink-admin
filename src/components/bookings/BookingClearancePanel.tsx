'use client';

import { useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { adminFetch } from '@/lib/admin-api';
import {
    suggestRecurringClearance,
    type ClearanceMeta,
    type PaymentPlan,
    type RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface BookingClearancePanelProps {
    actorPath: string;
    bookingId: string;
    fromEreft: boolean;
    companyName?: string | null;
    clearanceMeta: ClearanceMeta | null;
    clearanceSuggestion: RecurringClearanceSuggestion | null;
    readOnly?: boolean;
    onSaved?: (meta: ClearanceMeta, adminCommission: number | null) => void;
}

export function BookingClearancePanel({
    actorPath,
    bookingId,
    fromEreft,
    companyName,
    clearanceMeta,
    clearanceSuggestion,
    readOnly = false,
    onSaved,
}: BookingClearancePanelProps) {
    const [salary, setSalary] = useState(
        String(clearanceMeta?.providerSalary ?? clearanceSuggestion?.customerMonthly ?? '')
    );
    const [plan, setPlan] = useState<PaymentPlan>(clearanceMeta?.paymentPlan ?? 'half');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const live = useMemo(() => {
        const providerSalary = Number(salary);
        if (!Number.isFinite(providerSalary) || providerSalary < 0) return null;
        return suggestRecurringClearance({
            providerSalary,
            fromEreft: clearanceMeta?.fromEreft ?? fromEreft,
            isFirstMonth: true,
            paymentPlan: plan,
        });
    }, [salary, plan, fromEreft, clearanceMeta?.fromEreft]);

    async function save() {
        if (readOnly || !live) return;
        setSaving(true);
        setError(null);
        try {
            const res = await adminFetch(actorPath, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_id: bookingId,
                    clearanceMeta: {
                        providerSalary: Number(salary),
                        paymentPlan: plan,
                        fromEreft: clearanceMeta?.fromEreft ?? fromEreft,
                    },
                }),
            });
            const payload = (await res.json().catch(() => null)) as {
                data?: { clearanceMeta?: ClearanceMeta | null; adminCommission?: number | null };
                error?: string;
            } | null;
            if (!res.ok) throw new Error(payload?.error || 'Failed to save clearance');
            if (payload?.data?.clearanceMeta) {
                onSaved?.(
                    payload.data.clearanceMeta,
                    payload.data.adminCommission ?? payload.data.clearanceMeta.platformFee
                );
            }
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Save failed');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="space-y-3 rounded-md border border-subtle p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-semibold text-primary">Clearance</p>
                {(clearanceMeta?.fromEreft ?? fromEreft) ? (
                    <span className="rounded-full bg-accent-info-bg px-2 py-0.5 text-[12px] font-semibold text-accent-info">
                        Ereft{companyName ? ` · ${companyName}` : ''}
                    </span>
                ) : (
                    <span className="rounded-full bg-subtle px-2 py-0.5 text-[12px] font-semibold text-secondary">
                        Other source{companyName ? ` · ${companyName}` : ''}
                    </span>
                )}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
                <div>
                    <Label htmlFor={`salary-${bookingId}`}>Provider salary</Label>
                    <Input
                        id={`salary-${bookingId}`}
                        type="number"
                        min={0}
                        className="mt-1 h-10"
                        value={salary}
                        disabled={readOnly || saving}
                        onChange={(event) => setSalary(event.target.value)}
                    />
                </div>
                <div>
                    <Label>Payment plan</Label>
                    <div className="mt-1 flex gap-2">
                        {(['half', 'full'] as const).map((option) => (
                            <Button
                                key={option}
                                type="button"
                                variant="outline"
                                className={`h-10 flex-1 ${plan === option ? 'border-strong bg-subtle' : ''}`}
                                disabled={readOnly || saving}
                                onClick={() => setPlan(option)}
                            >
                                {option === 'half' ? '50%' : '100%'}
                            </Button>
                        ))}
                    </div>
                </div>
                <div className="flex items-end">
                    {!readOnly ? (
                        <Button
                            type="button"
                            className="h-10 w-full"
                            disabled={saving || !live}
                            onClick={() => void save()}
                        >
                            {saving ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <>
                                    <Save className="mr-2 h-4 w-4" />
                                    Save clearance
                                </>
                            )}
                        </Button>
                    ) : null}
                </div>
            </div>

            {live ? (
                <dl className="grid gap-2 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                        <dt className="text-secondary">Customer monthly</dt>
                        <dd className="font-semibold text-primary">{live.customerMonthly} ETB</dd>
                    </div>
                    <div>
                        <dt className="text-secondary">Platform fee</dt>
                        <dd className="font-semibold text-primary">{live.platformFee} ETB</dd>
                    </div>
                    <div>
                        <dt className="text-secondary">
                            Agreement ({Math.round(live.agreementRate * 100)}%)
                        </dt>
                        <dd className="font-semibold text-primary">{live.agreementFee} ETB</dd>
                    </div>
                    <div>
                        <dt className="text-secondary">First day due</dt>
                        <dd className="font-semibold text-primary">{live.firstDayDue} ETB</dd>
                    </div>
                    <div>
                        <dt className="text-secondary">First month total</dt>
                        <dd className="font-semibold text-primary">{live.firstMonthTotal} ETB</dd>
                    </div>
                    <div>
                        <dt className="text-secondary">
                            {plan === 'half' ? 'Biweekly' : 'Month start'}
                        </dt>
                        <dd className="font-semibold text-primary">
                            {plan === 'half' ? live.biweeklyDue : live.monthStartDue} ETB
                        </dd>
                    </div>
                </dl>
            ) : (
                <p className="text-[13px] text-secondary">Enter provider salary to calculate.</p>
            )}
            {error ? <p className="text-[13px] text-accent-error">{error}</p> : null}
        </div>
    );
}
