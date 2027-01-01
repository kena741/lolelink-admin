/** Prefix stored on booked_service.description for admin-logged history. */
export const PAST_HIRE_DESCRIPTION_PREFIX = '[Past hire]';
export const LOGGED_BOOKING_DESCRIPTION_PREFIX = '[Logged]';

export function isPastHireDescription(description: string | null | undefined): boolean {
    const value = (description ?? '').trimStart();
    return (
        value.startsWith(PAST_HIRE_DESCRIPTION_PREFIX) ||
        value.startsWith(LOGGED_BOOKING_DESCRIPTION_PREFIX)
    );
}

export function buildPastHireDescription(note: string, completed = true): string {
    const trimmed = note.trim();
    const prefix = completed ? PAST_HIRE_DESCRIPTION_PREFIX : LOGGED_BOOKING_DESCRIPTION_PREFIX;
    return trimmed ? `${prefix} ${trimmed}` : `${prefix} Logged by admin`;
}

export interface ServiceHistoryBookingInput {
    id: string;
    customerId: string;
    status: string;
    createdAt: string;
    amount: number;
}

export interface ServiceHistoryAnnotatedBooking extends ServiceHistoryBookingInput {
    hiredBefore: boolean;
    priorCompletedCount: number;
}

export interface ServiceHistoryRepeatCustomer {
    customerId: string;
    completedCount: number;
    bookingCount: number;
    totalSpent: number;
    firstBookingAt: string;
    lastBookingAt: string;
}

export interface ServiceHistoryStats {
    bookingCount: number;
    completedCount: number;
    rejectedCount: number;
    activeCount: number;
    uniqueCustomers: number;
    hiredBeforeCustomers: number;
    hiredBeforeBookings: number;
    completedRevenue: number;
    firstBookingAt: string | null;
    lastBookingAt: string | null;
    /** Staging sends repeat customer rate as a percent (0-100). */
    repeatCustomerRate?: number;
}

export interface ServiceHistoryRepeatCustomerRow {
    customerId: string;
    customerName: string;
    hireCount: number;
    completedCount?: number;
    bookingCount?: number;
    totalSpent?: number;
    firstBookingAt?: string;
    lastBookingAt?: string;
}

