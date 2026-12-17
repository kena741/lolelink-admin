'use client';

import { useState } from 'react';
import { Archive, Briefcase, Bug, Eye, Loader2, Trash2 } from 'lucide-react';
import { StorageImage } from '@/components/StorageImage';
import { AdminNoteField } from '@/components/AdminNoteField';
import { AdminIconActionButton } from '@/components/admin/data-table';
import {
    BookingAmount,
    JobStatusBadge,
    PaymentMethodBadge,
    PaymentStatusBadge,
} from '@/components/bookings/detail/booking-badges';
import {
    getBookingCustomerDisplayName,
    getBookingProviderDisplayName,
    type BookedService,
} from '@/features/bookedService/bookedServiceSlice';
import { isAdminBookerBooking } from '@/lib/admin-booker-customer';
import {
    formatBookingShortId,
    formatBookingTableDate,
    getBookingAnomalies,
    resolveBookingServiceImage,
    resolveBookingServiceName,
    sanitizePersonDisplayName,
} from '@/lib/booking-display';
import { isRecurringBooking } from '@/lib/recurring-payments';
import { cn } from '@/lib/utils';
import { BookingFlagsCell } from './BookingFlagsCell';

interface KanbanColumn {
    id: string;
    title: string;
    hint: string;
    statuses: string[];
    accent: string;
}

/** Every BookedServiceStatus lands in exactly one column. */
const COLUMNS: KanbanColumn[] = [
    {
        id: 'awaiting',
        title: 'Awaiting provider',
        hint: 'Needs provider response',
        statuses: ['pending', 'pending_approval'],
        accent: 'bg-amber-500',
    },
    {
        id: 'scheduled',
        title: 'Accepted',
        hint: 'Provider confirmed',
        statuses: ['accepted', 'admin_paid'],
        accent: 'bg-sky-500',
    },
    {
        id: 'active',
        title: 'In progress',
        hint: 'On the way, working or held',
        statuses: ['on_the_way', 'in_progress', 'hold', 'pending_extra_payment'],
        accent: 'bg-primary',
    },
    {
        id: 'completed',
        title: 'Completed',
        hint: 'Job finished',
        statuses: ['completed'],
        accent: 'bg-emerald-600',
    },
    {
        id: 'rejected',
        title: 'Rejected',
        hint: 'Declined or refunded',
        statuses: ['rejected'],
        accent: 'bg-destructive',
    },
];

const OTHER_COLUMN: KanbanColumn = {
    id: 'other',
    title: 'Other',
    hint: 'Unrecognised status',
    statuses: [],
    accent: 'bg-text-hint',
};

const PAGE_STEP = 20;

function columnFor(status: string | undefined | null): string {
    const normalized = (status ?? '').toLowerCase();
    return COLUMNS.find((column) => column.statuses.includes(normalized))?.id ?? OTHER_COLUMN.id;
}

interface BookingsKanbanProps {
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

function BookingCard({
    booking,
    deleting,
    canWriteBookings,
    isLocalhost,
    onOpenDetail,
    onOpenIssues,
    onDelete,
    onDebug,
    onSaveFollowUp,
}: { booking: BookedService; deleting: boolean } & Omit<
    BookingsKanbanProps,
    'bookings' | 'loading' | 'deletingId'
>) {
    const record = booking as unknown as Record<string, unknown>;
    const anomalies = getBookingAnomalies(record);
    const hasError = anomalies.some((item) => item.severity === 'error');
    const hasWarning = anomalies.some((item) => item.severity === 'warning');
    const serviceName = resolveBookingServiceName(record);
    const serviceImage = resolveBookingServiceImage(record);
    const customerName =
        sanitizePersonDisplayName(getBookingCustomerDisplayName(booking)) || 'Unknown customer';
    const providerName =
        sanitizePersonDisplayName(getBookingProviderDisplayName(booking)) || 'Unknown provider';
    const isArchived = booking.is_archived === true;

    return (
        <article
            tabIndex={0}
            onClick={() => onOpenDetail(booking.id)}
            onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpenDetail(booking.id);
                }
            }}
            aria-label={`Booking ${formatBookingShortId(booking.id)} · ${serviceName}`}
            className={cn(
                'group flex cursor-pointer flex-col gap-3 rounded-xl border bg-card p-3 transition-shadow duration-150',
                'hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                hasError
                    ? 'border-rose-300'
                    : hasWarning
                      ? 'border-amber-300'
                      : 'border-border',
                isArchived && 'opacity-75'
            )}
        >
            <header className="flex items-start gap-2.5">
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
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-text-primary" title={serviceName}>
                        {serviceName}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span
                            className="font-mono text-[11px] font-semibold text-primary"
                            title={booking.id}
                        >
                            #{formatBookingShortId(booking.id)}
                        </span>
                        {isRecurringBooking(booking) ? (
                            <span
                                className={cn(
                                    'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                    booking.nextCycleDue === true
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-secondary text-accent'
                                )}
                            >
                                {booking.nextCycleDue === true ? 'Cycle due' : 'Recurring'}
                            </span>
                        ) : null}
                        {isArchived ? (
                            <span
                                className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-text-secondary"
                                title={booking.archive_note ?? 'Archived'}
                            >
                                <Archive className="h-3 w-3" aria-hidden />
                                Archived
                            </span>
                        ) : null}
                    </div>
                </div>
                <div className="shrink-0 text-right">
                    <BookingAmount booking={booking} />
                </div>
            </header>

            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
                <dt className="text-text-secondary">Customer</dt>
                <dd className="min-w-0 truncate font-medium text-text-primary" title={customerName}>
                    {customerName}
                    {isAdminBookerBooking(booking) ? (
                        <span className="ml-1.5 rounded bg-secondary px-1 py-0.5 text-[10px] font-semibold text-accent">
                            Admin booked
                        </span>
                    ) : null}
                </dd>
                <dt className="text-text-secondary">Provider</dt>
                <dd className="min-w-0 truncate font-medium text-text-primary" title={providerName}>
                    {providerName}
                </dd>
            </dl>

            <div className="flex flex-wrap items-center gap-1.5">
                <JobStatusBadge status={booking.status} />
                <PaymentStatusBadge booking={booking} />
                <PaymentMethodBadge paymentType={booking.paymentType} />
            </div>

            <div onClick={(event) => event.stopPropagation()} className="text-[12px]">
                {onSaveFollowUp ? (
                    <AdminNoteField
                        display="text"
                        value={booking.admin_note ?? ''}
                        disabled={!canWriteBookings}
                        onSave={async (note) => {
                            await onSaveFollowUp(booking.id, note);
                        }}
                    />
                ) : booking.admin_note?.trim() ? (
                    <p className="truncate text-text-secondary">{booking.admin_note.trim()}</p>
                ) : null}
            </div>

            <footer
                className="flex items-center justify-between gap-2 border-t border-border pt-2"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="flex min-w-0 items-center gap-2">
                    <BookingFlagsCell booking={booking} onOpenIssues={onOpenIssues} />
                    <span className="truncate text-[11px] text-text-secondary">
                        {formatBookingTableDate(booking.createdAt)}
                    </span>
                </div>
                <div className="flex items-center gap-1">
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
                            disabled={deleting}
                            aria-label="Delete booking"
                        >
                            {deleting ? (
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
            </footer>
        </article>
    );
}

