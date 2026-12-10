'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageSquare, Plus } from 'lucide-react';
import { adminFetch } from '@/lib/admin-api';
import {
    formatBookingAmount,
    formatBookingShortId,
    resolveBookingServiceName,
} from '@/lib/booking-display';
import {
    HIRE_STAGE_LABELS,
    type HireStage,
    isTestingOverdue,
    resolveHireStage,
    testingCountdownLabel,
} from '@/lib/booking-hire-stage';
import {
    getBookingCustomerDisplayName,
    getBookingProviderDisplayName,
    type BookedService,
} from '@/features/bookedService/bookedServiceSlice';
import { cn } from '@/lib/utils';

export interface LookingJobRequest {
    id: string;
    createdAt?: string | null;
    title?: string | null;
    description?: string | null;
    status?: string | null;
    accepted?: boolean | null;
    price?: string | null;
    customerId?: string | null;
    customerDisplayName?: string | null;
    customerDisplayPhone?: string | null;
    needs_discussion?: boolean | null;
    bidList?: unknown[] | null;
    serviceModelList?: Array<{ serviceName?: string | null }> | null;
}

interface BookingsKanbanProps {
    bookings: BookedService[];
    query: string;
    discussionOnly: boolean;
    canWrite: boolean;
    onOpenBooking: (id: string) => void;
    onCreateFromLooking: (job: LookingJobRequest) => void;
    onRefresh: () => void;
}

type KanbanColumnId = 'looking' | HireStage;

const COLUMNS: Array<{ id: KanbanColumnId; label: string }> = [
    { id: 'looking', label: 'Looking' },
    { id: 'upcoming', label: HIRE_STAGE_LABELS.upcoming },
    { id: 'testing', label: HIRE_STAGE_LABELS.testing },
    { id: 'hired', label: HIRE_STAGE_LABELS.hired },
];

function matchesQuery(text: string, q: string): boolean {
    return !q || text.toLowerCase().includes(q);
}

function DiscussionToggle({
    active,
    disabled,
    onToggle,
}: {
    active: boolean;
    disabled?: boolean;
    onToggle: () => void;
}) {
    return (
        <button
            type="button"
            disabled={disabled}
            title={active ? 'Clear needs discussion' : 'Mark needs discussion'}
            aria-pressed={active}
            onClick={(e) => {
                e.stopPropagation();
                onToggle();
            }}
            className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-md border text-xs transition-colors',
                active
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-border bg-background text-text-hint hover:bg-muted',
                disabled && 'opacity-50'
            )}
        >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden />
        </button>
    );
}

