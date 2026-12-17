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
}) {
    if (!open) return null;

    return (
        <Sheet open={open} onClose={onClose} widthClassName="w-full max-w-3xl lg:max-w-5xl">
            <BookingDetailView
                variant="drawer"
                booking={booking}
                loading={loading}
                highlightIssues={highlightIssues}
                onClose={onClose}
                onDelete={onDelete}
                deleting={deleting}
                canDelete={canDelete}
                onVerifyPayment={onVerifyPayment}
                verifyingPayment={verifyingPayment}
                onRecollectPayment={onRecollectPayment}
                recollectingPayment={recollectingPayment}
                onSettlePayment={onSettlePayment}
                settlingPayment={settlingPayment}
                onUpdateStatus={onUpdateStatus}
                updatingStatus={updatingStatus}
                onSaveFollowUp={onSaveFollowUp}
                onChangeProvider={onChangeProvider}
                onChangeCustomer={onChangeCustomer}
                fullPageHref={booking ? `/admin/bookings/${encodeURIComponent(booking.id)}` : null}
            />
        </Sheet>
    );
}
