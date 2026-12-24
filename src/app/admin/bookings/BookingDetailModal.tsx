'use client';

import type { BookedService } from '@/features/bookedService/bookedServiceSlice';
import type { BookedServiceStatus } from '@/lib/booking-status';
import { Sheet } from '@/components/ui/sheet';
import { BookingDetailView } from '@/components/bookings/detail/BookingDetailView';
import type { BookingSettlementPayload } from './BookingSettlementPanel';

/**
 * Booking detail drawer. Renders the shared BookingDetailView inside a Sheet.
 * The same view powers the full page at /admin/bookings/[id].
 */
export function BookingDetailModal({
    open,
    booking,
    loading,
    highlightIssues = false,
    onClose,
    onDelete,
    deleting,
    canDelete,
    onVerifyPayment,
    verifyingPayment = false,
    onRecollectPayment,
    recollectingPayment = false,
    onSettlePayment,
    settlingPayment = false,
    onUpdateStatus,
    updatingStatus = false,
    onSaveFollowUp,
    onChangeProvider,
    onChangeCustomer,
    onRefresh,
}: {
    open: boolean;
    booking: BookedService | null;
    loading: boolean;
    highlightIssues?: boolean;
    onClose: () => void;
    onDelete: (id: string) => Promise<void>;
    deleting: boolean;
    canDelete: boolean;
    onVerifyPayment?: (id: string) => Promise<void>;
    verifyingPayment?: boolean;
    onRecollectPayment?: (id: string, mode: 'wallet' | 'mark_paid') => Promise<void>;
    recollectingPayment?: boolean;
    onSettlePayment?: (id: string, payload: BookingSettlementPayload) => Promise<void>;
    settlingPayment?: boolean;
    onUpdateStatus?: (
        id: string,
        status: BookedServiceStatus,
        options?: {
            applyCommission?: boolean;
            commissionPercent?: number;
            commissionAmount?: number;
        }
    ) => Promise<void>;
    updatingStatus?: boolean;
    onSaveFollowUp?: (id: string, note: string) => Promise<void>;
    onChangeProvider?: (bookingId: string, providerId: string) => Promise<void>;
    onChangeCustomer?: (bookingId: string, customerId: string) => Promise<void>;
    onRefresh?: () => Promise<void>;
}) {
    if (!open) return null;

    const withRefresh = <Args extends unknown[]>(
        action: ((...args: Args) => Promise<void>) | undefined
    ): ((...args: Args) => Promise<void>) | undefined =>
        action
            ? async (...args: Args) => {
                  await action(...args);
                  await onRefresh?.();
              }
            : undefined;

    return (
        <Sheet open={open} onClose={onClose} widthClassName="w-full max-w-3xl lg:max-w-5xl">
            <BookingDetailView
                variant="drawer"
                booking={booking}
                loading={loading}
                highlightIssues={highlightIssues}
                onClose={onClose}
                onDelete={async (id) => {
                    await onDelete(id);
                    await onRefresh?.();
                }}
                deleting={deleting}
                canDelete={canDelete}
                onVerifyPayment={withRefresh(onVerifyPayment)}
                verifyingPayment={verifyingPayment}
                onRecollectPayment={withRefresh(onRecollectPayment)}
                recollectingPayment={recollectingPayment}
                onSettlePayment={withRefresh(onSettlePayment)}
                settlingPayment={settlingPayment}
                onUpdateStatus={withRefresh(onUpdateStatus)}
                updatingStatus={updatingStatus}
                onSaveFollowUp={withRefresh(onSaveFollowUp)}
                onChangeProvider={withRefresh(onChangeProvider)}
                onChangeCustomer={withRefresh(onChangeCustomer)}
                fullPageHref={booking ? `/admin/bookings/${encodeURIComponent(booking.id)}` : null}
            />
        </Sheet>
    );
}