export function BookingsKanban({
    bookings,
    loading,
    deletingId,
    ...cardProps
}: BookingsKanbanProps) {
    const [limits, setLimits] = useState<Record<string, number>>({});

    if (loading && bookings.length === 0) {
        return (
            <div className="grid gap-4 overflow-x-auto pb-2 md:grid-cols-3 xl:grid-cols-5" aria-hidden>
                {COLUMNS.map((column) => (
                    <div key={column.id} className="space-y-3 rounded-xl bg-muted/60 p-3">
                        <div className="h-4 w-28 animate-pulse rounded bg-muted" />
                        {Array.from({ length: 3 }).map((_, index) => (
                            <div key={index} className="h-36 animate-pulse rounded-xl bg-card" />
                        ))}
                    </div>
                ))}
            </div>
        );
    }

    if (!loading && bookings.length === 0) {
        return (
            <div className="rounded-xl border border-border bg-card px-6 py-16 text-center">
                <p className="text-base font-medium text-text-primary">No bookings match</p>
                <p className="mt-1 text-sm text-text-secondary">
                    Try a different search, clear filters, or show archived bookings.
                </p>
            </div>
        );
    }

    const grouped = new Map<string, BookedService[]>();
    for (const booking of bookings) {
        const key = columnFor(booking.status);
        const list = grouped.get(key);
        if (list) list.push(booking);
        else grouped.set(key, [booking]);
    }

    const columns = grouped.has(OTHER_COLUMN.id) ? [...COLUMNS, OTHER_COLUMN] : COLUMNS;

    return (
        <div
            className="flex items-start gap-4 overflow-x-auto pb-3"
            role="list"
            aria-label="Bookings by job status"
        >
            {columns.map((column) => {
                const items = grouped.get(column.id) ?? [];
                const limit = limits[column.id] ?? PAGE_STEP;
                const visible = items.slice(0, limit);
                return (
                    <section
                        key={column.id}
                        role="listitem"
                        aria-label={`${column.title}, ${items.length} bookings`}
                        className="flex w-80 shrink-0 flex-col gap-3 rounded-xl border border-border bg-muted/50 p-3"
                    >
                        <header className="flex items-center justify-between gap-2 px-1">
                            <div className="flex min-w-0 items-center gap-2">
                                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', column.accent)} />
                                <div className="min-w-0">
                                    <h3 className="truncate text-[13px] font-semibold text-text-primary">
                                        {column.title}
                                    </h3>
                                    <p className="truncate text-[11px] text-text-secondary">{column.hint}</p>
                                </div>
                            </div>
                            <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                                {items.length}
                            </span>
                        </header>

                        {items.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-border px-3 py-8 text-center text-[12px] text-text-hint">
                                No bookings
                            </p>
                        ) : (
                            <div className="flex flex-col gap-3">
                                {visible.map((booking) => (
                                    <BookingCard
                                        key={booking.id}
                                        booking={booking}
                                        deleting={deletingId === booking.id}
                                        {...cardProps}
                                    />
                                ))}
                                {items.length > visible.length ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setLimits((prev) => ({
                                                ...prev,
                                                [column.id]: limit + PAGE_STEP,
                                            }))
                                        }
                                        className="h-9 rounded-full border border-border bg-card text-[12px] font-semibold text-text-primary transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        Show {Math.min(PAGE_STEP, items.length - visible.length)} more
                                        <span className="ml-1 text-text-secondary tabular-nums">
                                            ({items.length - visible.length} left)
                                        </span>
                                    </button>
                                ) : null}
                            </div>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