function asNumber(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Accepts staging `{totalBookings, completedBookings, totalEarnings, repeatCustomerRate}` and legacy keys. */
export function normalizeServiceHistoryStats(
    raw: Record<string, unknown> | null | undefined
): ServiceHistoryStats | null {
    if (!raw) return null;
    const completedCount = asNumber(raw.completedBookings ?? raw.completedCount);
    const activeCount = asNumber(raw.activeBookings ?? raw.activeCount);
    return {
        bookingCount: asNumber(raw.totalBookings ?? raw.bookingCount),
        completedCount,
        rejectedCount: asNumber(raw.rejectedCount),
        activeCount,
        uniqueCustomers: asNumber(raw.uniqueCustomers),
        hiredBeforeCustomers: asNumber(raw.hiredBeforeCustomers),
        hiredBeforeBookings: asNumber(raw.hiredBeforeBookings),
        completedRevenue: asNumber(raw.totalEarnings ?? raw.completedRevenue),
        firstBookingAt: typeof raw.firstBookingAt === 'string' ? raw.firstBookingAt : null,
        lastBookingAt: typeof raw.lastBookingAt === 'string' ? raw.lastBookingAt : null,
        repeatCustomerRate:
            raw.repeatCustomerRate != null ? asNumber(raw.repeatCustomerRate) : undefined,
    };
}

/** Accepts staging `{customerId, customerName, hireCount}` and legacy repeat-customer rows. */
export function normalizeRepeatCustomers(raw: unknown): ServiceHistoryRepeatCustomerRow[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .map((value): ServiceHistoryRepeatCustomerRow | null => {
            if (!value || typeof value !== 'object') return null;
            const row = value as Record<string, unknown>;
            const customerId = typeof row.customerId === 'string' ? row.customerId : '';
            if (!customerId) return null;
            const completedCount = row.completedCount != null ? asNumber(row.completedCount) : undefined;
            const bookingCount = row.bookingCount != null ? asNumber(row.bookingCount) : undefined;
            return {
                customerId,
                customerName:
                    typeof row.customerName === 'string' && row.customerName.trim()
                        ? row.customerName
                        : 'Customer',
                hireCount: row.hireCount != null
                    ? asNumber(row.hireCount)
                    : completedCount ?? bookingCount ?? 0,
                completedCount,
                bookingCount,
                totalSpent: row.totalSpent != null ? asNumber(row.totalSpent) : undefined,
                firstBookingAt: typeof row.firstBookingAt === 'string' ? row.firstBookingAt : undefined,
                lastBookingAt: typeof row.lastBookingAt === 'string' ? row.lastBookingAt : undefined,
            };
        })
        .filter((row): row is ServiceHistoryRepeatCustomerRow => row !== null);
}

const COMPLETED = 'completed';
const REJECTED = 'rejected';
const ACTIVE = new Set([
    'pending',
    'accepted',
    'on_the_way',
    'in_progress',
    'hold',
    'pending_extra_payment',
    'pending_approval',
    'admin_paid',
]);

function sortKey(createdAt: string): number {
    const ms = Date.parse(createdAt);
    return Number.isFinite(ms) ? ms : 0;
}

/** Chronological hired-before: customer already completed ≥1 job with this provider before this booking. */
export function annotateHiredBefore<T extends ServiceHistoryBookingInput>(
    rows: T[]
): Array<T & { hiredBefore: boolean; priorCompletedCount: number }> {
    const chronological = [...rows].sort((a, b) => {
        const diff = sortKey(a.createdAt) - sortKey(b.createdAt);
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
    });

    const completedBefore = new Map<string, number>();
    const byId = new Map<string, { hiredBefore: boolean; priorCompletedCount: number }>();

    for (const row of chronological) {
        const customerId = row.customerId.trim();
        const prior = customerId ? completedBefore.get(customerId) ?? 0 : 0;
        byId.set(row.id, { hiredBefore: prior > 0, priorCompletedCount: prior });
        if (customerId && row.status === COMPLETED) {
            completedBefore.set(customerId, prior + 1);
        }
    }

    return rows.map((row) => {
        const meta = byId.get(row.id) ?? { hiredBefore: false, priorCompletedCount: 0 };
        return { ...row, ...meta };
    });
}

export function summarizeServiceHistory(
    rows: Array<ServiceHistoryAnnotatedBooking>
): { stats: ServiceHistoryStats; repeatCustomers: ServiceHistoryRepeatCustomer[] } {
    const customerAgg = new Map<
        string,
        {
            completedCount: number;
            bookingCount: number;
            totalSpent: number;
            firstBookingAt: string;
            lastBookingAt: string;
        }
    >();

    let completedCount = 0;
    let rejectedCount = 0;
    let activeCount = 0;
    let hiredBeforeBookings = 0;
    let completedRevenue = 0;
    let firstBookingAt: string | null = null;
    let lastBookingAt: string | null = null;

    for (const row of rows) {
        if (row.status === COMPLETED) {
            completedCount += 1;
            completedRevenue += row.amount;
        } else if (row.status === REJECTED) {
            rejectedCount += 1;
        } else if (ACTIVE.has(row.status)) {
            activeCount += 1;
        }

        if (row.hiredBefore) hiredBeforeBookings += 1;

        if (row.createdAt) {
            if (!firstBookingAt || sortKey(row.createdAt) < sortKey(firstBookingAt)) {
                firstBookingAt = row.createdAt;
            }
            if (!lastBookingAt || sortKey(row.createdAt) > sortKey(lastBookingAt)) {
                lastBookingAt = row.createdAt;
            }
        }

        const customerId = row.customerId.trim();
        if (!customerId) continue;

        const existing = customerAgg.get(customerId);
        if (!existing) {
            customerAgg.set(customerId, {
                completedCount: row.status === COMPLETED ? 1 : 0,
                bookingCount: 1,
                totalSpent: row.status === COMPLETED ? row.amount : 0,
                firstBookingAt: row.createdAt,
                lastBookingAt: row.createdAt,
            });
            continue;
        }

        existing.bookingCount += 1;
        if (row.status === COMPLETED) {
            existing.completedCount += 1;
            existing.totalSpent += row.amount;
        }
        if (sortKey(row.createdAt) < sortKey(existing.firstBookingAt)) {
            existing.firstBookingAt = row.createdAt;
        }
        if (sortKey(row.createdAt) > sortKey(existing.lastBookingAt)) {
            existing.lastBookingAt = row.createdAt;
        }
    }

    const repeatCustomers = [...customerAgg.entries()]
        .filter(([, agg]) => agg.completedCount >= 2)
        .map(([customerId, agg]) => ({
            customerId,
            completedCount: agg.completedCount,
            bookingCount: agg.bookingCount,
            totalSpent: Math.round(agg.totalSpent * 100) / 100,
            firstBookingAt: agg.firstBookingAt,
            lastBookingAt: agg.lastBookingAt,
        }))
        .sort((a, b) => b.completedCount - a.completedCount || b.totalSpent - a.totalSpent);

    return {
        stats: {
            bookingCount: rows.length,
            completedCount,
            rejectedCount,
            activeCount,
            uniqueCustomers: customerAgg.size,
            hiredBeforeCustomers: repeatCustomers.length,
            hiredBeforeBookings,
            completedRevenue: Math.round(completedRevenue * 100) / 100,
            firstBookingAt,
            lastBookingAt,
        },
        repeatCustomers,
    };
}
