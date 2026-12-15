/**
 * Valid BookingStatus values from the backend.
 * Keep this in sync with app/api/v1/routers/admin/bookings.py BookingStatus Literal.
 */
export const VALID_BOOKING_STATUSES: readonly string[] = [
    'pending',
    'accepted',
    'rejected',
    'on_the_way',
    'in_progress',
    'hold',
    'completed',
    'pending_extra_payment',
    'pending_approval',
    'admin_paid',
];

/**
 * Filters an array of status strings to only include valid BookingStatus values.
 * Returns an array of unique valid statuses.
 */
export function filterValidBookStatuses(statuses: string[]): string[] {
    const validSet = new Set(VALID_BOOKING_STATUSES);
    return [...new Set(statuses.filter((s) => validSet.has(s)))];
}

/**
 * Safely fetch provider bookings, filtering statuses to valid values.
 *
 * @param args - Arguments including provider_id, statuses array, and includeArchived flag
 * @param rejectWithValue - Redux thunk rejectValue callback
 */
export async function fetchProviderBookingsSafe(
    { provider_id, statuses, includeArchived = false }: {
        provider_id?: string;
        statuses?: string[];
        includeArchived?: boolean;
    },
    rejectWithValue: (error: string) => void
) {
    const validStatuses = filterValidBookStatuses(statuses ?? []);
    // @ts-expect-error - fetchProviderBookings expects different args
    return fetchProviderBookings({ provider_id, statuses: validStatuses, includeArchived }, rejectWithValue);
}