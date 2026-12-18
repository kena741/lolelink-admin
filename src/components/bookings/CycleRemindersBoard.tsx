'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Megaphone, RefreshCw } from 'lucide-react';
import { adminFetch } from '@/lib/admin-api';
import { formatAdminDateTimeUtc } from '@/lib/admin-datetime';
import type { AdminNotifyChannel, AdminNotifyDraft } from '@/lib/admin-notify';
import { createAdminNotifyDraft } from '@/lib/admin-notify';
import { Button } from '@/components/ui/button';

interface ReminderRow {
    bookingId: string;
    kind: 'payment_due' | 'cycle_end';
    serviceName: string;
    customerName: string;
    dueAt: string | null;
    amount: number | null;
    label: string;
    daysLeft: number | null;
    activeMilestone: number | null;
    logEntry: { sentAt?: string; channel?: string } | null;
    logKey: string;
    paymentPlan?: 'half' | 'full' | null;
}

export interface ReminderNotifyCompose {
    draft: AdminNotifyDraft;
    route: string;
}

interface CycleRemindersBoardProps {
    providerId?: string;
    customerId?: string;
    onComposeNotification?: (compose: ReminderNotifyCompose) => void;
}

function reminderNotifyCompose(row: ReminderRow): ReminderNotifyCompose {
    const due = row.dueAt ? row.dueAt.slice(0, 10) : '';
    const service = row.serviceName || 'your service';
    if (row.kind === 'payment_due') {
        const amount =
            row.amount != null && Number.isFinite(row.amount) ? ` · ${row.amount} ETB` : '';
        return {
            draft: createAdminNotifyDraft(
                {
                    title: 'Payment due reminder',
                    body: `${row.label} for ${service}${due ? ` on ${due}` : ''}${amount}.`,
                },
                'both' satisfies AdminNotifyChannel
            ),
            route: `/bookings/${row.bookingId}`,
        };
    }
    return {
        draft: createAdminNotifyDraft(
            {
                title: 'Cycle renewal reminder',
                body: `${row.label}: ${service}${due ? ` renews on ${due}` : ''}.`,
            },
            'both' satisfies AdminNotifyChannel
        ),
        route: `/bookings/${row.bookingId}`,
    };
}