export function BookingsKanban({
    bookings,
    query,
    discussionOnly,
    canWrite,
    onOpenBooking,
    onCreateFromLooking,
    onRefresh,
}: BookingsKanbanProps) {
    const [looking, setLooking] = useState<LookingJobRequest[]>([]);
    const [loadingLooking, setLoadingLooking] = useState(true);
    const [lookingError, setLookingError] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);

    const linkedJobRequestIds = useMemo(() => {
        const ids = new Set<string>();
        for (const b of bookings) {
            const jr = (b.job_request_id ?? '').trim();
            if (jr) ids.add(jr);
        }
        return ids;
    }, [bookings]);

    const loadLooking = useCallback(async () => {
        setLoadingLooking(true);
        setLookingError(null);
        try {
            const response = await adminFetch('/api/job-requests', { method: 'GET' });
            const payload = (await response.json()) as {
                data?: LookingJobRequest[];
                error?: string;
            };
            if (!response.ok) throw new Error(payload.error || 'Failed to load job requests');
            setLooking(payload.data ?? []);
        } catch (e: unknown) {
            setLooking([]);
            setLookingError(e instanceof Error ? e.message : 'Failed to load Looking');
        } finally {
            setLoadingLooking(false);
        }
    }, []);

    useEffect(() => {
        void loadLooking();
    }, [loadLooking]);

    const lookingCards = useMemo(() => {
        const q = query.trim().toLowerCase();
        return looking.filter((job) => {
            const status = (job.status || 'pending').toLowerCase();
            if (status === 'rejected') return false;
            if (status !== 'pending' && status !== 'accepted') return false;
            if (linkedJobRequestIds.has(job.id)) return false;
            if (discussionOnly && job.needs_discussion !== true) return false;
            const hay = [
                job.title,
                job.description,
                job.customerDisplayName,
                job.customerDisplayPhone,
                job.serviceModelList?.[0]?.serviceName,
                job.id,
            ]
                .filter(Boolean)
                .join(' ');
            return matchesQuery(hay, q);
        });
    }, [looking, linkedJobRequestIds, query, discussionOnly]);

    const bookingByStage = useMemo(() => {
        const q = query.trim().toLowerCase();
        const map: Record<HireStage, BookedService[]> = {
            upcoming: [],
            testing: [],
            hired: [],
        };
        for (const b of bookings) {
            if (b.is_archived === true) continue;
            if (discussionOnly && b.needs_discussion !== true) continue;
            const stage = resolveHireStage(b);
            const hay = [
                b.id,
                formatBookingShortId(b.id),
                getBookingCustomerDisplayName(b),
                getBookingProviderDisplayName(b),
                resolveBookingServiceName(b as unknown as Record<string, unknown>),
                b.status,
            ]
                .filter(Boolean)
                .join(' ');
            if (!matchesQuery(hay, q)) continue;
            map[stage].push(b);
        }
        return map;
    }, [bookings, query, discussionOnly]);

    async function patchBooking(id: string, body: Record<string, unknown>) {
        setBusyId(id);
        try {
            const response = await adminFetch(`/api/admin/bookings/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const payload = (await response.json()) as { error?: string };
            if (!response.ok) throw new Error(payload.error || 'Update failed');
            onRefresh();
        } catch (e: unknown) {
            setLookingError(e instanceof Error ? e.message : 'Update failed');
        } finally {
            setBusyId(null);
        }
    }

    async function patchJobDiscussion(id: string, needs_discussion: boolean) {
        setBusyId(id);
        try {
            const response = await adminFetch('/api/job-requests', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, needs_discussion }),
            });
            const payload = (await response.json()) as { error?: string };
            if (!response.ok) throw new Error(payload.error || 'Update failed');
            await loadLooking();
        } catch (e: unknown) {
            setLookingError(e instanceof Error ? e.message : 'Update failed');
        } finally {
            setBusyId(null);
        }
    }

    const counts: Record<KanbanColumnId, number> = {
        looking: lookingCards.length,
        upcoming: bookingByStage.upcoming.length,
        testing: bookingByStage.testing.length,
        hired: bookingByStage.hired.length,
    };

    const testingOverdueCount = bookingByStage.testing.filter((b) =>
        isTestingOverdue(b.testing_ends_at)
    ).length;

    return (
        <div className="space-y-3">
            {lookingError ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {lookingError}
                </p>
            ) : null}
            <div className="flex gap-3 overflow-x-auto pb-2">
                {COLUMNS.map((col) => (
                    <section
                        key={col.id}
                        className="flex w-72 shrink-0 flex-col rounded-xl border border-border bg-muted/20"
                    >
                        <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
                            <h3 className="text-sm font-semibold text-text-primary">{col.label}</h3>
                            <div className="flex items-center gap-1.5">
                                {col.id === 'testing' && testingOverdueCount > 0 ? (
                                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-900">
                                        {testingOverdueCount} overdue
                                    </span>
                                ) : null}
                                <span className="tabular-nums text-xs text-text-hint">{counts[col.id]}</span>
                            </div>
                        </header>
                        <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto p-2">
                            {col.id === 'looking' ? (
                                loadingLooking ? (
                                    <p className="px-2 py-4 text-center text-xs text-text-hint">Loading…</p>
                                ) : lookingCards.length === 0 ? (
                                    <p className="px-2 py-4 text-center text-xs text-text-hint">No looking requests</p>
                                ) : (
                                    lookingCards.map((job) => {
                                        const bids = Array.isArray(job.bidList) ? job.bidList.length : 0;
                                        const status = (job.status || 'pending').toLowerCase();
                                        return (
                                            <article
                                                key={job.id}
                                                className="rounded-lg border border-border bg-card p-3 shadow-sm"
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-semibold text-text-primary">
                                                            {job.title || job.description || 'Untitled'}
                                                        </p>
                                                        <p className="mt-0.5 truncate text-xs text-text-secondary">
                                                            {job.customerDisplayName?.trim() || 'Customer'}
                                                        </p>
                                                    </div>
                                                    {canWrite ? (
                                                        <DiscussionToggle
                                                            active={job.needs_discussion === true}
                                                            disabled={busyId === job.id}
                                                            onToggle={() =>
                                                                void patchJobDiscussion(
                                                                    job.id,
                                                                    job.needs_discussion !== true
                                                                )
                                                            }
                                                        />
                                                    ) : null}
                                                </div>
                                                <p className="mt-2 text-xs text-text-hint">
                                                    {job.serviceModelList?.[0]?.serviceName || '—'} ·{' '}
                                                    {status === 'accepted' ? 'Open' : 'Pending'} · {bids} bid
                                                    {bids === 1 ? '' : 's'}
                                                </p>
                                                {job.price ? (
                                                    <p className="mt-1 text-xs font-medium tabular-nums text-text-primary">
                                                        {formatBookingAmount(job.price)}
                                                    </p>
                                                ) : null}
                                                {canWrite ? (
                                                    <button
                                                        type="button"
                                                        className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background text-xs font-semibold text-text-primary hover:bg-muted"
                                                        onClick={() => onCreateFromLooking(job)}
                                                    >
                                                        <Plus className="h-3.5 w-3.5" aria-hidden />
                                                        Create booking
                                                    </button>
                                                ) : null}
                                            </article>
                                        );
                                    })
                                )
                            ) : bookingByStage[col.id].length === 0 ? (
                                <p className="px-2 py-4 text-center text-xs text-text-hint">Empty</p>
                            ) : (
                                bookingByStage[col.id].map((booking) => {
                                    const stage = resolveHireStage(booking);
                                    const overdue =
                                        stage === 'testing' &&
                                        isTestingOverdue(booking.testing_ends_at);
                                    const countdown =
                                        stage === 'testing'
                                            ? testingCountdownLabel(booking.testing_ends_at)
                                            : null;
                                    return (
                                        <article
                                            key={booking.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => onOpenBooking(booking.id)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    onOpenBooking(booking.id);
                                                }
                                            }}
                                            className={cn(
                                                'cursor-pointer rounded-lg border bg-card p-3 text-left shadow-sm transition-colors hover:border-primary/40',
                                                overdue ? 'border-amber-300' : 'border-border'
                                            )}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="font-mono text-[11px] text-text-hint">
                                                        #{formatBookingShortId(booking.id)}
                                                    </p>
                                                    <p className="mt-0.5 truncate text-sm font-semibold text-text-primary">
                                                        {getBookingCustomerDisplayName(booking)}
                                                    </p>
                                                    <p className="truncate text-xs text-text-secondary">
                                                        {getBookingProviderDisplayName(booking)}
                                                    </p>
                                                </div>
                                                {canWrite ? (
                                                    <DiscussionToggle
                                                        active={booking.needs_discussion === true}
                                                        disabled={busyId === booking.id}
                                                        onToggle={() =>
                                                            void patchBooking(booking.id, {
                                                                needs_discussion:
                                                                    booking.needs_discussion !== true,
                                                            })
                                                        }
                                                    />
                                                ) : null}
                                            </div>
                                            <p className="mt-2 truncate text-xs text-text-hint">
                                                {resolveBookingServiceName(
                                                    booking as unknown as Record<string, unknown>
                                                ) || '—'}
                                            </p>
                                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                <span className="text-xs font-semibold tabular-nums text-text-primary">
                                                    {formatBookingAmount(
                                                        booking.totalAmount ?? booking.price
                                                    )}
                                                </span>
                                                {countdown ? (
                                                    <span
                                                        className={cn(
                                                            'rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                                                            overdue
                                                                ? 'bg-amber-100 text-amber-900'
                                                                : 'bg-muted text-text-secondary'
                                                        )}
                                                    >
                                                        {countdown}
                                                    </span>
                                                ) : null}
                                            </div>
                                            {canWrite ? (
                                                <div
                                                    className="mt-3 flex flex-wrap gap-1"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    {stage === 'upcoming' ? (
                                                        <button
                                                            type="button"
                                                            disabled={busyId === booking.id}
                                                            className="h-7 rounded-md border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                                                            onClick={() =>
                                                                void patchBooking(booking.id, {
                                                                    hire_stage: 'testing',
                                                                })
                                                            }
                                                        >
                                                            Start testing
                                                        </button>
                                                    ) : null}
                                                    {stage === 'testing' || stage === 'upcoming' ? (
                                                        <button
                                                            type="button"
                                                            disabled={busyId === booking.id}
                                                            className="h-7 rounded-md border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                                                            onClick={() =>
                                                                void patchBooking(booking.id, {
                                                                    hire_stage: 'hired',
                                                                })
                                                            }
                                                        >
                                                            Mark hired
                                                        </button>
                                                    ) : null}
                                                    {stage === 'testing' ? (
                                                        <button
                                                            type="button"
                                                            disabled={busyId === booking.id}
                                                            className="h-7 rounded-md border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                                                            onClick={() =>
                                                                void patchBooking(booking.id, {
                                                                    hire_stage: 'upcoming',
                                                                })
                                                            }
                                                        >
                                                            Back
                                                        </button>
                                                    ) : null}
                                                    {stage === 'hired' ? (
                                                        <button
                                                            type="button"
                                                            disabled={busyId === booking.id}
                                                            className="h-7 rounded-md border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                                                            onClick={() =>
                                                                void patchBooking(booking.id, {
                                                                    hire_stage: 'testing',
                                                                })
                                                            }
                                                        >
                                                            Back to testing
                                                        </button>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                        </article>
                                    );
                                })
                            )}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
