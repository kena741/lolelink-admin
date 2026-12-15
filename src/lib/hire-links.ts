import { adminFetch } from '@/lib/admin-api';
import {
    CURRENT_HIRE_STATUSES,
    buildHireLinks,
    type HireLinksPayload,
} from '@/lib/current-hire';
import { filterValidBookStatuses } from '@/lib/booking-statuses';

interface BookingListRow {
    id?: string;
    status?: string | null;
    createdAt?: string | null;
    created_at?: string | null;
    customerId?: string | null;
    customer_id?: string | null;
    providerId?: string | null;
    provider_id?: string | null;
    customerName?: string | null;
    providerName?: string | null;
}

const EMPTY_HIRE_LINKS: HireLinksPayload = { byCustomerId: {}, byProviderId: {} };

/**
 * The legacy `/api/admin/hire-links` endpoint no longer exists on the backend.
 * Derive the same "who is currently hiring whom" view from active bookings.
 */
export async function fetchHireLinks(): Promise<HireLinksPayload> {
    const search = new URLSearchParams({ limit: '100', includeArchived: 'false' });
    for (const status of filterValidBookStatuses([...CURRENT_HIRE_STATUSES])) search.append('statuses', status);

    const response = await adminFetch(`/api/admin/bookings?${search.toString()}`);
    if (!response.ok) return EMPTY_HIRE_LINKS;

    const payload = (await response.json().catch(() => null)) as {
        data?: BookingListRow[];
    } | null;

    const rows = (payload?.data ?? []).map((row) => ({
        id: row.id ?? '',
        status: row.status ?? null,
        customer_id: row.customerId ?? row.customer_id ?? null,
        provider_id: row.providerId ?? row.provider_id ?? null,
        createdAt: row.createdAt ?? row.created_at ?? null,
        customerName: row.customerName ?? null,
        providerName: row.providerName ?? null,
    }));

    return buildHireLinks({ rows });
}
