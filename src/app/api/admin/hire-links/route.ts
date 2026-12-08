import { NextResponse } from 'next/server';
import { hasPermission } from '@/lib/admin-permissions';
import { requireAdminSession } from '@/lib/admin-auth';
import { buildHireLinks, CURRENT_HIRE_STATUSES } from '@/lib/current-hire';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';

export const runtime = 'nodejs';

function providerLabel(row: Record<string, unknown>): string {
    const first = typeof row.firstName === 'string' ? row.firstName : '';
    const last = typeof row.lastName === 'string' ? row.lastName : '';
    const name = typeof row.name === 'string' ? row.name : '';
    return [first, last].filter(Boolean).join(' ').trim() || name.trim() || 'Provider';
}

function customerLabel(row: {
    firstName?: string | null;
    lastName?: string | null;
    customer_id?: string | null;
}): string {
    return [row.firstName, row.lastName].filter(Boolean).join(' ').trim() || 'Customer';
}

export async function GET(request: Request) {
    const auth = await requireAdminSession(request);
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const permissions = auth.context.permissions;
    if (
        !hasPermission(permissions, 'bookings:read') &&
        !hasPermission(permissions, 'customers:read') &&
        !hasPermission(permissions, 'providers:read')
    ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    try {
        const admin = getSupabaseAdminFromRequest(request);
        const { data, error } = await admin
            .from('booked_service')
            .select(
                'id, status, customer_id, provider_id, firstName, lastName, createdAt, is_archived'
            )
            .in('status', [...CURRENT_HIRE_STATUSES])
            .or('is_archived.is.null,is_archived.eq.false')
            .order('createdAt', { ascending: false });

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        const rows = (data ?? []) as Array<{
            id: string;
            status: string | null;
            customer_id: string | null;
            provider_id: string | null;
            firstName: string | null;
            lastName: string | null;
            createdAt: string | null;
            is_archived: boolean | null;
        }>;

        const providerIds = [
            ...new Set(rows.map((row) => (row.provider_id ?? '').trim()).filter(Boolean)),
        ];
        const providerNameById: Record<string, string> = {};
        if (providerIds.length > 0) {
            const { data: providers } = await admin
                .from('provider')
                .select('id, firstName, lastName, name')
                .in('id', providerIds);
            for (const provider of (providers ?? []) as Record<string, unknown>[]) {
                const id = typeof provider.id === 'string' ? provider.id : '';
                if (!id) continue;
                providerNameById[id] = providerLabel(provider);
            }
        }

        const links = buildHireLinks({
            rows: rows.map((row) => ({
                id: row.id,
                status: row.status,
                customer_id: row.customer_id,
                provider_id: row.provider_id,
                createdAt: row.createdAt,
                customerName: customerLabel(row),
                providerName: providerNameById[(row.provider_id ?? '').trim()] || 'Provider',
            })),
        });

        return NextResponse.json(links);
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to load hire links';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
