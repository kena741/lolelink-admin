/** Job-request list fields that staging and legacy APIs name or return differently. */

export interface JobRequestDisplayFields {
    isPaid: boolean;
    serviceName: string | null;
    bidCount: number | null;
}

function readRecord(value: unknown): Record<string, unknown> | null {
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function readString(...values: unknown[]): string | null {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) return value;
    }
    return null;
}

export function normalizeJobRequestDisplay(raw: Record<string, unknown>): JobRequestDisplayFields {
    const serviceModels = Array.isArray(raw.serviceModelList)
        ? raw.serviceModelList
        : Array.isArray(raw.service_model_list)
          ? raw.service_model_list
          : [];
    const firstService = readRecord(serviceModels[0]);
    const serviceName = readString(firstService?.serviceName, raw.serviceName, raw.service_name);

    const bids = Array.isArray(raw.bidList)
        ? raw.bidList
        : Array.isArray(raw.bid_list)
          ? raw.bid_list
          : null;
    const bidCount =
        bids !== null
            ? bids.length
            : typeof raw.bidCount === 'number' && Number.isFinite(raw.bidCount)
              ? raw.bidCount
              : typeof raw.bid_count === 'number' && Number.isFinite(raw.bid_count)
                ? raw.bid_count
                : null;

    return {
        isPaid: raw.isPaid === true || raw.is_paid === true,
        serviceName,
        bidCount,
    };
}

/** Show Service and Bids columns only when the API returns that data. */
export function jobRequestColumnVisibility(
    rows: Array<{ serviceName?: string | null; bidCount?: number | null }>
): { service: boolean; bids: boolean } {
    return {
        service: rows.some((row) => Boolean(row.serviceName)),
        bids: rows.some((row) => typeof row.bidCount === 'number'),
    };
}
