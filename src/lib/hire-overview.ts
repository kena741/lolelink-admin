import { adminFetch } from '@/lib/admin-api';

export type HireState = 'hired' | 'trial' | 'on_job' | 'requested' | 'available';

/** Strongest first: an owner takes the first state any of their bookings has. */
export const HIRE_STATES: HireState[] = ['hired', 'trial', 'on_job', 'requested', 'available'];

export const HIRE_STATE_LABELS: Record<HireState, string> = {
    hired: 'Hired',
    trial: 'On trial',
    on_job: 'On a job',
    requested: 'Requested',
    available: 'No active hire',
};

export const HIRE_STATE_DESCRIPTIONS: Record<HireState, string> = {
    hired: 'Marked Hired in the booking hire pipeline.',
    trial: 'In testing / trial on the booking hire pipeline.',
    on_job: 'Accepted or in-progress job that has not been marked Hired yet.',
    requested: 'Pending booking that has not been accepted or marked Hired yet.',
    available: 'No active booking or hire.',
};

export type ActiveHireState = Exclude<HireState, 'available'>;

export interface HireBookingRow {
    id: string;
    providerId?: string | null;
    customerId?: string | null;
    customerName?: string | null;
    providerName?: string | null;
    serviceName?: string | null;
    status?: string | null;
    hireStage?: string | null;
    hire_stage?: string | null;
    bookingDate?: string | null;
    createdAt?: string | null;
    isArchived?: boolean | null;
}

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

function normalizeHireStage(row: HireBookingRow): string {
    return (row.hireStage ?? row.hire_stage ?? '').trim().toLowerCase();
}

/**
 * Mirrors the booking hire pipeline:
 * - Hired: hire_stage=hired
 * - On trial: hire_stage=testing (or legacy `hold`)
 * - On a job: accepted / on the way / in progress, not yet marked hired
 * - Requested: pending booking (upcoming)
 * Completed jobs are history and are counted separately, not as current hires.
 */
export function bookingHireState(
    booking: HireBookingRow
): ActiveHireState | 'completed' | null {
    const status = (booking.status ?? '').trim().toLowerCase();
    const stage = normalizeHireStage(booking);
    if (DEAD.includes(status) || stage === 'cancelled') return null;
    if (status === 'completed') return 'completed';
    if (stage === 'hired') return 'hired';
    if (stage === 'testing' || status === 'hold') return 'trial';
    if (ACTIVE_JOB.includes(status)) return 'on_job';
    if (WAITING.includes(status)) return 'requested';
    return null;
}

export function sortHireEngagements<T extends { state: ActiveHireState; date: string | null }>(
    engagements: T[]
): T[] {
    return engagements.sort(
        (a, b) =>
            HIRE_STATES.indexOf(a.state) - HIRE_STATES.indexOf(b.state) ||
            (Date.parse(b.date ?? '') || 0) - (Date.parse(a.date ?? '') || 0)
    );
}

/** Reads every page: the admin bookings API returns at most 100 rows per call. */
export async function fetchActiveBookingRows<T>(): Promise<T[]> {
    const limit = 100;
    const rows: T[] = [];
    for (let offset = 0; ; offset += limit) {
        const response = await adminFetch(
            `/api/admin/bookings?limit=${limit}&offset=${offset}&includeArchived=false`
        );
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        const payload = (await response.json()) as { data?: T[] };
        const page = payload.data ?? [];
        rows.push(...page);
        if (page.length < limit) break;
    }
    return rows;
}
