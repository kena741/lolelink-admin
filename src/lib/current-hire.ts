export const CURRENT_HIRE_STATUSES = [
    'pending',
    'pending_approval',
    'accepted',
    'on_the_way',
    'in_progress',
    'ongoing',
    'hold',
    'pending_extra_payment',
] as const;

export type CurrentHireStatus = (typeof CURRENT_HIRE_STATUSES)[number];

export interface CurrentHireLink {
    bookingId: string;
    peerId: string;
    peerName: string;
    status: string;
    createdAt: string | null;
}

export interface HireLinksPayload {
    byCustomerId: Record<string, CurrentHireLink>;
    byProviderId: Record<string, CurrentHireLink>;
}

export function isCurrentHireStatus(status: string | null | undefined): boolean {
    const normalized = (status ?? '').trim().toLowerCase();
    return (CURRENT_HIRE_STATUSES as readonly string[]).includes(normalized);
}

export function pickLatestHireRow<T extends { createdAt?: string | null }>(rows: T[]): T | null {
    if (rows.length === 0) return null;
    return rows.reduce((best, row) => {
        const bestTs = Date.parse(best.createdAt ?? '') || 0;
        const rowTs = Date.parse(row.createdAt ?? '') || 0;
        return rowTs > bestTs ? row : best;
    });
}

export function buildHireLinks(input: {
    rows: Array<{
        id: string;
        status: string | null;
        customer_id: string | null;
        provider_id: string | null;
        createdAt: string | null;
        customerName?: string | null;
        providerName?: string | null;
    }>;
}): HireLinksPayload {
    const byCustomerId: Record<string, CurrentHireLink> = {};
    const byProviderId: Record<string, CurrentHireLink> = {};

    const active = input.rows
        .filter((row) => isCurrentHireStatus(row.status))
        .slice()
        .sort((a, b) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0));

    for (const row of active) {
        const customerId = (row.customer_id ?? '').trim();
        const providerId = (row.provider_id ?? '').trim();
        if (customerId && providerId && !byCustomerId[customerId]) {
            byCustomerId[customerId] = {
                bookingId: row.id,
                peerId: providerId,
                peerName: (row.providerName ?? '').trim() || 'Provider',
                status: (row.status ?? '').trim().toLowerCase(),
                createdAt: row.createdAt,
            };
        }
        if (providerId && customerId && !byProviderId[providerId]) {
            byProviderId[providerId] = {
                bookingId: row.id,
                peerId: customerId,
                peerName: (row.customerName ?? '').trim() || 'Customer',
                status: (row.status ?? '').trim().toLowerCase(),
                createdAt: row.createdAt,
            };
        }
    }

    return { byCustomerId, byProviderId };
}
