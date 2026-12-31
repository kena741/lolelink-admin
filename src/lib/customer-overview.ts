/** Customer list hire insights, built from the existing admin bookings API. */
import {
    bookingHireState,
    fetchActiveBookingRows,
    sortHireEngagements,
    type ActiveHireState,
    type HireBookingRow,
    type HireState,
} from '@/lib/hire-overview';

export interface CustomerOverviewBooking extends HireBookingRow {
    customerId?: string | null;
}

export interface CustomerEngagement {
    bookingId: string;
    providerId: string | null;
    providerName: string;
    serviceName: string;
    status: string | null;
    hireStage: string | null;
    state: ActiveHireState;
    date: string | null;
}

export interface CustomerHireSummary {
    state: HireState;
    engagements: CustomerEngagement[];
    completed: number;
}

export const NO_CUSTOMER_HIRE: CustomerHireSummary = {
    state: 'available',
    engagements: [],
    completed: 0,
};

export function summarizeCustomerHires(
    bookings: CustomerOverviewBooking[]
): Record<string, CustomerHireSummary> {
    const out: Record<string, CustomerHireSummary> = {};
    for (const booking of bookings) {
        if (!booking.customerId || booking.isArchived) continue;
        const state = bookingHireState(booking);
        if (!state) continue;
        const summary = (out[booking.customerId] ??= {
            state: 'available',
            engagements: [],
            completed: 0,
        });
        if (state === 'completed') {
            summary.completed += 1;
            continue;
        }
        summary.engagements.push({
            bookingId: booking.id,
            providerId: booking.providerId ?? null,
            providerName: booking.providerName?.trim() || 'Provider',
            serviceName: booking.serviceName?.trim() || 'Service',
            status: booking.status ?? null,
            hireStage: booking.hireStage ?? booking.hire_stage ?? null,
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

export async function fetchCustomerHireSummaries(): Promise<Record<string, CustomerHireSummary>> {
    return summarizeCustomerHires(await fetchActiveBookingRows<CustomerOverviewBooking>());
}
