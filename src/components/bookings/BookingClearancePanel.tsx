'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { ClearancePlanFields } from '@/components/bookings/ClearancePlanFields';
import { adminFetch } from '@/lib/admin-api';
import {
    suggestRecurringClearance,
    type ClearanceMeta,
    type PaymentPlan,
    type RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import { Button } from '@/components/ui/button';

function initialSalary(
    clearanceMeta: ClearanceMeta | null,
    clearanceSuggestion: RecurringClearanceSuggestion | null
): string {
    if (clearanceMeta?.providerSalary != null && clearanceMeta.providerSalary > 0) {
        return String(clearanceMeta.providerSalary);
    }
    // Suggestion is fee/monthly only — derive salary when possible.
    if (
        clearanceSuggestion &&
        clearanceSuggestion.customerMonthly > clearanceSuggestion.platformFee
    ) {
        return String(
            Math.round(
                (clearanceSuggestion.customerMonthly - clearanceSuggestion.platformFee) * 100
            ) / 100
        );
    }
    return '';
}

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
    const [salary, setSalary] = useState(() => initialSalary(clearanceMeta, clearanceSuggestion));
    const [plan, setPlan] = useState<PaymentPlan>(clearanceMeta?.paymentPlan ?? 'half');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const resolvedEreft = clearanceMeta?.fromEreft ?? fromEreft;

    useEffect(() => {
        setSalary(initialSalary(clearanceMeta, clearanceSuggestion));
        setPlan(clearanceMeta?.paymentPlan ?? 'half');
        setError(null);
    }, [bookingId, clearanceMeta, clearanceSuggestion]);

    const live = useMemo(() => {
        const providerSalary = Number(salary);
        if (!Number.isFinite(providerSalary) || providerSalary < 0) return null;
        return suggestRecurringClearance({
            providerSalary,
            fromEreft: resolvedEreft,
            isFirstMonth: true,
            paymentPlan: plan,
        });
    }, [salary, plan, resolvedEreft]);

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
        <div className="space-y-3">
            <ClearancePlanFields
                idPrefix={`clearance-${bookingId}`}
                salary={salary}
                paymentPlan={plan}
                fromEreft={resolvedEreft}
                companyName={companyName}
                disabled={readOnly || saving}
                onSalaryChange={setSalary}
                onPaymentPlanChange={setPlan}
            />
            {!readOnly ? (
                <div className="flex flex-wrap items-center gap-3">
                    <Button
                        type="button"
                        className="h-10"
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
                    {clearanceMeta ? (
                        <p className="text-[12px] text-gray-500">Saved</p>
                    ) : null}
                </div>
            ) : null}
            {error ? <p className="text-[13px] text-red-600">{error}</p> : null}
        </div>
    );
}
