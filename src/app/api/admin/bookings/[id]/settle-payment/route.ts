import { NextResponse } from 'next/server';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { requireAdminPermission } from '@/lib/admin-auth';
import { settleHybridBookingPayment } from '@/lib/booking-payment-side-effects';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';

export const runtime = 'nodejs';

type RouteParams = { id: string };

async function getIdFromParams(params: Promise<RouteParams> | RouteParams): Promise<string | null> {
    const resolved = await Promise.resolve(params);
    const id = resolved?.id?.trim();
    return id && id.length > 0 ? id : null;
}

export async function POST(request: Request, context: { params: Promise<RouteParams> }) {
    const auth = await requireAdminPermission(request, 'bookings:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const supabaseAdmin = getSupabaseAdminFromRequest(request);

    try {
        const id = await getIdFromParams(context.params);
        if (!id) {
            return NextResponse.json({ error: 'Invalid booking id' }, { status: 400 });
        }

        const body = (await request.json().catch(() => ({}))) as {
            jobTotal?: number;
            platformCollected?: number;
            cashToProvider?: number;
            commissionPercent?: number;
            commissionAmount?: number;
            completeJob?: boolean;
            replaceExistingPayout?: boolean;
        };

        const result = await settleHybridBookingPayment(supabaseAdmin, id, {
            jobTotal: Number(body.jobTotal),
            platformCollected: Number(body.platformCollected),
            cashToProvider:
                body.cashToProvider == null ? undefined : Number(body.cashToProvider),
            commissionPercent:
                body.commissionPercent == null ? undefined : Number(body.commissionPercent),
            commissionAmount:
                body.commissionAmount == null ? undefined : Number(body.commissionAmount),
            completeJob: body.completeJob === true,
            replaceExistingPayout: body.replaceExistingPayout === true,
        });

        if (!result.ok) {
            return NextResponse.json({ error: result.error }, { status: result.status });
        }

        await logAdminActivity({
            request,
            action: 'update',
            resource_type: 'booking',
            resource_id: id,
            summary: `Settled booking hybrid payment (platform ETB ${result.settlement.platformCollected.toFixed(2)}, wallet ETB ${result.settlement.walletCredit.toFixed(2)})`,
            metadata: {
                settlement: result.settlement,
                payout: result.payout,
                status: result.status,
            },
        });

        return NextResponse.json({
            ok: true,
            settlement: result.settlement,
            payout: result.payout,
            status: result.status,
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
