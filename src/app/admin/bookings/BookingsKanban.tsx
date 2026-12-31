'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { adminFetch } from '@/lib/admin-api';
import { readFetchError } from '@/lib/gcp-api-error';
import {
    formatBookingAmount,
    formatBookingShortId,
    resolveBookingServiceName,
} from '@/lib/booking-display';
import {
    HIRE_STAGE_LABELS,
    TESTING_WINDOW_DAYS,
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
import { BOOKING_PAYMENT_STATUS, resolveBookingPaymentStatus } from '@/lib/booking-status';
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
    bidList?: unknown[] | null;
    serviceModelList?: Array<{
        serviceName?: string | null;
        categoryId?: string | null;
        subCategoryId?: string | null;
    }> | null;
}

interface BookingsKanbanProps {
    bookings: BookedService[];
    query: string;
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

function shortKanbanDate(value: unknown): string | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function toDateInputValue(date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function addDaysDateInput(startYmd: string, days: number): string {
    const start = new Date(`${startYmd}T00:00:00`);
    if (Number.isNaN(start.getTime())) return startYmd;
    start.setDate(start.getDate() + days);
    return toDateInputValue(start);
}

function dateInputToIso(ymd: string): string | null {
    const trimmed = ymd.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
    const ms = Date.parse(`${trimmed}T00:00:00.000Z`);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString();
}

type HireActionKind = 'testing' | 'hired';

interface HireActionState {
    kind: HireActionKind;
    booking: BookedService;
}

export function BookingsKanban({
    bookings,
    query,
    canWrite,
    onOpenBooking,
    onCreateFromLooking,
    onRefresh,
}: BookingsKanbanProps) {
    const [looking, setLooking] = useState<LookingJobRequest[]>([]);
    const [loadingLooking, setLoadingLooking] = useState(true);
    const [lookingError, setLookingError] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [hireAction, setHireAction] = useState<HireActionState | null>(null);
    const [testingStart, setTestingStart] = useState(toDateInputValue());
    const [testingEnd, setTestingEnd] = useState(
        addDaysDateInput(toDateInputValue(), TESTING_WINDOW_DAYS)
    );
    const [hireNote, setHireNote] = useState('');
    const [hireConfirmed, setHireConfirmed] = useState(false);
    const [hireActionError, setHireActionError] = useState<string | null>(null);

    const loadLooking = useCallback(async () => {
        setLoadingLooking(true);
        setLookingError(null);
        try {
            const response = await adminFetch('/api/job-requests', { method: 'GET' });
            if (!response.ok) throw new Error(await readFetchError(response));
            const payload = (await response.json()) as { data?: LookingJobRequest[] };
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
    }, [looking, query]);

    const bookingByStage = useMemo(() => {
        const q = query.trim().toLowerCase();
        const map: Record<HireStage | 'cancelled', BookedService[]> = {
            upcoming: [],
            testing: [],
            hired: [],
            cancelled: []
        };
        for (const b of bookings) {
            if (b.is_archived === true) continue;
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
    }, [bookings, query]);

    async function patchBooking(id: string, body: Record<string, unknown>) {
        setBusyId(id);
        try {
            const response = await adminFetch(`/api/admin/bookings/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            if (!response.ok) throw new Error(await readFetchError(response));
            onRefresh();
        } catch (e: unknown) {
            setLookingError(e instanceof Error ? e.message : 'Update failed');
            throw e;
        } finally {
            setBusyId(null);
        }
    }

    function openHireAction(kind: HireActionKind, booking: BookedService) {
        const start = toDateInputValue();
        setHireAction({ kind, booking });
        setTestingStart(start);
        setTestingEnd(addDaysDateInput(start, TESTING_WINDOW_DAYS));
        setHireNote('');
        setHireConfirmed(false);
        setHireActionError(null);
    }

    async function submitHireAction() {
        if (!hireAction) return;
        const { kind, booking } = hireAction;
        setHireActionError(null);

        if (kind === 'testing') {
            const startIso = dateInputToIso(testingStart);
            const endIso = dateInputToIso(testingEnd);
            if (!startIso || !endIso) {
                setHireActionError('Trial start and end dates are required');
                return;
            }
            if (Date.parse(endIso) < Date.parse(startIso)) {
                setHireActionError('Trial end must be on or after start');
                return;
            }
            try {
                await patchBooking(booking.id, {
                    hireStage: 'testing',
                    testingStartedAt: startIso,
                    testingEndsAt: endIso,
                    ...(hireNote.trim() ? { adminNote: hireNote.trim() } : {}),
                });
                setHireAction(null);
            } catch (e: unknown) {
                setHireActionError(e instanceof Error ? e.message : 'Update failed');
            }
            return;
        }

        if (!hireConfirmed) {
            setHireActionError('Confirm that the engagement is official');
            return;
        }
        if (!hireNote.trim()) {
            setHireActionError('Hire note is required');
            return;
        }
        try {
            await patchBooking(booking.id, {
                hireStage: 'hired',
                adminNote: hireNote.trim(),
            });
            setHireAction(null);
        } catch (e: unknown) {
            setHireActionError(e instanceof Error ? e.message : 'Update failed');
        }
    }

    const lookingCount = lookingCards.length;
    const counts: Record<KanbanColumnId, number> = {
        looking: lookingCount,
        upcoming: bookingByStage.upcoming.length,
        testing: bookingByStage.testing.length,
        hired: bookingByStage.hired.length,
        cancelled: 0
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
                                ) : lookingCount === 0 ? (
                                    <p className="px-2 py-4 text-center text-xs text-text-hint">No looking requests</p>
                                ) : (
                                    <>
                                        {lookingCards.map((job) => {
                                            const bids = Array.isArray(job.bidList) ? job.bidList.length : 0;
                                            const status = (job.status || 'pending').toLowerCase();
                                            const jobDate = shortKanbanDate(job.createdAt);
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
                                                        <div className="flex shrink-0 items-start gap-1">
                                                            {jobDate ? (
                                                                <span className="pt-1 text-[10px] tabular-nums text-text-hint">
                                                                    {jobDate}
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                    </div>
                                                    <p className="mt-2 text-xs text-text-hint">
                                                        {job.serviceModelList?.[0]?.serviceName || '—'} ·{' '}
                                                        {status === 'accepted' ? 'Open' : 'Pending'} · {bids}{' '}
                                                        bid{bids === 1 ? '' : 's'}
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
                                        })}
                                    </>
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
                                    const bookingDateLabel = shortKanbanDate(booking.bookingDate);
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
                                                        {bookingDateLabel ? ` · ${bookingDateLabel}` : ''}
                                                    </p>
                                                    <p className="mt-0.5 truncate text-sm font-semibold text-text-primary">
                                                        {getBookingCustomerDisplayName(booking)}
                                                    </p>
                                                    <p className="truncate text-xs text-text-secondary">
                                                        {getBookingProviderDisplayName(booking)}
                                                    </p>
                                                </div>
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
                                                                openHireAction('testing', booking)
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
                                                                openHireAction('hired', booking)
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
                                                                    hireStage: 'upcoming',
                                                                }).catch(() => undefined)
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
                                                                    hireStage: 'testing',
                                                                }).catch(() => undefined)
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

            {hireAction ? (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
                    onClick={() => {
                        if (busyId !== hireAction.booking.id) setHireAction(null);
                    }}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
                        onClick={(event) => event.stopPropagation()}
                    >
                        {hireAction.kind === 'testing' ? (
                            <>
                                <h3 className="mb-1 text-lg font-bold text-gray-900">Start testing</h3>
                                <p className="mb-4 text-sm text-gray-600">
                                    Set the trial window for{' '}
                                    {getBookingCustomerDisplayName(hireAction.booking)}.
                                </p>
                                <div className="space-y-3">
                                    <label className="block text-sm font-medium text-gray-700">
                                        Trial start
                                        <input
                                            type="date"
                                            value={testingStart}
                                            onChange={(event) => {
                                                const next = event.target.value;
                                                setTestingStart(next);
                                                setTestingEnd(
                                                    addDaysDateInput(next, TESTING_WINDOW_DAYS)
                                                );
                                            }}
                                            className="mt-1 h-10 w-full rounded-lg border border-gray-200 px-3 text-sm"
                                        />
                                    </label>
                                    <label className="block text-sm font-medium text-gray-700">
                                        Trial end
                                        <input
                                            type="date"
                                            value={testingEnd}
                                            onChange={(event) => setTestingEnd(event.target.value)}
                                            className="mt-1 h-10 w-full rounded-lg border border-gray-200 px-3 text-sm"
                                        />
                                    </label>
                                    <label className="block text-sm font-medium text-gray-700">
                                        Note (optional)
                                        <textarea
                                            value={hireNote}
                                            onChange={(event) => setHireNote(event.target.value)}
                                            rows={3}
                                            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                                        />
                                    </label>
                                </div>
                            </>
                        ) : (
                            <>
                                <h3 className="mb-1 text-lg font-bold text-gray-900">Mark hired</h3>
                                <p className="mb-4 text-sm text-gray-600">
                                    Confirm official hire for{' '}
                                    {getBookingCustomerDisplayName(hireAction.booking)}.
                                </p>
                                {resolveBookingPaymentStatus(
                                    hireAction.booking.payment_status ?? '',
                                    hireAction.booking.paymentCompleted
                                ) !== BOOKING_PAYMENT_STATUS.COMPLETED ? (
                                    <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                                        Payment still pending — you can hire anyway; note the down payment /
                                        settlement plan.
                                    </p>
                                ) : null}
                                <div className="space-y-3">
                                    <label className="flex items-start gap-2 text-sm text-gray-700">
                                        <input
                                            type="checkbox"
                                            checked={hireConfirmed}
                                            onChange={(event) =>
                                                setHireConfirmed(event.target.checked)
                                            }
                                            className="mt-0.5 h-4 w-4 rounded border-gray-300"
                                        />
                                        Trial finished / engagement is official
                                    </label>
                                    <label className="block text-sm font-medium text-gray-700">
                                        Hire note
                                        <textarea
                                            value={hireNote}
                                            onChange={(event) => setHireNote(event.target.value)}
                                            rows={3}
                                            placeholder="Down payment, start date, replacement…"
                                            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                                        />
                                    </label>
                                </div>
                            </>
                        )}
                        {hireActionError ? (
                            <p className="mt-3 text-sm text-red-600">{hireActionError}</p>
                        ) : null}
                        <div className="mt-6 flex justify-end gap-3">
                            <button
                                type="button"
                                disabled={busyId === hireAction.booking.id}
                                onClick={() => setHireAction(null)}
                                className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={busyId === hireAction.booking.id}
                                onClick={() => void submitHireAction()}
                                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                {busyId === hireAction.booking.id
                                    ? 'Saving…'
                                    : hireAction.kind === 'testing'
                                      ? 'Start testing'
                                      : 'Mark hired'}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
