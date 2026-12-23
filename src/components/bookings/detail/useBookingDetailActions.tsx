'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BookingSettlementPayload } from '@/app/admin/bookings/BookingSettlementPanel';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';
import { adminFetch } from '@/lib/admin-api';
import { SUPPORTS_BOOKING_REASSIGNMENT } from '@/lib/gcp-branch';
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

export interface DetailToast {
    message: string;
    variant: 'success' | 'error' | 'warning';
}

interface UseBookingDetailActionsOptions {
    bookingId: string | null;
    /** Called after the booking is deleted or the view should close. */
    onClose?: () => void;
    /** Called after any change so the parent list can refetch. */
    onChanged?: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
    return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Single source of truth for booking detail actions, shared by the drawer
 * (BookingDetailModal) and the full-page route (/admin/bookings/[id]).
 */
export function useBookingDetailActions({
    bookingId,
    onClose,
    onChanged,
}: UseBookingDetailActionsOptions) {
    const dispatch = useAppDispatch();
    const { canWriteBookings } = useAdminPermissions();
    const { single, loading } = useAppSelector((state) => state.bookedService);

    const [toast, setToast] = useState<DetailToast | null>(null);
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

    useEffect(() => {
        if (!toast) return;
        const timeoutId = window.setTimeout(() => setToast(null), 4000);
        return () => window.clearTimeout(timeoutId);
    }, [toast]);

    const refresh = useCallback(async () => {
        if (!bookingId) return;
        await dispatch(fetchBookingById(bookingId));
        onChanged?.();
    }, [bookingId, dispatch, onChanged]);

    const close = useCallback(() => {
        dispatch(clearSingle());
        onClose?.();
    }, [dispatch, onClose]);

    const handleDelete = useCallback(
        async (id: string) => {
            const label = booking?.serviceName || booking?.id || 'this booking';
            if (!confirm(`Delete booking for ${label}? This cannot be undone.`)) return;
            setDeleting(true);
            try {
                await dispatch(deleteBooking(id)).unwrap();
                close();
                onChanged?.();
            } catch (error: unknown) {
                setToast({ message: errorMessage(error, 'Failed to delete booking'), variant: 'error' });
            } finally {
                setDeleting(false);
            }
        },
        [booking?.id, booking?.serviceName, close, dispatch, onChanged]
    );

    const handleVerifyPayment = useCallback(
        async (id: string) => {
            setVerifyingPayment(true);
            try {
                await dispatch(verifyBookingPayment({ bookingId: id })).unwrap();
                setToast({
                    message: 'Chapa payment verified. Booking marked as paid.',
                    variant: 'success',
                });
                await refresh();
            } catch (error: unknown) {
                setToast({ message: errorMessage(error, 'Verification failed'), variant: 'error' });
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
                const result = await dispatch(recollectBookingPayment({ bookingId: id, mode })).unwrap();
                setToast({
                    message:
                        mode === 'wallet'
                            ? `Re-collected ETB ${result.amount.toFixed(2)} from customer wallet. You can complete the job now.`
                            : `Marked paid (admin) ETB ${result.amount.toFixed(2)}. Provider is credited when you set status to Completed.`,
                    variant: 'success',
                });
                await refresh();
            } catch (error: unknown) {
                setToast({
                    message: errorMessage(error, 'Failed to re-collect payment'),
                    variant: 'error',
                });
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
                const result = await dispatch(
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
                const parts = [
                    `Settlement saved. Platform ${result.settlement.platformCollected.toFixed(2)}, cash ${result.settlement.cashToProvider.toFixed(2)}, fee ${result.settlement.commissionFee.toFixed(2)}.`,
                ];
                if (result.payout.skipped === false) {
                    parts.push(`Wallet credited ETB ${result.payout.amount.toFixed(2)}.`);
                } else if (result.payout.reason === 'already_credited') {
                    parts.push('Wallet credit already on file (enable Replace to overwrite).');
                } else if (result.payout.reason === 'not_completed') {
                    parts.push('Complete the job to credit the provider wallet.');
                }
                setToast({ message: parts.join(' '), variant: 'success' });
                await refresh();
            } catch (error: unknown) {
                setToast({ message: errorMessage(error, 'Failed to settle payment'), variant: 'error' });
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
                const result = await dispatch(
                    updateBookingStatus({
                        bookingId: id,
                        status,
                        applyCommission: options?.applyCommission,
                        commissionPercent: options?.commissionPercent,
                        commissionAmount: options?.commissionAmount,
                    })
                ).unwrap();
                const payout = result.provider_payout;
                const clawback = result.provider_clawback;
                const refund = result.customer_refund;
                if (status === 'completed' && payout && payout.skipped === false) {
                    setToast({
                        message: `Job completed. Provider wallet credited ETB ${payout.amount.toFixed(2)}.`,
                        variant: 'success',
                    });
                } else if (status === 'completed' && payout?.skipped && payout.reason === 'unpaid') {
                    setToast({
                        message:
                            'Job completed without provider payout — mark as paid (or collect customer payment) first, then set Completed again or re-open completed.',
                        variant: 'warning',
                    });
                } else if (
                    status === 'completed' &&
                    payout?.skipped &&
                    payout.reason === 'already_credited'
                ) {
                    setToast({
                        message: 'Job completed. Provider payout was already recorded.',
                        variant: 'success',
                    });
                } else if (
                    status === 'rejected' &&
                    (clawback?.skipped === false || refund?.skipped === false)
                ) {
                    const parts: string[] = ['Job rejected.'];
                    if (clawback && clawback.skipped === false) {
                        parts.push(`Provider payout reversed ETB ${clawback.amount.toFixed(2)}.`);
                    }
                    if (refund && refund.skipped === false) {
                        parts.push(`Customer refunded ETB ${refund.amount.toFixed(2)}.`);
                    }
                    setToast({ message: parts.join(' '), variant: 'success' });
                } else if (clawback && clawback.skipped === false) {
                    setToast({
                        message: `Job status updated. Provider completion payout reversed ETB ${clawback.amount.toFixed(2)}.`,
                        variant: 'success',
                    });
                } else {
                    setToast({ message: 'Job status updated.', variant: 'success' });
                }
                await refresh();
            } catch (error: unknown) {
                setToast({
                    message: errorMessage(error, 'Failed to update job status'),
                    variant: 'error',
                });
            } finally {
                setUpdatingStatus(false);
            }
        },
        [dispatch, refresh]
    );

    const handleSaveFollowUp = useCallback(
        async (id: string, note: string) => {
            const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(id)}/note`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ adminNote: note || null }),
            });
            const payload = (await response.json()) as {
                error?: string;
                detail?: string;
                data?: { adminNote?: string | null; admin_note?: string | null };
            };
            if (!response.ok) {
                throw new Error(payload.error || payload.detail || 'Failed to save follow-up');
            }
            dispatch(
                setBookingAdminNote({
                    id,
                    admin_note: payload.data?.adminNote ?? payload.data?.admin_note ?? (note || null),
                })
            );
            onChanged?.();
        },
        [dispatch, onChanged]
    );

    const handleChangeProvider = useCallback(
        async (id: string, providerId: string) => {
            if (!SUPPORTS_BOOKING_REASSIGNMENT) {
                throw new Error('Changing the booking provider is not supported by the staging backend yet.');
            }
            const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ providerId }),
            });
            const payload = (await response.json()) as { error?: string; detail?: string };
            if (!response.ok) {
                throw new Error(payload.error || payload.detail || 'Failed to change provider');
            }
            await refresh();
        },
        [refresh]
    );

    const handleChangeCustomer = useCallback(
        async (id: string, customerId: string) => {
            if (!SUPPORTS_BOOKING_REASSIGNMENT) {
                throw new Error('Changing the booking customer is not supported by the staging backend yet.');
            }
            const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ customerId }),
            });
            const payload = (await response.json()) as { error?: string; detail?: string };
            if (!response.ok) {
                throw new Error(payload.error || payload.detail || 'Failed to change customer');
            }
            await refresh();
        },
        [refresh]
    );

    return {
        open,
        booking,
        loading,
        toast,
        canWriteBookings,
        close,
        deleting,
        verifyingPayment,
        recollectingPayment,
        settlingPayment,
        updatingStatus,
        handleDelete,
        handleVerifyPayment,
        handleRecollectPayment,
        handleSettlePayment,
        handleUpdateStatus,
        handleSaveFollowUp,
        handleChangeProvider,
        handleChangeCustomer,
    };
}

export function DetailToastView({ toast }: { toast: DetailToast | null }) {
    if (!toast) return null;
    const tone =
        toast.variant === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : toast.variant === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-red-200 bg-red-50 text-red-700';
    return (
        <div className="fixed right-6 top-6 z-120" role="status" aria-live="polite">
            <div className={`max-w-md rounded-lg border px-4 py-3 text-sm font-semibold shadow-xl ${tone}`}>
                {toast.message}
            </div>
        </div>
    );
}
