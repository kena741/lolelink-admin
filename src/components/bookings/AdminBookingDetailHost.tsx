'use client';

import { useCallback, useEffect, useState } from 'react';
import { BookingDetailModal } from '@/app/admin/bookings/BookingDetailModal';
import type { BookingSettlementPayload } from '@/app/admin/bookings/BookingSettlementPanel';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';
import { adminFetch } from '@/lib/admin-api';
import type { BookedServiceStatus } from '@/lib/booking-status';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
    clearSingle,
    deleteBooking,
    fetchBookingById,
    recollectBookingPayment,
    setBookingAdminNote,
    settleBookingPayment,
    updateBookingStatus,
    verifyBookingPayment,
} from '@/features/bookedService/bookedServiceSlice';

interface AdminBookingDetailHostProps {
    bookingId: string | null;
    onClose: () => void;
    onChanged?: () => void;
}

export function AdminBookingDetailHost({
    bookingId,
    onClose,
    onChanged,
}: AdminBookingDetailHostProps) {
    const dispatch = useAppDispatch();
    const { canWriteBookings } = useAdminPermissions();
    const { single, loading } = useAppSelector((state) => state.bookedService);

    const [deleting, setDeleting] = useState(false);
    const [verifyingPayment, setVerifyingPayment] = useState(false);
    const [recollectingPayment, setRecollectingPayment] = useState(false);
    const [settlingPayment, setSettlingPayment] = useState(false);
    const [updatingStatus, setUpdatingStatus] = useState(false);

    const open = Boolean(bookingId);
    const booking = open && single?.id === bookingId ? single : null;

    useEffect(() => {
        if (!bookingId) return;
        void dispatch(fetchBookingById(bookingId));
    }, [bookingId, dispatch]);

    const refresh = useCallback(async () => {
        if (!bookingId) return;
        await dispatch(fetchBookingById(bookingId));
        onChanged?.();
    }, [bookingId, dispatch, onChanged]);

    const handleClose = useCallback(() => {
        onClose();
        dispatch(clearSingle());
    }, [dispatch, onClose]);

    const handleDelete = useCallback(
        async (id: string) => {
            const label = booking?.serviceName || booking?.id || 'this booking';
            if (!confirm(`Delete booking for ${label}? This cannot be undone.`)) return;
            setDeleting(true);
            try {
                await dispatch(deleteBooking(id)).unwrap();
                handleClose();
                onChanged?.();
            } finally {
                setDeleting(false);
            }
        },
        [booking?.id, booking?.serviceName, dispatch, handleClose, onChanged]
    );

    const handleVerifyPayment = useCallback(
        async (id: string) => {
            setVerifyingPayment(true);
            try {
                await dispatch(verifyBookingPayment({ bookingId: id })).unwrap();
                await refresh();
            } finally {
                setVerifyingPayment(false);
            }
        },
        [dispatch, refresh]
    );

    const handleRecollectPayment = useCallback(
        async (id: string, mode: 'wallet' | 'mark_paid') => {
            setRecollectingPayment(true);
            try {
                await dispatch(recollectBookingPayment({ bookingId: id, mode })).unwrap();
                await refresh();
            } finally {
                setRecollectingPayment(false);
            }
        },
        [dispatch, refresh]
    );

    const handleSettlePayment = useCallback(
        async (id: string, payload: BookingSettlementPayload) => {
            setSettlingPayment(true);
            try {
                await dispatch(
                    settleBookingPayment({
                        bookingId: id,
                        jobTotal: payload.jobTotal,
                        platformCollected: payload.platformCollected,
                        cashToProvider: payload.cashToProvider,
                        commissionPercent: payload.commissionPercent,
                        commissionAmount: payload.commissionAmount,
                        completeJob: payload.completeJob,
                        replaceExistingPayout: payload.replaceExistingPayout,
                    })
                ).unwrap();
                await refresh();
            } finally {
                setSettlingPayment(false);
            }
        },
        [dispatch, refresh]
    );

    const handleUpdateStatus = useCallback(
        async (
            id: string,
            status: BookedServiceStatus,
            options?: {
                applyCommission?: boolean;
                commissionPercent?: number;
                commissionAmount?: number;
            }
        ) => {
            setUpdatingStatus(true);
            try {
                await dispatch(
                    updateBookingStatus({
                        bookingId: id,
                        status,
                        applyCommission: options?.applyCommission,
                        commissionPercent: options?.commissionPercent,
                        commissionAmount: options?.commissionAmount,
                    })
                ).unwrap();
                await refresh();
            } finally {
                setUpdatingStatus(false);
            }
        },
        [dispatch, refresh]
    );

    const handleSaveFollowUp = useCallback(
        async (id: string, note: string) => {
            const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ admin_note: note || null }),
            });
            const payload = (await response.json()) as {
                error?: string;
                data?: { admin_note?: string | null };
            };
            if (!response.ok) throw new Error(payload.error || 'Failed to save follow-up');
            dispatch(
                setBookingAdminNote({
                    id,
                    admin_note: payload.data?.admin_note ?? (note || null),
                })
            );
            onChanged?.();
        },
        [dispatch, onChanged]
    );

    const handleChangeProvider = useCallback(
        async (id: string, providerId: string) => {
            const customerId = booking?.customer_id?.trim();
            if (!customerId) throw new Error('Customer is required to change provider');
            const response = await adminFetch(`/api/admin/customers/${customerId}/bookings`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_id: id,
                    provider_id: providerId,
                }),
            });
            const payload = (await response.json()) as { error?: string };
            if (!response.ok) throw new Error(payload.error || 'Failed to change provider');
            await refresh();
        },
        [booking?.customer_id, refresh]
    );

    const handleChangeCustomer = useCallback(
        async (id: string, customerId: string) => {
            const providerId = booking?.provider_id?.trim();
            if (!providerId) throw new Error('Provider is required to change customer');
            const response = await adminFetch(`/api/admin/providers/${providerId}/bookings`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    booking_id: id,
                    customer_id: customerId,
                }),
            });
            const payload = (await response.json()) as { error?: string };
            if (!response.ok) throw new Error(payload.error || 'Failed to change customer');
            await refresh();
        },
        [booking?.provider_id, refresh]
    );

    return (
        <BookingDetailModal
            open={open}
            booking={booking}
            loading={open && loading && !booking}
            onClose={handleClose}
            onDelete={handleDelete}
            deleting={deleting}
            canDelete={canWriteBookings}
            onVerifyPayment={canWriteBookings ? handleVerifyPayment : undefined}
            verifyingPayment={verifyingPayment}
            onRecollectPayment={canWriteBookings ? handleRecollectPayment : undefined}
            recollectingPayment={recollectingPayment}
            onSettlePayment={canWriteBookings ? handleSettlePayment : undefined}
            settlingPayment={settlingPayment}
            onUpdateStatus={canWriteBookings ? handleUpdateStatus : undefined}
            updatingStatus={updatingStatus}
            onSaveFollowUp={canWriteBookings ? handleSaveFollowUp : undefined}
            onChangeProvider={canWriteBookings ? handleChangeProvider : undefined}
            onChangeCustomer={canWriteBookings ? handleChangeCustomer : undefined}
            onRefresh={refresh}
        />
    );
}
