/** Provider list insights, built only from existing admin APIs (services + bookings). */
import { adminFetch } from '@/lib/admin-api';
import {
    HIRE_STATES,
    HIRE_STATE_DESCRIPTIONS,
    HIRE_STATE_LABELS,
    bookingHireState,
    fetchActiveBookingRows,
    sortHireEngagements,
    type ActiveHireState,
    type HireBookingRow,
    type HireState,
} from '@/lib/hire-overview';

export { HIRE_STATES, HIRE_STATE_DESCRIPTIONS, HIRE_STATE_LABELS };
export type { ActiveHireState, HireState };

export interface OverviewService {
    providerId: string;
    serviceName?: string | null;
    categoryName?: string | null;
    subCategoryName?: string | null;
    approved?: boolean;
    status?: boolean;
    isArchived?: boolean | null;
}

export interface OverviewBooking extends HireBookingRow {
    providerId: string;
}

export interface CategoryGroup {
    name: string;
    subCategories: string[];
}

export interface ServiceSummary {
    live: number;
    pending: number;
    paused: number;
    categories: CategoryGroup[];
    serviceNames: string[];
}

export interface Engagement {
    bookingId: string;
    customerId: string | null;
    customerName: string;
    serviceName: string;
    state: ActiveHireState;
    date: string | null;
}

export interface HireSummary {
    state: HireState;
    /** Current engagements, strongest then newest first. */
    engagements: Engagement[];
    completed: number;
}

export const NO_HIRE: HireSummary = { state: 'available', engagements: [], completed: 0 };

export function summarizeHires(bookings: OverviewBooking[]): Record<string, HireSummary> {
    const out: Record<string, HireSummary> = {};
    for (const booking of bookings) {
        if (!booking.providerId || booking.isArchived) continue;
        const state = bookingHireState(booking);
        if (!state) continue;
        const summary = (out[booking.providerId] ??= { state: 'available', engagements: [], completed: 0 });
        if (state === 'completed') {
            summary.completed += 1;
            continue;
        }
        summary.engagements.push({
            bookingId: booking.id,
            customerId: booking.customerId ?? null,
            customerName: booking.customerName?.trim() || 'Customer',
            serviceName: booking.serviceName?.trim() || 'Service',
            state,
            date: booking.bookingDate || booking.createdAt || null,
        });
    }
    for (const summary of Object.values(out)) {
        sortHireEngagements(summary.engagements);
        summary.state = summary.engagements[0]?.state ?? 'available';
    }
    return out;
}

export function summarizeServices(services: OverviewService[]): Record<string, ServiceSummary> {
    const out: Record<string, ServiceSummary> = {};
    for (const service of services) {
        if (!service.providerId || service.isArchived) continue;
        const summary = (out[service.providerId] ??= {
            live: 0,
            pending: 0,
            paused: 0,
            categories: [],
            serviceNames: [],
        });
        if (!service.approved) summary.pending += 1;
        else if (service.status === false) summary.paused += 1;
        else summary.live += 1;
        if (service.serviceName) summary.serviceNames.push(service.serviceName);

        const name = service.categoryName?.trim() || 'Uncategorised';
        let group = summary.categories.find((c) => c.name === name);
        if (!group) summary.categories.push((group = { name, subCategories: [] }));
        const sub = service.subCategoryName?.trim();
        if (sub && !group.subCategories.includes(sub)) group.subCategories.push(sub);
    }
    return out;
}

async function getRows<T>(url: string): Promise<T[]> {
    const response = await adminFetch(url);
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    const payload = (await response.json()) as { data?: T[] };
    return payload.data ?? [];
}

export async function fetchServiceSummaries(): Promise<Record<string, ServiceSummary>> {
    // includeArchived keeps paused/unapproved rows in the response; archived ones are filtered out by the summariser.
    return summarizeServices(await getRows<OverviewService>('/api/admin/services?includeArchived=true'));
}

export async function fetchHireSummaries(): Promise<Record<string, HireSummary>> {
    return summarizeHires(await fetchActiveBookingRows<OverviewBooking>());
}
