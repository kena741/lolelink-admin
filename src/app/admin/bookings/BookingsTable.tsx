'use client';

import { StorageImage } from '@/components/StorageImage';
import { Archive, Briefcase, Bug, Eye, Loader2, Trash2 } from 'lucide-react';
import {
    getBookingCustomerDisplayName,
    getBookingProviderDisplayName,
    type BookedService,
} from '@/features/bookedService/bookedServiceSlice';
import { isAdminBookerBooking } from '@/lib/admin-booker-customer';
import {
    formatBookingAmount,
    formatBookingTableDate,
    formatPaymentMethodLabel,
    getBookingAnomalies,
    bookingAmountTone,
    parseBookingAmount,
    resolveBookingServiceImage,
    resolveBookingServiceName,
    sanitizePersonDisplayName,
    formatBookingShortId,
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
import { BookingFlagsCell } from './BookingFlagsCell';
import {
    AdminDataTableEmpty,
    AdminIconActionButton,
    AdminStatusBadge,
    AdminTableShell,
} from '@/components/admin/data-table';
import { AdminNoteField } from '@/components/AdminNoteField';
import { cn } from '@/lib/utils';
import { isRecurringBooking } from '@/lib/recurring-payments';
import {
    customerObligationAmount,
    resolveBookingPaymentSettlement,
} from '@/lib/booking-payment-progress';

function JobStatusBadge({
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

function paymentAmountsFromBooking(booking: BookedService) {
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

function PaymentStatusBadge({
    paymentStatus,
    paymentCompleted,
    booking,
}: {
    paymentStatus?: string | null;
    paymentCompleted?: boolean | null;
    booking: BookedService;
}) {
    const amounts = paymentAmountsFromBooking(booking);
    return (
        <AdminStatusBadge tone={getBookingPaymentStatusTone(paymentStatus, paymentCompleted, amounts)}>
            {formatBookingPaymentStatusLabel(paymentStatus, paymentCompleted, amounts)}
        </AdminStatusBadge>
    );
}

function PaymentMethodBadge({ paymentType }: { paymentType?: string | null }) {
    const label = formatPaymentMethodLabel(paymentType);
    if (label === '—') return <span className="text-sm text-text-hint">—</span>;

    return <AdminStatusBadge tone={getBookingPaymentMethodTone(paymentType)}>{label}</AdminStatusBadge>;
}

function BookingAmount({ booking }: { booking: BookedService }) {
    const amounts = paymentAmountsFromBooking(booking);
    const collected = parseBookingAmount(booking.totalAmount ?? booking.price);
    const obligation = customerObligationAmount(amounts);
    const settlement = resolveBookingPaymentSettlement(amounts);
    const tone = bookingAmountTone(collected);
    const showPartial =
        settlement === 'partial' &&
        collected != null &&
        obligation > collected + 0.009;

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

function PersonCell({
    name,
    meta,
    badge,
}: {
    name: string;
    meta?: string;
    badge?: string;
}) {
    const initial = name.trim().charAt(0).toUpperCase() || '?';
    return (
        <div className="flex min-w-0 max-w-44 items-start gap-2.5">
            <span
                aria-hidden
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-text-secondary ring-1 ring-border"
            >
                {initial}
            </span>
            <div className="min-w-0">
                <div className="truncate text-sm font-medium text-text-primary" title={name}>
                    {name}
                </div>
                {badge ? (
                    <span className="mt-0.5 inline-flex rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-accent ring-1 ring-border">
                        {badge}
                    </span>
                ) : null}
                {meta ? (
                    <div className="mt-0.5 truncate text-xs text-text-secondary" title={meta}>
                        {meta}
                    </div>
                ) : null}
            </div>
        </div>
    );
}

function TableSkeleton({ rows = 8 }: { rows?: number }) {
    return (
        <div className="divide-y divide-border" aria-hidden>
            {Array.from({ length: rows }).map((_, index) => (
                <div key={index} className="flex items-center gap-4 px-4 py-4">
                    <div className="h-3 w-12 animate-pulse rounded bg-muted" />
                    <div className="h-8 w-8 animate-pulse rounded-full bg-muted" />
                    <div className="h-3 flex-1 animate-pulse rounded bg-muted" />
                    <div className="h-3 w-20 animate-pulse rounded bg-muted" />
                    <div className="h-3 w-16 animate-pulse rounded bg-muted" />
                    <div className="h-6 w-20 animate-pulse rounded-full bg-muted" />
                </div>
            ))}
        </div>
    );
}

interface BookingsTableProps {
    bookings: BookedService[];
    loading: boolean;
    deletingId: string | null;
    canWriteBookings: boolean;
    isLocalhost: boolean;
    onOpenDetail: (id: string) => void;
    onOpenIssues: (id: string) => void;
    onDelete: (id: string) => void;
    onDebug: (id: string) => void;
    onSaveFollowUp?: (id: string, note: string) => Promise<void>;
}

export function BookingsTable({
    bookings,
    loading,
    deletingId,
    canWriteBookings,
    isLocalhost,
    onOpenDetail,
    onOpenIssues,
    onDelete,
    onDebug,
    onSaveFollowUp,
}: BookingsTableProps) {
    if (loading && bookings.length === 0) {
        return (
            <AdminTableShell>
                <TableSkeleton />
            </AdminTableShell>
        );
    }

    if (!loading && bookings.length === 0) {
        return (
            <AdminTableShell>
                <AdminDataTableEmpty
                    title="No bookings match"
                    description="Try a different search, clear filters, or show archived bookings."
                />
            </AdminTableShell>
        );
    }

    return (
        <AdminTableShell className="shadow-none">
            <div className="overflow-x-auto">
                <table className="w-full min-w-295 border-collapse text-left">
                    <thead>
                        <tr className="border-b border-border bg-muted/60">
                            {[
                                'Booking',
                                'Service',
                                'Customer',
                                'Provider',
                                'Amount',
                                'Pay',
                                'Job',
                                'Payment',
                                'Follow-up',
                                'Flags',
                                'Created',
                                '',
                            ].map((heading) => (
                                <th
                                    key={heading || 'actions'}
                                    scope="col"
                                    className="sticky top-0 z-10 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-text-secondary first:pl-4 last:pr-4"
                                >
                                    {heading}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {bookings.map((booking) => {
                            const bookingRecord = booking as unknown as Record<string, unknown>;
                            const anomalies = getBookingAnomalies(bookingRecord);
                            const hasErrorFlag = anomalies.some((item) => item.severity === 'error');
                            const hasWarningFlag = anomalies.some((item) => item.severity === 'warning');
                            const serviceName = resolveBookingServiceName(bookingRecord);
                            const serviceImage = resolveBookingServiceImage(bookingRecord);
                            const providerName =
                                sanitizePersonDisplayName(getBookingProviderDisplayName(booking)) ||
                                'Unknown provider';
                            const customerName =
                                sanitizePersonDisplayName(getBookingCustomerDisplayName(booking)) ||
                                'Unknown customer';
                            const isArchived = booking.is_archived === true;
                            const isDeleting = deletingId === booking.id;

                            return (
                                <tr
                                    key={booking.id}
                                    tabIndex={0}
                                    onClick={() => onOpenDetail(booking.id)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter' || event.key === ' ') {
                                            event.preventDefault();
                                            onOpenDetail(booking.id);
                                        }
                                    }}
                                    className={cn(
                                        'group cursor-pointer transition-colors duration-150',
                                        'focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                                        isArchived && 'opacity-75',
                                        hasErrorFlag
                                            ? 'bg-rose-50/40 hover:bg-rose-50/70'
                                            : hasWarningFlag
                                              ? 'bg-amber-50/30 hover:bg-amber-50/55'
                                              : 'bg-card hover:bg-muted/50'
                                    )}
                                >
                                    <td className="px-3 py-3 pl-4 align-middle">
                                        <div className="flex flex-col gap-1">
                                            <span
                                                className="font-mono text-xs font-semibold text-primary group-hover:text-accent"
                                                title={booking.id}
                                            >
                                                #{formatBookingShortId(booking.id)}
                                            </span>
                                            {isArchived ? (
                                                <span
                                                    className="inline-flex w-fit items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-text-secondary"
                                                    title={booking.archive_note ?? 'Archived'}
                                                >
                                                    <Archive className="h-3 w-3" aria-hidden />
                                                    Archived
                                                </span>
                                            ) : null}
                                        </div>
                                    </td>
                                    <td className="px-3 py-3 align-middle">
                                        <div className="flex min-w-0 max-w-60 items-center gap-2.5">
                                            {serviceImage ? (
                                                <StorageImage
                                                    src={serviceImage}
                                                    alt=""
                                                    width={36}
                                                    height={36}
                                                    className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-border"
                                                />
                                            ) : (
                                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted ring-1 ring-border">
                                                    <Briefcase className="h-4 w-4 text-text-hint" aria-hidden />
                                                </div>
                                            )}
                                            <div className="min-w-0">
                                                <span
                                                    className="block min-w-0 truncate text-sm font-medium text-text-primary"
                                                    title={serviceName}
                                                >
                                                    {serviceName}
                                                </span>
                                                {isRecurringBooking(booking) ? (
                                                    <span
                                                        className={cn(
                                                            'mt-0.5 inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                                            booking.nextCycleDue === true
                                                                ? 'bg-amber-100 text-amber-800'
                                                                : 'bg-secondary text-accent'
                                                        )}
                                                    >
                                                        {booking.nextCycleDue === true ? 'Cycle due' : 'Recurring'}
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-3 py-3 align-middle">
                                        <PersonCell
                                            name={customerName}
                                            meta={
                                                isAdminBookerBooking(booking)
                                                    ? undefined
                                                    : booking.email || booking.phoneNumber || undefined
                                            }
                                            badge={isAdminBookerBooking(booking) ? 'Admin booked' : undefined}
                                        />
                                    </td>
                                    <td className="px-3 py-3 align-middle">
                                        <PersonCell name={providerName} />
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-3 align-middle">
                                        <BookingAmount booking={booking} />
                                    </td>
                                    <td className="px-3 py-3 align-middle">
                                        <PaymentMethodBadge paymentType={booking.paymentType} />
                                    </td>
                                    <td className="px-3 py-3 align-middle">
                                        <JobStatusBadge
                                            status={booking.status}
                                            hireStage={booking.hire_stage}
                                        />
                                    </td>
                                    <td className="px-3 py-3 align-middle">
                                        <PaymentStatusBadge
                                            paymentStatus={booking.payment_status}
                                            paymentCompleted={booking.paymentCompleted}
                                            booking={booking}
                                        />
                                    </td>
                                    <td
                                        className="px-3 py-3 align-middle"
                                        onClick={(event) => event.stopPropagation()}
                                    >
                                        {onSaveFollowUp ? (
                                            <AdminNoteField
                                                display="text"
                                                value={booking.admin_note ?? ''}
                                                disabled={!canWriteBookings}
                                                onSave={async (note) => {
                                                    await onSaveFollowUp(booking.id, note);
                                                }}
                                            />
                                        ) : (
                                            <span className="max-w-40 truncate text-sm text-text-secondary">
                                                {booking.admin_note?.trim() || '—'}
                                            </span>
                                        )}
                                    </td>
                                    <td
                                        className="whitespace-nowrap px-3 py-3 align-middle"
                                        onClick={(event) => event.stopPropagation()}
                                    >
                                        <BookingFlagsCell booking={booking} onOpenIssues={onOpenIssues} />
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-3 align-middle text-xs text-text-secondary">
                                        {formatBookingTableDate(booking.createdAt)}
                                    </td>
                                    <td
                                        className="px-3 py-3 pr-4 align-middle"
                                        onClick={(event) => event.stopPropagation()}
                                    >
                                        <div className="flex items-center justify-end gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                                            <AdminIconActionButton
                                                onClick={() => onOpenDetail(booking.id)}
                                                aria-label="View booking details"
                                            >
                                                <Eye className="h-4 w-4" />
                                            </AdminIconActionButton>
                                            {canWriteBookings ? (
                                                <AdminIconActionButton
                                                    tone="danger"
                                                    onClick={() => onDelete(booking.id)}
                                                    disabled={isDeleting}
                                                    aria-label="Delete booking"
                                                >
                                                    {isDeleting ? (
                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="h-4 w-4" />
                                                    )}
                                                </AdminIconActionButton>
                                            ) : null}
                                            {isLocalhost ? (
                                                <AdminIconActionButton
                                                    tone="info"
                                                    onClick={() => onDebug(booking.id)}
                                                    aria-label="Debug booking"
                                                >
                                                    <Bug className="h-4 w-4" />
                                                </AdminIconActionButton>
                                            ) : null}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </AdminTableShell>
    );
}