export function CycleRemindersBoard({
    providerId,
    customerId,
    onComposeNotification,
}: CycleRemindersBoardProps) {
    const [rows, setRows] = useState<ReminderRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [sendingId, setSendingId] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const params = new URLSearchParams();
            if (providerId) params.set('providerId', providerId);
            if (customerId) params.set('customerId', customerId);
            const res = await adminFetch(
                `/api/admin/bookings/cycle-reminders?${params.toString()}`
            );
            const payload = (await res.json().catch(() => null)) as {
                data?: ReminderRow[];
                error?: string;
                message?: string;
            } | null;
            if (!res.ok) {
                // Backend matches /bookings/cycle-reminders against /bookings/{booking_id} (422 UUID error)
                // until the static route is registered before the dynamic one.
                if (res.status === 422 || res.status === 404 || res.status === 405) {
                    throw new Error(
                        'Reminders are not available yet: the backend must register GET /admin/bookings/cycle-reminders before /admin/bookings/{booking_id}.'
                    );
                }
                throw new Error(payload?.error || payload?.message || 'Failed to load reminders');
            }
            setRows(payload?.data ?? []);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to load reminders');
        } finally {
            setLoading(false);
        }
    }, [providerId, customerId]);

    useEffect(() => {
        void load();
    }, [load]);

    async function send(row: ReminderRow, channel: 'sms' | 'push' | 'both') {
        setSendingId(`${row.logKey}:${channel}`);
        setError(null);
        try {
            const res = await adminFetch(
                `/api/admin/bookings/${row.bookingId}/cycle-reminders/send`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        kind: row.kind,
                        channel,
                        offsetDays: row.activeMilestone ?? undefined,
                        dueAt: row.dueAt ?? undefined,
                        amount: row.amount ?? undefined,
                        label: row.label,
                    }),
                }
            );
            const payload = (await res.json().catch(() => null)) as {
                error?: string;
                message?: string;
            } | null;
            if (!res.ok) throw new Error(payload?.error || payload?.message || 'Send failed');
            await load();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Send failed');
        } finally {
            setSendingId(null);
        }
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[20px] font-bold leading-[1.2] text-primary">
                            Reminders
                        </h3>
                        <span
                            title="Backend routes /api/v1/admin/bookings/cycle-reminders and /{id}/cycle-reminders/send are not implemented yet — loading and sending will fail."
                            className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                        >
                            API pending
                        </span>
                    </div>
                    <p className="text-[14px] text-secondary">
                        Payment dues (50%/100% schedule) and cycle-end milestones. Manual send only.
                        {onComposeNotification
                            ? ' Use Notify to open the Notifications tab with a draft.'
                            : null}
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    onClick={() => void load()}
                    disabled={loading}
                >
                    {loading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                        <RefreshCw className="h-4 w-4" />
                    )}
                </Button>
            </div>

            {error ? <p className="text-[14px] text-accent-error">{error}</p> : null}

            {loading && rows.length === 0 ? (
                <p className="text-[14px] text-secondary">Loading…</p>
            ) : rows.length === 0 ? (
                <p className="text-[14px] text-secondary">
                    No upcoming payment or cycle reminders. Set clearance on a booking first.
                </p>
            ) : (
                <div className="overflow-x-auto rounded-md border border-subtle">
                    <table className="min-w-full text-left text-[14px]">
                        <thead className="bg-subtle text-[13px] font-semibold text-secondary">
                            <tr>
                                <th className="px-3 py-2">Kind</th>
                                <th className="px-3 py-2">Service</th>
                                <th className="px-3 py-2">Customer</th>
                                <th className="px-3 py-2">Due</th>
                                <th className="px-3 py-2">Amount</th>
                                <th className="px-3 py-2">Label</th>
                                <th className="px-3 py-2">Last sent</th>
                                <th className="px-3 py-2">Send</th>
                                {onComposeNotification ? (
                                    <th className="px-3 py-2">Notify</th>
                                ) : null}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={`${row.bookingId}:${row.logKey}`} className="border-t border-subtle">
                                    <td className="px-3 py-2">
                                        <span className="rounded-full bg-subtle px-2 py-0.5 text-[12px] font-semibold">
                                            {row.kind === 'payment_due' ? 'Payment' : 'Cycle'}
                                        </span>
                                    </td>
                                    <td className="px-3 py-2">{row.serviceName || '—'}</td>
                                    <td className="px-3 py-2">{row.customerName}</td>
                                    <td className="px-3 py-2">
                                        {row.dueAt ? formatAdminDateTimeUtc(row.dueAt) : '—'}
                                        {typeof row.daysLeft === 'number' ? (
                                            <span className="ml-1 text-secondary">
                                                ({row.daysLeft}d)
                                            </span>
                                        ) : null}
                                    </td>
                                    <td className="px-3 py-2 tabular-nums">
                                        {row.amount != null ? `${row.amount} ETB` : '—'}
                                    </td>
                                    <td className="px-3 py-2">{row.label}</td>
                                    <td className="px-3 py-2 text-secondary">
                                        {row.logEntry?.sentAt
                                            ? `${formatAdminDateTimeUtc(row.logEntry.sentAt)} · ${row.logEntry.channel ?? ''}`
                                            : 'Not sent'}
                                    </td>
                                    <td className="px-3 py-2">
                                        <div className="flex flex-wrap gap-1">
                                            {(['sms', 'push', 'both'] as const).map((channel) => {
                                                const busy =
                                                    sendingId === `${row.logKey}:${channel}`;
                                                const disabled =
                                                    busy ||
                                                    (row.kind === 'cycle_end' &&
                                                        row.activeMilestone === null);
                                                return (
                                                    <Button
                                                        key={channel}
                                                        type="button"
                                                        variant="outline"
                                                        className="h-8 px-2 text-[12px]"
                                                        disabled={disabled}
                                                        onClick={() => void send(row, channel)}
                                                    >
                                                        {busy ? (
                                                            <Loader2 className="h-3 w-3 animate-spin" />
                                                        ) : (
                                                            channel.toUpperCase()
                                                        )}
                                                    </Button>
                                                );
                                            })}
                                        </div>
                                    </td>
                                    {onComposeNotification ? (
                                        <td className="px-3 py-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="h-8 gap-1 px-2 text-[12px]"
                                                onClick={() =>
                                                    onComposeNotification(reminderNotifyCompose(row))
                                                }
                                            >
                                                <Megaphone className="h-3.5 w-3.5" />
                                                Notify
                                            </Button>
                                        </td>
                                    ) : null}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
