'use client';

import { BookingDetailModal } from '@/app/admin/bookings/BookingDetailModal';
import {
    DetailToastView,
    useBookingDetailActions,
} from '@/components/bookings/detail/useBookingDetailActions';
import { SUPPORTS_BOOKING_REASSIGNMENT } from '@/lib/gcp-branch';

interface AdminBookingDetailHostProps {
    bookingId: string | null;
    onClose: () => void;
    onChanged?: () => void;
    /** Scroll to and highlight the Issues panel when the drawer opens. */
    highlightIssues?: boolean;
}

/**
 * Drawer host: wires the booking detail drawer to the shared actions hook.
 * Used by the bookings list and by customer/provider pages.
 */
export function AdminBookingDetailHost({
    bookingId,
    onClose,
    onChanged,
    highlightIssues = false,
}: AdminBookingDetailHostProps) {
    const detail = useBookingDetailActions({ bookingId, onClose, onChanged });
    const { canWriteBookings } = detail;

    return (
        <>
            <BookingDetailModal
                open={detail.open}
                booking={detail.booking}
                loading={detail.open && detail.loading && !detail.booking}
                highlightIssues={highlightIssues}
                onClose={detail.close}
                onDelete={detail.handleDelete}
                deleting={detail.deleting}
                canDelete={canWriteBookings}
                onVerifyPayment={canWriteBookings ? detail.handleVerifyPayment : undefined}
                verifyingPayment={detail.verifyingPayment}
                onRecollectPayment={canWriteBookings ? detail.handleRecollectPayment : undefined}
                recollectingPayment={detail.recollectingPayment}
                onSettlePayment={canWriteBookings ? detail.handleSettlePayment : undefined}
                settlingPayment={detail.settlingPayment}
                onUpdateStatus={canWriteBookings ? detail.handleUpdateStatus : undefined}
                updatingStatus={detail.updatingStatus}
                onSaveFollowUp={canWriteBookings ? detail.handleSaveFollowUp : undefined}
                onChangeProvider={
                    canWriteBookings && SUPPORTS_BOOKING_REASSIGNMENT ? detail.handleChangeProvider : undefined
                }
                onChangeCustomer={
                    canWriteBookings && SUPPORTS_BOOKING_REASSIGNMENT ? detail.handleChangeCustomer : undefined
                }
            />
            <DetailToastView toast={detail.toast} />
        </>
    );
}
