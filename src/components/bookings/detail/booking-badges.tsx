'use client';

import type { BookedService } from '@/features/bookedService/bookedServiceSlice';
import { AdminStatusBadge } from '@/components/admin/data-table';
import {
    bookingAmountTone,
    formatBookingAmount,
    formatPaymentMethodLabel,
    parseBookingAmount,
} from '@/lib/booking-display';
import {
    formatBookingJobStatusLabel,
    formatBookingPaymentStatusLabel,
} from '@/lib/booking-status';
import {
    getBookingJobStatusTone,
    getBookingPaymentMethodTone,
    getBookingPaymentStatusTone,
} from '@/lib/admin-status-badge';
import {
    customerObligationAmount,
    resolveBookingPaymentSettlement,
} from '@/lib/booking-payment-progress';
import { cn } from '@/lib/utils';

export function paymentAmountsFromBooking(booking: BookedService) {
    return {
        paymentCompleted: booking.paymentCompleted,
        payment_status: booking.payment_status,
        totalAmount: booking.totalAmount,
        subTotal: booking.subTotal,
        price: booking.price,
        quantity: booking.quantity,
        discount: booking.discount,
        status: booking.status,
        nextCycleDue: booking.nextCycleDue,
        currentPeriodStart: booking.currentPeriodStart,
        currentPeriodEnd: booking.currentPeriodEnd,
    };
}

export function JobStatusBadge({
    status,
    hireStage,
}: {
    status?: string;
    hireStage?: string | null;
}) {
    return (
        <AdminStatusBadge tone={getBookingJobStatusTone(status, hireStage)}>
            {formatBookingJobStatusLabel(status, hireStage)}
        </AdminStatusBadge>
    );
}

export function PaymentStatusBadge({ booking }: { booking: BookedService }) {
    const amounts = paymentAmountsFromBooking(booking);
    return (
        <AdminStatusBadge
            tone={getBookingPaymentStatusTone(booking.payment_status, booking.paymentCompleted, amounts)}
        >
            {formatBookingPaymentStatusLabel(booking.payment_status, booking.paymentCompleted, amounts)}
        </AdminStatusBadge>
    );
}

export function PaymentMethodBadge({ paymentType }: { paymentType?: string | null }) {
    const label = formatPaymentMethodLabel(paymentType);
    if (label === '—') return <span className="text-sm text-text-hint">—</span>;
    return <AdminStatusBadge tone={getBookingPaymentMethodTone(paymentType)}>{label}</AdminStatusBadge>;
}

/** Collected amount; shows "of <obligation>" when only partially paid. */
export function BookingAmount({ booking }: { booking: BookedService }) {
    const amounts = paymentAmountsFromBooking(booking);
    const collected = parseBookingAmount(booking.totalAmount ?? booking.price);
    const obligation = customerObligationAmount(amounts);
    const settlement = resolveBookingPaymentSettlement(amounts);
    const tone = bookingAmountTone(collected);
    const showPartial =
        settlement === 'partial' && collected != null && obligation > collected + 0.009;

    return (
        <span
            className={cn(
                'tabular-nums text-sm',
                tone === 'negative' && 'font-semibold text-rose-600',
                tone === 'positive' && 'font-semibold text-text-primary',
                tone !== 'negative' && tone !== 'positive' && 'font-medium text-text-secondary'
            )}
        >
            {showPartial ? (
                <span className="flex flex-col items-start gap-0.5">
                    <span>{formatBookingAmount(collected)}</span>
                    <span className="text-[11px] font-medium text-amber-800">
                        of {formatBookingAmount(obligation)}
                    </span>
                </span>
            ) : (
                formatBookingAmount(collected)
            )}
        </span>
    );
}
