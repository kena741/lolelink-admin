/** Provider list insights, built only from existing admin APIs (services + bookings). */
import { adminFetch } from '@/lib/admin-api';

export type HireState = 'hired' | 'trial' | 'on_job' | 'requested' | 'available';

/** Strongest first: a provider takes the first state any of their bookings has. */
export const HIRE_STATES: HireState[] = ['hired', 'trial', 'on_job', 'requested', 'available'];

export const HIRE_STATE_LABELS: Record<HireState, string> = {
    hired: 'Hired',
    trial: 'On trial',
    on_job: 'On a job',
    requested: 'Requested',
    available: 'No active hire',
};

export interface OverviewService {
    providerId: string;
    serviceName?: string | null;
    categoryName?: string | null;
    subCategoryName?: string | null;
    approved?: boolean;
    status?: boolean;
    isArchived?: boolean | null;
}

export interface OverviewBooking {
    id: string;
    providerId: string;
    customerId?: string | null;
    customerName?: string | null;
    serviceName?: string | null;
    status?: string | null;
    hireStage?: string | null;
    bookingDate?: string | null;
    createdAt?: string | null;
    isArchived?: boolean | null;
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
    state: Exclude<HireState, 'available'>;
    date: string | null;
}

export interface HireSummary {
    state: HireState;
    /** Current engagements, strongest then newest first. */
    engagements: Engagement[];
    completed: number;
}

export const NO_HIRE: HireSummary = { state: 'available', engagements: [], completed: 0 };

const ACTIVE_JOB = [
    'accepted',
    'admin_paid',
    'on_the_way',
    'in_progress',
    'on_going',
    'ongoing',
    'pending_extra_payment',
];
const WAITING = ['pending', 'pending_approval'];
const DEAD = ['cancelled', 'canceled', 'rejected', 'declined'];

function engagementState(booking: OverviewBooking): Engagement['state'] | 'completed' | null {
    const status = (booking.status ?? '').trim().toLowerCase();
    if (DEAD.includes(status) || booking.hireStage === 'cancelled') return null;
    // A finished job is history, not a current hire (even if hire_stage still says hired).
    if (status === 'completed') return 'completed';
    if (booking.hireStage === 'hired') return 'hired';
    if (booking.hireStage === 'testing' || status === 'hold') return 'trial';
    if (ACTIVE_JOB.includes(status)) return 'on_job';
    if (WAITING.includes(status)) return 'requested';
    return null;
}

export function summarizeHires(bookings: OverviewBooking[]): Record<string, HireSummary> {
    const out: Record<string, HireSummary> = {};
    for (const booking of bookings) {
        if (!booking.providerId || booking.isArchived) continue;
        const state = engagementState(booking);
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
        summary.engagements.sort(
            (a, b) =>
                HIRE_STATES.indexOf(a.state) - HIRE_STATES.indexOf(b.state) ||
                (Date.parse(b.date ?? '') || 0) - (Date.parse(a.date ?? '') || 0)
        );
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

/** Reads every page: the API returns at most 100 bookings per call. */
export async function fetchHireSummaries(): Promise<Record<string, HireSummary>> {
    const limit = 100;
    const rows: OverviewBooking[] = [];
    for (let offset = 0; ; offset += limit) {
        const page = await getRows<OverviewBooking>(
            `/api/admin/bookings?limit=${limit}&offset=${offset}&includeArchived=false`
        );
        rows.push(...page);
        if (page.length < limit) break;
    }
    return summarizeHires(rows);
}
