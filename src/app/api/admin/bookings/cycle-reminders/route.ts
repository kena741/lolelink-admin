import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin-auth';
import {
    buildPaymentDueSchedule,
    parseClearanceMeta,
} from '@/lib/booking-admin-commission';
import {
    activeReminderOffset,
    daysUntilPeriodEnd,
    reminderLabel,
} from '@/lib/cycle-reminders';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';

export const runtime = 'nodejs';

export async function GET(request: Request) {
    const auth = await requireAdminPermission(request, 'bookings:read');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const url = new URL(request.url);
    const providerId = (url.searchParams.get('providerId') ?? '').trim();
    const customerId = (url.searchParams.get('customerId') ?? '').trim();

    try {
        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        let query = supabaseAdmin
            .from('booked_service')
            .select(
                'id, serviceName, provider_id, customer_id, firstName, lastName, bookingDate, currentPeriodStart, currentPeriodEnd, nextCycleDue, cycleReminderLog, clearanceMeta'
            )
            .or('is_archived.is.null,is_archived.eq.false')
            .order('currentPeriodEnd', { ascending: true, nullsFirst: false });

        if (providerId) query = query.eq('provider_id', providerId);
        if (customerId) query = query.eq('customer_id', customerId);

        const { data, error } = await query;
        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        const now = Date.now();
        const horizonMs = now + 21 * 86_400_000;
        const rows: Array<Record<string, unknown>> = [];

        for (const row of data ?? []) {
            const customerName = [row.firstName, row.lastName].filter(Boolean).join(' ').trim();
            const periodEnd =
                typeof row.currentPeriodEnd === 'string' ? row.currentPeriodEnd : '';
            const periodStart =
                (typeof row.currentPeriodStart === 'string' && row.currentPeriodStart) ||
                (typeof row.bookingDate === 'string' && row.bookingDate) ||
                '';
            const clearance = parseClearanceMeta(row.clearanceMeta);
            const paymentLog = clearance?.reminderLog ?? {};
            const cycleLog =
                row.cycleReminderLog && typeof row.cycleReminderLog === 'object'
                    ? (row.cycleReminderLog as Record<string, { sentAt?: string; channel?: string }>)
                    : {};

            if (clearance && periodStart) {
                const dues = buildPaymentDueSchedule({
                    providerSalary: clearance.providerSalary,
                    fromEreft: clearance.fromEreft,
                    paymentPlan: clearance.paymentPlan,
                    periodStart,
                    periodEnd: periodEnd || null,
                    horizonDays: 45,
                });
                for (const due of dues) {
                    const dueMs = Date.parse(due.dueAt);
                    if (!Number.isFinite(dueMs)) continue;
                    if (dueMs < now - 2 * 86_400_000 || dueMs > horizonMs) continue;
                    const logKey = `payment_due:${due.dueAt.slice(0, 10)}`;
                    rows.push({
                        bookingId: row.id,
                        kind: 'payment_due',
                        serviceName: row.serviceName ?? '',
                        providerId: row.provider_id,
                        customerId: row.customer_id,
                        customerName: customerName || 'Customer',
                        dueAt: due.dueAt,
                        amount: due.amount,
                        label: due.label,
                        daysLeft: Math.round((dueMs - now) / 86_400_000),
                        activeMilestone: null,
                        logEntry: paymentLog[logKey] ?? null,
                        logKey,
                        paymentPlan: clearance.paymentPlan,
                    });
                }
            }

            if (periodEnd) {
                const daysLeft = daysUntilPeriodEnd(periodEnd);
                const activeMilestone = activeReminderOffset(daysLeft);
                if (
                    activeMilestone !== null ||
                    (typeof daysLeft === 'number' && daysLeft >= 0 && daysLeft <= 15)
                ) {
                    const logKey =
                        activeMilestone === null
                            ? `cycle_end:${daysLeft}`
                            : `cycle_end:${activeMilestone}`;
                    rows.push({
                        bookingId: row.id,
                        kind: 'cycle_end',
                        serviceName: row.serviceName ?? '',
                        providerId: row.provider_id,
                        customerId: row.customer_id,
                        customerName: customerName || 'Customer',
                        dueAt: periodEnd,
                        amount: null,
                        label:
                            activeMilestone === null
                                ? `${daysLeft} days to cycle end`
                                : reminderLabel(activeMilestone),
                        daysLeft,
                        activeMilestone,
                        logEntry:
                            activeMilestone === null
                                ? null
                                : cycleLog[String(activeMilestone)] ?? null,
                        logKey,
                        paymentPlan: clearance?.paymentPlan ?? null,
                    });
                }
            }
        }

        rows.sort((a, b) => {
            const aDue = Date.parse(String(a.dueAt ?? '')) || 0;
            const bDue = Date.parse(String(b.dueAt ?? '')) || 0;
            return aDue - bDue;
        });

        return NextResponse.json({ data: rows });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to list cycle reminders';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
