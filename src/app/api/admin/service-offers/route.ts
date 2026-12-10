import { NextResponse } from 'next/server';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import { requireAdminPermission } from '@/lib/admin-auth';

export const runtime = 'nodejs';

function displayName(row: Record<string, unknown> | undefined, firstKeys: string[], lastKeys: string[]): string {
    if (!row) return '';
    const first = firstKeys.map((k) => row[k]).find((v) => typeof v === 'string' && v.trim());
    const last = lastKeys.map((k) => row[k]).find((v) => typeof v === 'string' && v.trim());
    return [first, last]
        .filter((part): part is string => typeof part === 'string' && Boolean(part.trim()))
        .join(' ')
        .trim();
}

/** Pending Service Offers for Looking (awaiting provider). */
export async function GET(request: Request) {
    const auth = await requireAdminPermission(request, 'bookings:read');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    try {
        const url = new URL(request.url);
        const status = (url.searchParams.get('status') || 'pending').trim().toLowerCase();

        let query = supabaseAdmin
            .from('service_offer')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200);
        if (status !== 'all') {
            query = query.eq('status', status);
        }

        const { data, error } = await query;
        if (error)
            return NextResponse.json({ error: error.message || 'Failed to fetch service offers' }, { status: 500 });

        const rows = (data ?? []) as Record<string, unknown>[];
        const customerIds = [
            ...new Set(
                rows
                    .map((row) => (typeof row.customer_id === 'string' ? row.customer_id.trim() : ''))
                    .filter(Boolean)
            ),
        ];
        const providerIds = [
            ...new Set(
                rows
                    .map((row) => (typeof row.provider_id === 'string' ? row.provider_id.trim() : ''))
                    .filter(Boolean)
            ),
        ];
        const serviceIds = [
            ...new Set(
                rows
                    .map((row) => (typeof row.service_id === 'string' ? row.service_id.trim() : ''))
                    .filter(Boolean)
            ),
        ];

        const [customersRes, providersRes, servicesRes] = await Promise.all([
            customerIds.length
                ? supabaseAdmin.from('customer').select('id, first_name, last_name, phone').in('id', customerIds)
                : Promise.resolve({ data: [], error: null }),
            providerIds.length
                ? supabaseAdmin.from('provider').select('id, firstName, lastName, phoneNumber').in('id', providerIds)
                : Promise.resolve({ data: [], error: null }),
            serviceIds.length
                ? supabaseAdmin.from('service').select('id, serviceName').in('id', serviceIds)
                : Promise.resolve({ data: [], error: null }),
        ]);

        if (customersRes.error)
            return NextResponse.json({ error: customersRes.error.message }, { status: 500 });
        if (providersRes.error)
            return NextResponse.json({ error: providersRes.error.message }, { status: 500 });
        if (servicesRes.error)
            return NextResponse.json({ error: servicesRes.error.message }, { status: 500 });

        const customers = new Map(
            ((customersRes.data ?? []) as Record<string, unknown>[]).map((row) => [String(row.id), row])
        );
        const providers = new Map(
            ((providersRes.data ?? []) as Record<string, unknown>[]).map((row) => [String(row.id), row])
        );
        const services = new Map(
            ((servicesRes.data ?? []) as Record<string, unknown>[]).map((row) => [String(row.id), row])
        );

        const enriched = rows.map((row) => {
            const customerId = typeof row.customer_id === 'string' ? row.customer_id : '';
            const providerId = typeof row.provider_id === 'string' ? row.provider_id : '';
            const serviceId = typeof row.service_id === 'string' ? row.service_id : '';
            const customer = customers.get(customerId);
            const provider = providers.get(providerId);
            const service = services.get(serviceId);
            return {
                id: String(row.id ?? ''),
                status: typeof row.status === 'string' ? row.status : 'pending',
                offered_price: row.offered_price ?? null,
                message: typeof row.message === 'string' ? row.message : null,
                service_description:
                    typeof row.service_description === 'string' ? row.service_description : null,
                booking_id: typeof row.booking_id === 'string' ? row.booking_id : null,
                booking_date: typeof row.booking_date === 'string' ? row.booking_date : null,
                created_at: typeof row.created_at === 'string' ? row.created_at : null,
                customer_id: customerId || null,
                provider_id: providerId || null,
                service_id: serviceId || null,
                customerDisplayName: displayName(customer, ['first_name', 'firstName'], ['last_name', 'lastName']) || null,
                customerDisplayPhone:
                    (typeof customer?.phone === 'string' && customer.phone.trim()) || null,
                providerDisplayName:
                    displayName(provider, ['firstName', 'first_name'], ['lastName', 'last_name']) || null,
                serviceName:
                    (typeof service?.serviceName === 'string' && service.serviceName.trim()) || null,
            };
        });

        return NextResponse.json({ data: enriched });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
