import { NextResponse } from 'next/server';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { requireAdminPermission } from '@/lib/admin-auth';
import { parseClearanceMeta } from '@/lib/booking-admin-commission';
import {
    CYCLE_REMINDER_OFFSETS,
    reminderLabel,
    type CycleReminderLog,
} from '@/lib/cycle-reminders';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';

export const runtime = 'nodejs';

interface SendBody {
    kind?: 'payment_due' | 'cycle_end';
    offsetDays?: number;
    dueAt?: string;
    channel?: 'sms' | 'push' | 'both';
    audience?: 'customer' | 'provider' | 'both';
    amount?: number;
    label?: string;
}

async function forwardNotify(
    request: Request,
    payload: Record<string, unknown>
): Promise<unknown> {
    const url = new URL('/api/admin/push/notify', request.url);
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            cookie: request.headers.get('cookie') ?? '',
            'x-supabase-env': request.headers.get('x-supabase-env') ?? '',
        },
        body: JSON.stringify(payload),
    });
    return response.json().catch(() => ({ ok: false, error: `notify failed (${response.status})` }));
}

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'notifications:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const bookingId = id.trim();
    if (!bookingId) {
        return NextResponse.json({ error: 'Booking id is required' }, { status: 400 });
    }

    try {
        const body = (await request.json()) as SendBody;
        const kind = body.kind === 'payment_due' ? 'payment_due' : 'cycle_end';
        const channel = body.channel === 'sms' || body.channel === 'push' ? body.channel : 'both';
        const audience =
            body.audience === 'provider' || body.audience === 'customer' ? body.audience : 'both';

        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        const { data: booking, error } = await supabaseAdmin
            .from('booked_service')
            .select(
                'id, serviceName, provider_id, customer_id, currentPeriodEnd, cycleReminderLog, clearanceMeta'
            )
            .eq('id', bookingId)
            .maybeSingle();

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }
        if (!booking) {
            return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
        }

        const serviceName =
            typeof booking.serviceName === 'string' && booking.serviceName
                ? booking.serviceName
                : 'your service';

        let title = 'Recurring booking reminder';
        let text = '';
        let logKey = '';
        let offsetDays: number | null = null;

        if (kind === 'cycle_end') {
            offsetDays = Number(body.offsetDays);
            if (!(CYCLE_REMINDER_OFFSETS as readonly number[]).includes(offsetDays)) {
                return NextResponse.json(
                    { error: `offsetDays must be one of: ${CYCLE_REMINDER_OFFSETS.join(', ')}` },
                    { status: 400 }
                );
            }
            const periodEnd =
                typeof booking.currentPeriodEnd === 'string' ? booking.currentPeriodEnd : '';
            title = 'Cycle renewal reminder';
            text = `${reminderLabel(offsetDays)}: ${serviceName} renews${
                periodEnd ? ` on ${periodEnd.slice(0, 10)}` : ''
            }.`;
            logKey = `cycle_end:${offsetDays}`;
        } else {
            const dueAt = (body.dueAt ?? '').trim();
            if (!dueAt || !Number.isFinite(Date.parse(dueAt))) {
                return NextResponse.json({ error: 'dueAt is required for payment_due' }, { status: 400 });
            }
            const amount =
                typeof body.amount === 'number' && Number.isFinite(body.amount)
                    ? body.amount
                    : null;
            const label = (body.label ?? 'Payment due').trim();
            title = 'Payment due reminder';
            text = `${label} for ${serviceName} on ${dueAt.slice(0, 10)}${
                amount != null ? ` · ${amount} ETB` : ''
            }.`;
            logKey = `payment_due:${dueAt.slice(0, 10)}`;
        }

        const results: Record<string, unknown> = {};
        if (
            (audience === 'customer' || audience === 'both') &&
            typeof booking.customer_id === 'string' &&
            booking.customer_id
        ) {
            results.customer = await forwardNotify(request, {
                audience: 'customer',
                customerId: booking.customer_id,
                event: 'custom',
                channel,
                title,
                body: text,
                route: `/bookings/${bookingId}`,
                type: 'general',
            });
        }
        if (
            (audience === 'provider' || audience === 'both') &&
            typeof booking.provider_id === 'string' &&
            booking.provider_id
        ) {
            results.provider = await forwardNotify(request, {
                audience: 'provider',
                providerId: booking.provider_id,
                event: 'custom',
                channel,
                title,
                body: text,
                route: `/bookings/${bookingId}`,
                type: 'general',
            });
        }

        const entry: {
            sentAt: string;
            channel: 'sms' | 'push' | 'both';
            adminId: string | null;
        } = {
            sentAt: new Date().toISOString(),
            channel,
            adminId: auth.context.adminId,
        };

        if (kind === 'cycle_end' && offsetDays !== null) {
            const prevLog =
                booking.cycleReminderLog && typeof booking.cycleReminderLog === 'object'
                    ? (booking.cycleReminderLog as CycleReminderLog)
                    : {};
            const nextLog: CycleReminderLog = {
                ...prevLog,
                [String(offsetDays)]: entry,
            };
            const { error: updateError } = await supabaseAdmin
                .from('booked_service')
                .update({ cycleReminderLog: nextLog })
                .eq('id', bookingId);
            if (updateError) {
                return NextResponse.json({ error: updateError.message }, { status: 500 });
            }
        } else {
            const clearance = parseClearanceMeta(booking.clearanceMeta);
            if (!clearance) {
                return NextResponse.json(
                    { error: 'Booking has no clearanceMeta for payment reminder log' },
                    { status: 400 }
                );
            }
            const nextMeta = {
                ...clearance,
                reminderLog: {
                    ...(clearance.reminderLog ?? {}),
                    [logKey]: entry,
                },
            };
            const { error: updateError } = await supabaseAdmin
                .from('booked_service')
                .update({ clearanceMeta: nextMeta })
                .eq('id', bookingId);
            if (updateError) {
                return NextResponse.json({ error: updateError.message }, { status: 500 });
            }
        }

        await logAdminActivity({
            request,
            action: 'booking.reminder.send',
            resource_type: 'booked_service',
            resource_id: bookingId,
            summary: `Sent ${kind} reminder for booking ${bookingId}`,
            metadata: { bookingId, kind, channel, audience, logKey, offsetDays },
        });

        return NextResponse.json({ ok: true, logKey, results });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to send cycle reminder';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
