'use client';

import { useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { AdminShell } from '@/components/admin/admin-layout';
import { BookingDetailView } from '@/components/bookings/detail/BookingDetailView';
import {
    DetailToastView,
    useBookingDetailActions,
} from '@/components/bookings/detail/useBookingDetailActions';
import { SUPPORTS_BOOKING_REASSIGNMENT } from '@/lib/gcp-branch';

/** Full-page booking detail. Same content as the drawer, laid out as a page. */
export default function BookingDetailPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const bookingId = decodeURIComponent(String(params?.id ?? '')).trim() || null;

    // After a delete (or an explicit close) go back to the bookings list.
    const handleClose = useCallback(() => {
        router.push('/admin/bookings');
    }, [router]);

    const detail = useBookingDetailActions({ bookingId, onClose: handleClose });
    const { canWriteBookings } = detail;

    return (
        <AdminShell>
            <BookingDetailView
                variant="page"
                booking={detail.booking}
                loading={detail.loading && !detail.booking}
                onClose={handleClose}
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
        </AdminShell>
    );
}
