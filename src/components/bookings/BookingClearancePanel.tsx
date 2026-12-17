'use client';

import { useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { ClearancePlanFields } from '@/components/bookings/ClearancePlanFields';
import { adminFetch } from '@/lib/admin-api';
import { readFetchError } from '@/lib/gcp-api-error';
import {
    suggestRecurringClearance,
    type ClearanceMeta,
    type PaymentPlan,
    type RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import { Button } from '@/components/ui/button';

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
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const resolvedEreft = clearanceMeta?.fromEreft ?? fromEreft;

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
        setSaved(false);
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
            // Backend errors arrive as { message, details } as well as { error }.
            if (!res.ok) throw new Error(await readFetchError(res));
            const payload = (await res.json().catch(() => null)) as {
                data?: { clearanceMeta?: ClearanceMeta | null; adminCommission?: number | null };
            } | null;
            if (payload?.data?.clearanceMeta) {
                setSaved(true);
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
                onSalaryChange={(value) => {
                    setSaved(false);
                    setSalary(value);
                }}
                onPaymentPlanChange={(value) => {
                    setSaved(false);
                    setPlan(value);
                }}
            />
            {!readOnly ? (
                <div className="flex items-center gap-3">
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
                    {saved ? (
                        <span className="text-[12px] font-semibold text-primary">Saved</span>
                    ) : null}
                </div>
            ) : null}
            {error ? <p className="text-[13px] text-destructive">{error}</p> : null}
        </div>
    );
}
