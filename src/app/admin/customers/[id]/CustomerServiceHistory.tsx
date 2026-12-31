'use client';

import { Fragment, useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { adminFetch } from '@/lib/admin-api';
import { SUPPORTS_BOOKING_REASSIGNMENT } from '@/lib/gcp-branch';
import { BookingClearancePanel } from '@/components/bookings/BookingClearancePanel';
import { ClearancePlanFields } from '@/components/bookings/ClearancePlanFields';
import { BookingCommissionField } from '@/components/bookings/BookingCommissionField';
import { BookingHistoryDocsPanel } from '@/components/bookings/BookingHistoryDocsPanel';
import type {
    ClearanceMeta,
    PaymentPlan,
    RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import type { BookingDocumentSummary } from '@/lib/booking-document-types';
import {
    CheckCircle2,
    ExternalLink,
    History,
    Loader2,
    Plus,
    RefreshCw,
    X,
} from 'lucide-react';
import { formatAdminDateTimeUtc } from '@/lib/admin-datetime';
import { AdminStatusBadge } from '@/components/admin/data-table';
import { HireStateBadge } from '@/components/HireStateBadge';
import {
    getBookingJobStatusTone,
    getBookingPaymentStatusTone,
} from '@/lib/admin-status-badge';
import { formatBookingAmount, formatBookingShortId } from '@/lib/booking-display';
import {
    formatBookingJobStatusLabel,
    formatBookingPaymentStatusLabel,
} from '@/lib/booking-status';
import type { ServiceHistoryStats } from '@/lib/provider-service-history';
import {
    bookingHireState,
    sortHireEngagements,
    type ActiveHireState,
    type HireState,
} from '@/lib/hire-overview';
import { AdminBookingDetailHost } from '@/components/bookings/AdminBookingDetailHost';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { AdminNoteField } from '@/components/AdminNoteField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchProviders, fetchProviderServices } from '@/features/provider/providerSlice';
import { createHandyman, fetchHandymen } from '@/features/handyman/handymanSlice';
import type { Provider } from '@/features/provider/providerSlice';
import {
    buildBookingWorkerOptions,
    isProviderAsWorkerValue,
    providerDisplayName,
    providerIdFromWorkerValue,
} from '@/lib/booking-worker-options';
import { normalizeLocalEthiopianPhone } from '@/lib/customer-phone-login';
import { isRecurringPricingType } from '@/lib/recurring-payments';
import { cn } from '@/lib/utils';

interface CustomerBookingRow {
    id: string;
    serviceName: string;
    status: string;
    paymentStatus: string;
    paymentCompleted: boolean;
    totalAmount?: string | number | null;
    subTotal?: string | number | null;
    price?: string | number | null;
    amount: string;
    createdAt: string;
    bookingDate: string;
    providerId: string;
    providerName: string;
    hireStage?: string | null;
    handymanId?: string | null;
    handymanName?: string | null;
    providerMySelf?: boolean;
    hiredBefore: boolean;
    priorCompletedCount: number;
    isPastHire?: boolean;
    note?: string;
    followUp?: string;
    adminCommission?: number | null;
    suggestedCommission?: number;
    prePayment?: boolean;
    prePaymentPercent?: number | null;
    prePaymentExtraChargePayment?: boolean;
    bookingDocuments?: BookingDocumentSummary[];
    documentsPresent?: string[];
    documentsMissing?: string[];
    fromEreft?: boolean;
    companyName?: string | null;
    clearanceMeta?: ClearanceMeta | null;
    clearanceSuggestion?: RecurringClearanceSuggestion | null;
}

function providerPhone(provider: Provider): string {
    return (provider.phoneNumber ?? provider.phone ?? '').trim();
}

interface RepeatProviderRow {
    providerId: string;
    providerName: string;
    completedCount: number;
    bookingCount: number;
    totalSpent: number;
    firstBookingAt: string;
    lastBookingAt: string;
}

interface CustomerServiceHistoryProps {
    customerId: string;
}

function formatCurrency(value: number): string {
    return `ETB ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function todayInputValue(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function CustomerServiceHistory({ customerId }: CustomerServiceHistoryProps) {
    const dispatch = useAppDispatch();
    const { canWriteBookings } = useAdminPermissions();
    const formId = useId();
    const { providers, services, servicesLoading, loading: providersLoading } = useAppSelector(
        (state) => state.provider
    );
    const { handymen, loading: handymenLoading } = useAppSelector((state) => state.handyman);

    const [items, setItems] = useState<CustomerBookingRow[]>([]);
    const [stats, setStats] = useState<ServiceHistoryStats | null>(null);
    const [repeatProviders, setRepeatProviders] = useState<RepeatProviderRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [composerOpen, setComposerOpen] = useState(false);
    const [providerId, setProviderId] = useState('');
    const [serviceId, setServiceId] = useState('');
    const [handymanId, setHandymanId] = useState('');
    const [newWorkerName, setNewWorkerName] = useState('');
    const [newWorkerPhone, setNewWorkerPhone] = useState('');
    const [bookingDate, setBookingDate] = useState(todayInputValue);
    const [providerSalary, setProviderSalary] = useState('');
    const [paymentPlan, setPaymentPlan] = useState<PaymentPlan>('half');
    const [note, setNote] = useState('');
    const [alreadyCompleted, setAlreadyCompleted] = useState(false);
    const [alreadyPaid, setAlreadyPaid] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [assigningBookingId, setAssigningBookingId] = useState<string | null>(null);
    const [docsOpenId, setDocsOpenId] = useState<string | null>(null);
    const [clearanceOpenId, setClearanceOpenId] = useState<string | null>(null);
    const [detailBookingId, setDetailBookingId] = useState<string | null>(null);

    const currentHire = useMemo(() => {
        const engagements: Array<{
            bookingId: string;
            providerId: string | null;
            providerName: string;
            serviceName: string;
            state: ActiveHireState;
            date: string | null;
        }> = [];
        for (const item of items) {
            const state = bookingHireState({
                id: item.id,
                status: item.status,
                hireStage: item.hireStage,
            });
            if (!state || state === 'completed') continue;
            engagements.push({
                bookingId: item.id,
                providerId: item.providerId || null,
                providerName: item.providerName?.trim() || '',
                serviceName: item.serviceName?.trim() || 'Service',
                state,
                date: item.bookingDate || item.createdAt || null,
            });
        }
        sortHireEngagements(engagements);
        return {
            state: (engagements[0]?.state ?? 'available') as HireState,
            engagements,
        };
    }, [items]);

    const loadHistory = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const response = await adminFetch(`/api/admin/customers/${customerId}/bookings`);
            const raw = (await response.json()) as
                | CustomerBookingRow[]
                | {
                      data?: CustomerBookingRow[];
                      stats?: ServiceHistoryStats;
                      repeatProviders?: RepeatProviderRow[];
                      error?: string;
                      detail?: string;
                  };
            if (!response.ok) {
                const errObj = Array.isArray(raw) ? null : raw;
                throw new Error(errObj?.error || errObj?.detail || 'Failed to load service history');
            }
            if (Array.isArray(raw)) {
                setItems(raw);
                setStats(null);
                setRepeatProviders([]);
            } else {
                setItems(raw.data ?? []);
                setStats(raw.stats ?? null);
                setRepeatProviders(raw.repeatProviders ?? []);
            }
        } catch (loadError: unknown) {
            setError(loadError instanceof Error ? loadError.message : 'Failed to load service history');
            setItems([]);
            setStats(null);
            setRepeatProviders([]);
        } finally {
            setLoading(false);
        }
    }, [customerId]);

    useEffect(() => {
        void loadHistory();
    }, [loadHistory]);

    useEffect(() => {
        void dispatch(fetchHandymen());
        void dispatch(fetchProviders());
    }, [dispatch]);

    useEffect(() => {
        if (!composerOpen || !providerId) return;
        void dispatch(fetchProviderServices({ providerId, includeArchived: false }));
        setServiceId('');
        setHandymanId('');
        setNewWorkerName('');
        setNewWorkerPhone('');
        setProviderSalary('');
        setPaymentPlan('half');
    }, [composerOpen, dispatch, providerId]);

    const providerOptions = useMemo<SearchSelectOption[]>(() => {
        return providers
            .filter((p) => Boolean(p.id) && !p.archived_at)
            .map((p) => {
                const name =
                    [p.firstName ?? p.first_name, p.lastName ?? p.last_name].filter(Boolean).join(' ').trim() ||
                    p.name ||
                    'Provider';
                const phone = providerPhone(p);
                const phoneDigits = phone.replace(/\D/g, '');
                const local9 = normalizeLocalEthiopianPhone(phone) ?? '';
                return {
                    value: p.id,
                    label: name,
                    description: [phone, p.email].filter(Boolean).join(' · ') || undefined,
                    searchText: [
                        name,
                        phone,
                        phoneDigits,
                        local9,
                        local9 ? `0${local9}` : '',
                        p.email,
                        p.id,
                    ]
                        .filter(Boolean)
                        .join(' '),
                };
            });
    }, [providers]);

    const servicePriceById = useMemo(() => {
        const priceMap: Record<string, string> = {};
        for (const service of services) {
            if (service.provider_id && service.provider_id !== providerId) continue;
            const price = Number(service.price ?? 0);
            if (Number.isFinite(price) && price > 0) priceMap[service.id] = String(price);
        }
        return priceMap;
    }, [services, providerId]);

    const serviceOptions = useMemo<SearchSelectOption[]>(() => {
        return services
            .filter((service) => {
                if (!service.id) return false;
                if (service.provider_id && service.provider_id !== providerId) return false;
                if (service.isArchived === true) return false;
                if (service.status === false) return false;
                return true;
            })
            .map((service) => {
                const label = (service.serviceName ?? service.name ?? 'Service').trim() || 'Service';
                const price = Number(service.price ?? 0);
                const priceLabel =
                    Number.isFinite(price) && price > 0
                        ? `ETB ${price.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
                        : '';
                return {
                    value: service.id,
                    label,
                    description: priceLabel || undefined,
                    searchText: `${label} ${priceLabel} ${service.id}`,
                };
            });
    }, [services, providerId]);

    const composerHandymanOptions = useMemo(
        () => buildBookingWorkerOptions(handymen, providers, providerId, 'Provider'),
        [handymen, providers, providerId]
    );

    const selectedProvider = providerOptions.find((o) => o.value === providerId);
    const selectedService = serviceOptions.find((o) => o.value === serviceId);
    const selectedServiceRow = services.find((s) => s.id === serviceId);
    const selectedServiceIsRecurring = isRecurringPricingType(selectedServiceRow?.pricing_type);
    const optionsLoading = providersLoading || servicesLoading || handymenLoading;
    const salaryOk =
        Number.isFinite(Number(providerSalary)) &&
        Number(providerSalary) >= 0 &&
        providerSalary.trim() !== '';
    const canSubmit =
        canWriteBookings &&
        !submitting &&
        Boolean(providerId) &&
        Boolean(serviceId) &&
        Boolean(bookingDate.trim()) &&
        salaryOk;

    function openComposer() {
        setComposerOpen(true);
        setFormError(null);
        setSuccessMessage(null);
        setProviderId('');
        setServiceId('');
        setHandymanId('');
        setNewWorkerName('');
        setNewWorkerPhone('');
        setBookingDate(todayInputValue());
        setProviderSalary('');
        setPaymentPlan('half');
        setNote('');
        setAlreadyCompleted(false);
        setAlreadyPaid(false);
    }

    function closeComposer() {
        if (submitting) return;
        setComposerOpen(false);
        setFormError(null);
    }

    async function ensureHandymanFromProvider(
        targetProviderId: string,
        sourceProviderId: string
    ): Promise<string> {
        const source = providers.find((p) => p.id === sourceProviderId);
        if (!source) throw new Error('Provider not found');
        const phone = providerPhone(source);
        const fullName = providerDisplayName(source);
        if (phone) {
            const existing = handymen.find(
                (h) =>
                    h.providerId === targetProviderId &&
                    (h.phoneNumber ?? '').trim() === phone
            );
            if (existing?.id) return existing.id;
        }
        const parts = fullName.split(/\s+/).filter(Boolean);
        const created = await dispatch(
            createHandyman({
                firstName: parts[0] || fullName,
                lastName: parts.slice(1).join(' ') || undefined,
                phoneNumber: phone || undefined,
                email: source.email,
                providerId: targetProviderId,
                active: true,
                isActive: true,
            })
        ).unwrap();
        await dispatch(fetchHandymen());
        return created.id;
    }

    async function resolveWorkerSelection(
        rawValue: string,
        targetProviderId: string
    ): Promise<string | null> {
        if (!rawValue) return null;
        if (isProviderAsWorkerValue(rawValue)) {
            return ensureHandymanFromProvider(
                targetProviderId,
                providerIdFromWorkerValue(rawValue)
            );
        }
        return rawValue;
    }

    async function resolveHandymanIdForSubmit(): Promise<string | null> {
        if (handymanId) return resolveWorkerSelection(handymanId, providerId);
        const name = newWorkerName.trim();
        const phone = newWorkerPhone.trim();
        if (!name && !phone) return null;
        if (!name || !phone) {
            throw new Error('New worker needs both name and phone');
        }
        const created = await dispatch(
            createHandyman({
                firstName: name,
                phoneNumber: phone,
                providerId,
                active: true,
                isActive: true,
            })
        ).unwrap();
        await dispatch(fetchHandymen());
        return created.id;
    }

    async function assignProvider(bookingId: string, nextProviderId: string) {
        if (!nextProviderId) return;
        if (!SUPPORTS_BOOKING_REASSIGNMENT) {
            throw new Error('Changing the booking provider is not supported by the staging backend yet.');
        }
        setAssigningBookingId(bookingId);
        try {
            const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ providerId: nextProviderId }),
            });
            const payload = (await response.json()) as {
                error?: string;
                data?: {
                    providerId?: string | null;
                    providerName?: string | null;
                    handymanId?: string | null;
                    handymanName?: string | null;
                    providerMySelf?: boolean;
                };
            };
            if (!response.ok) throw new Error(payload.error || 'Failed to change provider');
            setItems((prev) =>
                prev.map((row) =>
                    row.id === bookingId
                        ? {
                              ...row,
                              providerId: payload.data?.providerId ?? nextProviderId,
                              providerName:
                                  payload.data?.providerName ??
                                  providerOptions.find((option) => option.value === nextProviderId)
                                      ?.label ??
                                  row.providerName,
                              handymanId: payload.data?.handymanId ?? null,
                              handymanName: payload.data?.handymanName ?? null,
                              providerMySelf: payload.data?.providerMySelf ?? true,
                          }
                        : row
                )
            );
        } finally {
            setAssigningBookingId(null);
        }
    }

    async function assignHandyman(bookingId: string, nextValue: string, targetProviderId: string) {
        if (!SUPPORTS_BOOKING_REASSIGNMENT) {
            throw new Error('Changing the booking handyman is not supported by the staging backend yet.');
        }
        setAssigningBookingId(bookingId);
        try {
            const nextHandymanId = await resolveWorkerSelection(nextValue, targetProviderId);
            const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ handymanId: nextHandymanId }),
            });
            const payload = (await response.json()) as {
                error?: string;
                data?: {
                    handymanId?: string | null;
                    handymanName?: string | null;
                    providerMySelf?: boolean;
                };
            };
            if (!response.ok) throw new Error(payload.error || 'Failed to assign handyman');
            setItems((prev) =>
                prev.map((row) =>
                    row.id === bookingId
                        ? {
                              ...row,
                              handymanId: payload.data?.handymanId ?? null,
                              handymanName: payload.data?.handymanName ?? null,
                              providerMySelf: payload.data?.providerMySelf ?? !nextHandymanId,
                          }
                        : row
                )
            );
            if (nextHandymanId) void dispatch(fetchHandymen());
        } finally {
            setAssigningBookingId(null);
        }
    }

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (!canSubmit) return;
        setSubmitting(true);
        setFormError(null);
        try {
            const salary = Number(providerSalary);
            const response = await adminFetch('/api/admin/bookings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    providerId,
                    serviceId,
                    customerId,
                    bookingDate,
                    unitPrice: Number.isFinite(salary) && salary > 0 ? salary : undefined,
                    description: note.trim() || undefined,
                    paymentPath: alreadyPaid ? 'mark_paid' : 'pay_later',
                }),
            });
            const payload = (await response.json()) as {
                error?: string;
                detail?: string;
                data?: { id?: string };
            };
            if (!response.ok)
                throw new Error(payload.error || payload.detail || 'Failed to log booking');

            const createdId = payload.data?.id;
            if (createdId && Number.isFinite(salary) && salary > 0) {
                const clearanceRes = await adminFetch(
                    `/api/admin/bookings/${encodeURIComponent(createdId)}`,
                    {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            clearanceMeta: {
                                providerSalary: salary,
                                paymentPlan,
                            },
                        }),
                    }
                );
                if (!clearanceRes.ok) {
                    const clearancePayload = (await clearanceRes.json().catch(() => null)) as {
                        error?: string;
                        detail?: string;
                    } | null;
                    throw new Error(
                        clearancePayload?.error ||
                            clearancePayload?.detail ||
                            'Booking created but clearance save failed'
                    );
                }
            }
            if (alreadyCompleted && createdId) {
                const statusRes = await adminFetch(
                    `/api/admin/bookings/${encodeURIComponent(createdId)}/status`,
                    {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: 'completed' }),
                    }
                );
                if (!statusRes.ok) {
                    const statusPayload = (await statusRes.json().catch(() => null)) as {
                        error?: string;
                        detail?: string;
                    } | null;
                    throw new Error(
                        statusPayload?.error ||
                            statusPayload?.detail ||
                            'Booking created but could not mark completed'
                    );
                }
            }

            const who = selectedProvider?.label || 'Provider';
            const what = selectedService?.label || 'service';
            const flags = [
                alreadyCompleted ? 'completed' : 'not started',
                alreadyPaid ? 'paid' : 'unpaid',
            ].join(' · ');
            setSuccessMessage(`Logged booking · ${flags} · ${who} · ${what}`);
            closeComposer();
            await loadHistory();
        } catch (submitError: unknown) {
            setFormError(submitError instanceof Error ? submitError.message : 'Failed to log booking');
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <section>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-balance text-2xl font-semibold tracking-tight text-gray-900">
                        Service history
                    </h2>
                    <p className="mt-1 max-w-prose text-pretty text-sm text-gray-600">
                        Same hire records and follow-ups as provider history — edits stay in sync.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void loadHistory()}
                        disabled={loading}
                        className="inline-flex h-9 items-center gap-2 rounded-md border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
                    >
                        <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                        Refresh
                    </button>
                    <Link
                        href="/admin/bookings"
                        className="inline-flex h-9 items-center gap-1.5 px-1 text-sm text-gray-500 transition-colors hover:text-indigo-600"
                    >
                        All bookings
                        <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    {canWriteBookings ? (
                        <Button
                            type="button"
                            onClick={() => (composerOpen ? closeComposer() : openComposer())}
                            className="h-9 gap-2 bg-indigo-600 text-white hover:bg-indigo-500"
                            aria-expanded={composerOpen}
                            aria-controls={`${formId}-composer`}
                        >
                            {composerOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                            {composerOpen ? 'Close' : 'Add history'}
                        </Button>
                    ) : null}
                </div>
            </div>

            {successMessage ? (
                <div
                    role="status"
                    className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
                >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div className="min-w-0 flex-1">
                        <p className="font-medium">{successMessage}</p>
                        <p className="mt-0.5 text-emerald-800/80">Also visible on the provider history tab.</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setSuccessMessage(null)}
                        className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
                        aria-label="Dismiss"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            ) : null}

            <div
                id={`${formId}-composer`}
                className={cn(
                    'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
                    composerOpen ? 'mb-5 grid-rows-[1fr]' : 'grid-rows-[0fr]'
                )}
            >
                <div className="overflow-hidden">
                    <form
                        onSubmit={(event) => void handleSubmit(event)}
                        className="border-t border-subtle pt-4"
                    >
                        <div className="mb-4">
                            <h3 className="text-[16px] font-semibold text-primary">Log booking history</h3>
                            <p className="mt-0.5 max-w-prose text-[14px] text-secondary">
                                Upcoming or past work. Defaults unpaid / not completed. Shows on customer and provider.
                            </p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <SearchSelect
                                id={`${formId}-provider`}
                                label="Provider"
                                value={providerId}
                                onChange={setProviderId}
                                options={providerOptions}
                                placeholder="Search provider"
                                searchPlaceholder="Name, phone, or email…"
                                emptyMessage="No providers found"
                                loading={optionsLoading && !providerId}
                                loadingMessage="Loading providers…"
                            />
                            <div>
                                <SearchSelect
                                    id={`${formId}-service`}
                                    label="Service"
                                    value={serviceId}
                                    onChange={(value) => {
                                        setServiceId(value);
                                        const catalog = servicePriceById[value];
                                        if (catalog) setProviderSalary(catalog);
                                    }}
                                    options={serviceOptions}
                                    placeholder={providerId ? 'Select provider service' : 'Pick a provider first'}
                                    searchPlaceholder="Search services…"
                                    emptyMessage="No active services for this provider"
                                    loading={Boolean(providerId) && servicesLoading}
                                    loadingMessage="Loading services…"
                                    disabled={!providerId}
                                />
                            </div>
                            <div>
                                <Label htmlFor={`${formId}-date`}>Scheduled / work date</Label>
                                <Input
                                    id={`${formId}-date`}
                                    type="date"
                                    value={bookingDate}
                                    onChange={(event) => setBookingDate(event.target.value)}
                                    required
                                    className="mt-1.5 bg-white"
                                />
                                <p className="mt-1 text-[11px] text-gray-500">Past or upcoming dates allowed.</p>
                            </div>
                            <ClearancePlanFields
                                idPrefix={formId}
                                salary={providerSalary}
                                paymentPlan={paymentPlan}
                                disabled={submitting}
                                onSalaryChange={setProviderSalary}
                                onPaymentPlanChange={setPaymentPlan}
                            />
                            {SUPPORTS_BOOKING_REASSIGNMENT ? (
                                <>
                            <div className="sm:col-span-2">
                                <SearchSelect
                                    id={`${formId}-handyman`}
                                    label="Handyman (optional)"
                                    value={handymanId}
                                    onChange={(value) => {
                                        setHandymanId(value);
                                        if (value) {
                                            setNewWorkerName('');
                                            setNewWorkerPhone('');
                                        }
                                    }}
                                    options={composerHandymanOptions}
                                    placeholder={
                                        providerId ? 'Provider (default) or pick worker' : 'Pick a provider first'
                                    }
                                    searchPlaceholder="Search providers…"
                                    emptyMessage="No matches"
                                    loading={
                                        Boolean(providerId) &&
                                        (handymenLoading || providersLoading)
                                    }
                                    loadingMessage="Loading providers…"
                                    disabled={!providerId}
                                />
                            </div>
                            {!handymanId && providerId ? (
                                <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
                                    <div>
                                        <Label htmlFor={`${formId}-new-worker-name`}>
                                            Or add new worker name
                                        </Label>
                                        <Input
                                            id={`${formId}-new-worker-name`}
                                            value={newWorkerName}
                                            onChange={(event) => setNewWorkerName(event.target.value)}
                                            placeholder="First name"
                                            className="mt-1.5 bg-white"
                                        />
                                    </div>
                                    <div>
                                        <Label htmlFor={`${formId}-new-worker-phone`}>
                                            New worker phone
                                        </Label>
                                        <Input
                                            id={`${formId}-new-worker-phone`}
                                            value={newWorkerPhone}
                                            onChange={(event) => setNewWorkerPhone(event.target.value)}
                                            placeholder="09…"
                                            className="mt-1.5 bg-white"
                                        />
                                    </div>
                                </div>
                            ) : null}
                                </>
                            ) : null}
                            <div className="sm:col-span-2">
                                <Label htmlFor={`${formId}-note`}>Note (optional)</Label>
                                <textarea
                                    id={`${formId}-note`}
                                    value={note}
                                    onChange={(event) => setNote(event.target.value)}
                                    rows={2}
                                    maxLength={500}
                                    placeholder="e.g. Mekanisa kore, children center"
                                    className="mt-1.5 w-full rounded-md border border-input bg-white px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                            </div>
                            <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2">
                                <input
                                    type="checkbox"
                                    checked={alreadyCompleted}
                                    onChange={(event) => {
                                        setAlreadyCompleted(event.target.checked);
                                        if (!event.target.checked) setAlreadyPaid(false);
                                    }}
                                    className="h-4 w-4 rounded border-gray-300"
                                />
                                Already completed
                            </label>
                            <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2">
                                <input
                                    type="checkbox"
                                    checked={alreadyPaid}
                                    onChange={(event) => setAlreadyPaid(event.target.checked)}
                                    className="h-4 w-4 rounded border-gray-300"
                                />
                                Already paid (admin)
                            </label>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-indigo-100 pt-4">
                            <p className="text-xs text-gray-600">
                                Saves as{' '}
                                <span className="font-semibold text-gray-800">
                                    {alreadyCompleted ? 'completed' : 'awaiting provider'}
                                </span>
                                {' · '}
                                <span className="font-semibold text-gray-800">
                                    {alreadyPaid ? 'paid' : 'unpaid'}
                                </span>
                                {selectedServiceIsRecurring ? ' · recurring service' : null}
                                {selectedProvider && selectedService
                                    ? ` · ${selectedProvider.label} → ${selectedService.label}`
                                    : null}
                            </p>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={closeComposer}
                                    disabled={submitting}
                                    className="h-9 bg-white"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={!canSubmit}
                                    className="h-9 gap-2 bg-indigo-600 text-white hover:bg-indigo-500"
                                >
                                    {submitting ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <Plus className="h-4 w-4" />
                                    )}
                                    {submitting ? 'Saving…' : 'Save history'}
                                </Button>
                            </div>
                        </div>

                        {formError ? (
                            <p role="alert" className="mt-3 text-sm font-medium text-rose-700">
                                {formError}
                            </p>
                        ) : null}
                    </form>
                </div>
            </div>

            {!loading && !error ? (
                <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm shadow-sm">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                        Current hire
                    </span>
                    <HireStateBadge state={currentHire.state} />
                    {currentHire.engagements[0] ? (
                        <span className="min-w-0 text-xs text-gray-600">
                            {currentHire.engagements[0].providerId &&
                            currentHire.engagements[0].providerName ? (
                                <Link
                                    href={`/admin/providers/${currentHire.engagements[0].providerId}`}
                                    className="font-medium text-indigo-600 hover:text-indigo-800"
                                >
                                    {currentHire.engagements[0].providerName}
                                </Link>
                            ) : currentHire.engagements[0].providerName ? (
                                <span className="font-medium">
                                    {currentHire.engagements[0].providerName}
                                </span>
                            ) : null}
                            {currentHire.engagements[0].providerName ? ' · ' : null}
                            {currentHire.engagements[0].serviceName}
                            {currentHire.engagements.length > 1
                                ? ` · +${currentHire.engagements.length - 1} more current`
                                : ''}
                        </span>
                    ) : stats?.completedCount ? (
                        <span className="text-xs text-gray-600">
                            {stats.completedCount} completed job
                            {stats.completedCount === 1 ? '' : 's'}
                        </span>
                    ) : null}
                </div>
            ) : null}

            <p className="mb-4 text-[14px] leading-relaxed text-gray-600">
                <span className="font-semibold text-gray-900">{stats?.bookingCount ?? (loading ? '…' : 0)}</span> bookings
                {' · '}
                <span className="font-semibold text-gray-900">{stats?.completedCount ?? (loading ? '…' : 0)}</span> completed
                {' · '}
                <span className="font-semibold text-gray-900">{stats?.activeCount ?? (loading ? '…' : 0)}</span> active
                {' · '}
                <span className="font-semibold text-gray-900">{stats?.uniqueCustomers ?? (loading ? '…' : 0)}</span> providers
                {' · '}
                <span className="font-semibold text-gray-900">
                    {stats?.hiredBeforeCustomers ?? (loading ? '…' : 0)}
                </span>{' '}
                hired before ({stats?.hiredBeforeBookings ?? 0} repeats)
                {' · '}
                <span className="font-semibold text-gray-900">
                    {stats ? formatCurrency(stats.completedRevenue) : loading ? '…' : formatCurrency(0)}
                </span>{' '}
                completed spend
            </p>

            {repeatProviders.length > 0 ? (
                <div className="mb-4 overflow-hidden rounded-lg border border-amber-200 bg-white shadow-sm">
                    <div className="border-b border-amber-100 bg-amber-50 px-4 py-3">
                        <h3 className="text-sm font-semibold text-amber-950">Repeat providers</h3>
                        <p className="mt-0.5 text-xs text-amber-800">
                            Providers with 2+ completed jobs for this customer.
                        </p>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead className="border-b border-gray-200 bg-gray-50">
                                <tr>
                                    <th className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Provider
                                    </th>
                                    <th className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Completed
                                    </th>
                                    <th className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Bookings
                                    </th>
                                    <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Spent
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {repeatProviders.map((provider) => (
                                    <tr key={provider.providerId} className="hover:bg-gray-50/80">
                                        <td className="px-4 py-3 text-sm font-medium text-gray-900">
                                            <Link
                                                href={`/admin/providers/${provider.providerId}`}
                                                className="text-indigo-600 hover:text-indigo-800"
                                            >
                                                {provider.providerName || 'Provider'}
                                            </Link>
                                        </td>
                                        <td className="px-4 py-3 text-sm tabular-nums text-gray-700">
                                            {provider.completedCount}
                                        </td>
                                        <td className="px-4 py-3 text-sm tabular-nums text-gray-700">
                                            {provider.bookingCount}
                                        </td>
                                        <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-gray-900">
                                            {formatCurrency(provider.totalSpent)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null}

            {loading ? (
                <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-8 text-gray-600 shadow-sm">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Loading service history…
                </div>
            ) : null}

            {error ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                    {error}
                </div>
            ) : null}

            {!loading && !error && items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center shadow-sm">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                        <History className="h-6 w-6" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-gray-900">No service history yet</h3>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-gray-600">
                        Bookings and logged history for this customer appear here and on the linked provider.
                    </p>
                    {canWriteBookings ? (
                        <Button
                            type="button"
                            onClick={openComposer}
                            className="mt-5 h-9 gap-2 bg-indigo-600 text-white hover:bg-indigo-500"
                        >
                            <Plus className="h-4 w-4" />
                            Add history
                        </Button>
                    ) : null}
                </div>
            ) : null}

            {!loading && !error && items.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead className="sticky top-0 z-10 border-b border-gray-200 bg-gray-50">
                                <tr>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Date
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Provider
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Worker
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Service
                                    </th>
                                    <th className="px-3 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Amount
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Commission
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Down pay
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Docs
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Booking
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Payment
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        History
                                    </th>
                                    <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                                        Follow-up
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {items.map((item) => (
                                    <Fragment key={item.id}>
                                    <tr className="align-top hover:bg-gray-50/80">
                                        <td className="whitespace-nowrap px-3 py-2.5 text-xs text-gray-600">
                                            {formatAdminDateTimeUtc(item.createdAt)}
                                            <div className="mt-1.5 flex items-center gap-2">
                                                <span className="font-mono text-[11px] text-gray-500">
                                                    #{formatBookingShortId(item.id)}
                                                </span>
                                                <button
                                                    type="button"
                                                    className="inline-flex h-7 items-center rounded-md border border-gray-200 bg-white px-2 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-gray-50"
                                                    onClick={() => setDetailBookingId(item.id)}
                                                >
                                                    Open
                                                </button>
                                            </div>
                                        </td>
                                        <td className="min-w-[180px] px-3 py-2.5 text-sm text-gray-700">
                                            {canWriteBookings && SUPPORTS_BOOKING_REASSIGNMENT ? (
                                                <div className="flex items-center gap-1.5">
                                                    <SearchSelect
                                                        id={`${formId}-provider-${item.id}`}
                                                        label="Provider"
                                                        hideLabel
                                                        compact
                                                        className="min-w-0 flex-1"
                                                        value={item.providerId || ''}
                                                        onChange={(value) => {
                                                            if (!value || value === item.providerId) return;
                                                            void assignProvider(item.id, value).catch(
                                                                (assignError: unknown) => {
                                                                    setError(
                                                                        assignError instanceof Error
                                                                            ? assignError.message
                                                                            : 'Failed to change provider'
                                                                    );
                                                                }
                                                            );
                                                        }}
                                                        options={providerOptions}
                                                        placeholder={item.providerName || 'Provider'}
                                                        searchPlaceholder="Search providers…"
                                                        emptyMessage="No matches"
                                                        loading={
                                                            providersLoading ||
                                                            assigningBookingId === item.id
                                                        }
                                                        loadingMessage="Loading providers…"
                                                        disabled={assigningBookingId === item.id}
                                                    />
                                                    {item.providerId ? (
                                                        <Link
                                                            href={`/admin/providers/${item.providerId}`}
                                                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-gray-200 text-gray-500 transition-colors hover:bg-gray-50 hover:text-indigo-600"
                                                            aria-label="Open provider"
                                                        >
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </Link>
                                                    ) : null}
                                                </div>
                                            ) : item.providerId ? (
                                                <Link
                                                    href={`/admin/providers/${item.providerId}`}
                                                    className="font-medium text-indigo-600 hover:text-indigo-800"
                                                >
                                                    {item.providerName || 'Provider'}
                                                </Link>
                                            ) : (
                                                item.providerName || '—'
                                            )}
                                        </td>
                                        <td className="min-w-[180px] px-3 py-2.5">
                                            {canWriteBookings && SUPPORTS_BOOKING_REASSIGNMENT && item.providerId ? (
                                                <SearchSelect
                                                    id={`${formId}-assign-${item.id}`}
                                                    label="Worker"
                                                    hideLabel
                                                    compact
                                                    value={item.handymanId || ''}
                                                    onChange={(value) => {
                                                        void assignHandyman(
                                                            item.id,
                                                            value,
                                                            item.providerId
                                                        ).catch((assignError: unknown) => {
                                                            setError(
                                                                assignError instanceof Error
                                                                    ? assignError.message
                                                                    : 'Failed to assign handyman'
                                                            );
                                                        });
                                                    }}
                                                    options={buildBookingWorkerOptions(
                                                        handymen,
                                                        providers,
                                                        item.providerId,
                                                        item.providerName || 'Provider'
                                                    )}
                                                    placeholder={item.providerName || 'Provider'}
                                                    searchPlaceholder="Search providers…"
                                                    emptyMessage="No matches"
                                                    loading={
                                                        handymenLoading ||
                                                        providersLoading ||
                                                        assigningBookingId === item.id
                                                    }
                                                    loadingMessage="Loading providers…"
                                                    disabled={assigningBookingId === item.id}
                                                />
                                            ) : item.handymanId ? (
                                                <Link
                                                    href="/admin/handyman"
                                                    className="text-sm font-medium text-indigo-600 hover:text-indigo-800"
                                                >
                                                    {item.handymanName || 'Worker'}
                                                </Link>
                                            ) : (
                                                <span className="text-sm text-gray-500">
                                                    {item.providerName || 'Provider'}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-sm font-medium text-gray-900">
                                            {item.serviceName || '—'}
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm font-semibold tabular-nums text-gray-900">
                                            {formatBookingAmount(item.amount)}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            {canWriteBookings ? (
                                                <BookingCommissionField
                                                    actorPath={`/api/admin/bookings/${encodeURIComponent(item.id)}`}
                                                    bookingId={item.id}
                                                    adminCommission={item.adminCommission ?? null}
                                                    suggestedCommission={item.suggestedCommission ?? 0}
                                                    onSaved={(value) => {
                                                        setItems((prev) =>
                                                            prev.map((row) =>
                                                                row.id === item.id
                                                                    ? { ...row, adminCommission: value }
                                                                    : row
                                                            )
                                                        );
                                                    }}
                                                />
                                            ) : (
                                                <span className="text-sm tabular-nums">
                                                    {item.adminCommission ?? item.suggestedCommission ?? '—'} ETB
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-xs text-gray-600">
                                            <button
                                                type="button"
                                                className="font-semibold text-indigo-600 hover:text-indigo-800"
                                                onClick={() =>
                                                    setClearanceOpenId((prev) =>
                                                        prev === item.id ? null : item.id
                                                    )
                                                }
                                            >
                                                {item.clearanceMeta
                                                    ? `${item.clearanceMeta.paymentPlan === 'full' ? '100%' : '50%'} · ${item.clearanceSuggestion?.firstDayDue ?? item.clearanceMeta.customerMonthly}`
                                                    : 'Clearance'}
                                            </button>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <button
                                                type="button"
                                                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                                                onClick={() =>
                                                    setDocsOpenId((prev) =>
                                                        prev === item.id ? null : item.id
                                                    )
                                                }
                                            >
                                                {(item.documentsPresent?.length ?? 0)}/5
                                            </button>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <AdminStatusBadge
                                                tone={getBookingJobStatusTone(
                                                    item.status,
                                                    item.hireStage
                                                )}
                                            >
                                                {formatBookingJobStatusLabel(
                                                    item.status,
                                                    item.hireStage
                                                )}
                                            </AdminStatusBadge>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <AdminStatusBadge
                                                tone={getBookingPaymentStatusTone(
                                                    item.paymentStatus,
                                                    item.paymentCompleted,
                                                    {
                                                        paymentCompleted: item.paymentCompleted,
                                                        payment_status: item.paymentStatus,
                                                        totalAmount: item.totalAmount ?? item.amount,
                                                        subTotal: item.subTotal,
                                                        price: item.price,
                                                        status: item.status,
                                                    }
                                                )}
                                            >
                                                {formatBookingPaymentStatusLabel(
                                                    item.paymentStatus,
                                                    item.paymentCompleted,
                                                    {
                                                        paymentCompleted: item.paymentCompleted,
                                                        payment_status: item.paymentStatus,
                                                        totalAmount: item.totalAmount ?? item.amount,
                                                        subTotal: item.subTotal,
                                                        price: item.price,
                                                        status: item.status,
                                                    }
                                                )}
                                            </AdminStatusBadge>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <div className="flex flex-col items-start gap-1.5">
                                                {item.isPastHire ? (
                                                    <AdminStatusBadge tone="info">Logged</AdminStatusBadge>
                                                ) : null}
                                                {item.hiredBefore ? (
                                                    <AdminStatusBadge tone="warning">
                                                        Hired before
                                                        {item.priorCompletedCount > 0
                                                            ? ` · ${item.priorCompletedCount} prior`
                                                            : ''}
                                                    </AdminStatusBadge>
                                                ) : (
                                                    <span className="text-xs text-gray-400">First hire</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <AdminNoteField
                                                display="text"
                                                value={item.followUp || ''}
                                                disabled={!canWriteBookings}
                                                onSave={async (followUp) => {
                                                    const response = await adminFetch(
                                                        `/api/admin/bookings/${encodeURIComponent(item.id)}/note`,
                                                        {
                                                            method: 'PATCH',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({
                                                                adminNote: followUp || null,
                                                            }),
                                                        }
                                                    );
                                                    const payload = (await response.json()) as {
                                                        error?: string;
                                                        detail?: string;
                                                        data?: {
                                                            adminNote?: string | null;
                                                            admin_note?: string | null;
                                                            followUp?: string;
                                                        };
                                                    };
                                                    if (!response.ok) {
                                                        throw new Error(
                                                            payload.error ||
                                                                payload.detail ||
                                                                'Failed to save follow-up'
                                                        );
                                                    }
                                                    setItems((prev) =>
                                                        prev.map((row) =>
                                                            row.id === item.id
                                                                ? {
                                                                      ...row,
                                                                      followUp:
                                                                          payload.data?.adminNote ??
                                                                          payload.data?.admin_note ??
                                                                          payload.data?.followUp ??
                                                                          followUp,
                                                                  }
                                                                : row
                                                        )
                                                    );
                                                }}
                                            />
                                        </td>
                                    </tr>
                                    {clearanceOpenId === item.id ? (
                                        <tr className="bg-gray-50/60">
                                            <td colSpan={12} className="px-4 py-3">
                                                <BookingClearancePanel
                                                    actorPath={`/api/admin/bookings/${encodeURIComponent(item.id)}`}
                                                    bookingId={item.id}
                                                    fromEreft={item.fromEreft === true}
                                                    companyName={item.companyName}
                                                    clearanceMeta={item.clearanceMeta ?? null}
                                                    clearanceSuggestion={
                                                        item.clearanceSuggestion ?? null
                                                    }
                                                    readOnly={!canWriteBookings}
                                                    onSaved={(meta, adminCommission) => {
                                                        setItems((prev) =>
                                                            prev.map((row) =>
                                                                row.id === item.id
                                                                    ? {
                                                                          ...row,
                                                                          clearanceMeta: meta,
                                                                          fromEreft: meta.fromEreft,
                                                                          adminCommission,
                                                                          suggestedCommission:
                                                                              meta.platformFee,
                                                                      }
                                                                    : row
                                                            )
                                                        );
                                                    }}
                                                />
                                            </td>
                                        </tr>
                                    ) : null}
                                    {docsOpenId === item.id ? (
                                        <tr className="bg-gray-50/60">
                                            <td colSpan={12} className="px-4 py-3">
                                                <BookingHistoryDocsPanel
                                                    bookingId={item.id}
                                                    documents={item.bookingDocuments ?? []}
                                                    readOnly
                                                    onChanged={(documents) => {
                                                        setItems((prev) =>
                                                            prev.map((row) =>
                                                                row.id === item.id
                                                                    ? {
                                                                          ...row,
                                                                          bookingDocuments: documents,
                                                                          documentsPresent: documents.map(
                                                                              (doc) => doc.type
                                                                          ),
                                                                      }
                                                                    : row
                                                            )
                                                        );
                                                    }}
                                                />
                                            </td>
                                        </tr>
                                    ) : null}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null}

            <AdminBookingDetailHost
                bookingId={detailBookingId}
                onClose={() => setDetailBookingId(null)}
                onChanged={() => {
                    void loadHistory();
                }}
            />
        </section>
    );
}
