'use client';

import { useState } from 'react';
import { Check, Loader2, RotateCcw } from 'lucide-react';
import { adminFetch } from '@/lib/admin-api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface BookingCommissionFieldProps {
    actorPath: string;
    bookingId: string;
    adminCommission: number | null;
    suggestedCommission: number;
    onSaved?: (value: number | null) => void;
}

export function BookingCommissionField({
    actorPath,
    bookingId,
    adminCommission,
    suggestedCommission,
    onSaved,
}: BookingCommissionFieldProps) {
    const initial =
        adminCommission !== null && Number.isFinite(adminCommission)
            ? String(adminCommission)
            : String(suggestedCommission);
    const [value, setValue] = useState(initial);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save(next: number) {
        setSaving(true);
        setError(null);
        try {
            const res = await adminFetch(actorPath, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_id: bookingId,
                    adminCommission: next,
                }),
            });
            const payload = (await res.json().catch(() => null)) as {
                data?: { adminCommission?: number | null };
                error?: string;
                detail?: string;
            } | null;
            if (!res.ok) throw new Error(payload?.error || payload?.detail || 'Failed to save commission');
            const saved =
                payload?.data?.adminCommission === null ||
                payload?.data?.adminCommission === undefined
                    ? next
                    : Number(payload.data.adminCommission);
            setValue(String(saved));
            onSaved?.(saved);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Save failed');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="flex min-w-[140px] flex-col gap-1">
            <div className="flex items-center gap-1">
                <Input
                    type="number"
                    min={0}
                    step="1"
                    className="h-8 w-[88px]"
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    disabled={saving}
                />
                <Button
                    type="button"
                    variant="outline"
                    className="h-8 w-8 p-0"
                    disabled={saving}
                    title="Save commission"
                    onClick={() => {
                        const parsed = Number(value);
                        if (!Number.isFinite(parsed) || parsed < 0) {
                            setError('Enter a valid amount');
                            return;
                        }
                        void save(parsed);
                    }}
                >
                    {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                        <Check className="h-4 w-4" />
                    )}
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    className="h-8 w-8 p-0"
                    disabled={saving}
                    title="Apply suggested"
                    onClick={() => {
                        setValue(String(suggestedCommission));
                        void save(suggestedCommission);
                    }}
                >
                    <RotateCcw className="h-4 w-4" />
                </Button>
            </div>
            <p className="text-[12px] text-secondary">Suggested {suggestedCommission} ETB</p>
            {error ? <p className="text-[12px] text-accent-error">{error}</p> : null}
        </div>
    );
}
