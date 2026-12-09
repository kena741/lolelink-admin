'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { StorageImage } from '@/components/StorageImage';
import {
    Archive,
    Check,
    ChevronDown,
    Copy,
    CreditCard,
    ExternalLink,
    Loader2,
    MapPin,
    Trash2,
    Wallet,
} from 'lucide-react';
import {
    getBookingCustomerDisplayName,
    getBookingProviderDisplayName,
    type BookedService,
} from '@/features/bookedService/bookedServiceSlice';
import { fetchAllCustomers, type Customer } from '@/features/customer/customerSlice';
import { fetchProviders, type Provider } from '@/features/provider/providerSlice';
import { isAdminBookerBooking } from '@/lib/admin-booker-customer';
import { formatServiceDiscountLabel } from '@/lib/service-discount';
import {
    formatBookingAddress,
    formatBookingAmount,
    formatBookingDateTime,
    formatBookingShortId,
    formatPaymentMethodLabel,
    getBookingAnomalies,
    customerBookingFundsHeld,
    hasBookingCustomerRefund,
    parseBookingAmount,
    parseBookingCoupon,
    resolveBookingServiceImage,
    resolveBookingServiceName,
    sanitizePersonDisplayName,
} from '@/lib/booking-display';
import {
    clampCommissionPercent,
    computePercentCommissionFee,
    parseAdminCommissionConfig,
    resolveBookingAdminCommissionAmount,
    suggestBookingCommission,
    type AdminCommissionConfig,
} from '@/lib/booking-admin-commission';
import { computeProviderPayoutWithPercent } from '@/lib/booking-completion-payout';

import { formatDisplayPhone } from '@/lib/phone-display';
import { adminFetch } from '@/lib/admin-api';
import {
    BOOKING_JOB_STATUS_OPTIONS,
    formatBookingJobStatusLabel,
    formatBookingPaymentStatusLabel,
    type BookedServiceStatus,
} from '@/lib/booking-status';
import {
    getAdminStatusToneClasses,
    getBookingJobStatusTone,
    getBookingPaymentMethodTone,
    getBookingPaymentStatusTone,
} from '@/lib/admin-status-badge';
import { AdminStatusBadge } from '@/components/admin/data-table';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetBody, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { BookingIssuesPanel } from './BookingIssuesPanel';
import {
    BookingSettlementPanel,
    type BookingSettlementPayload,
} from './BookingSettlementPanel';
import { AdminNoteField } from '@/components/AdminNoteField';
import { BookingClearancePanel } from '@/components/bookings/BookingClearancePanel';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { normalizeLocalEthiopianPhone } from '@/lib/customer-phone-login';
import { cn } from '@/lib/utils';
import { isRecurringBooking } from '@/lib/recurring-payments';
import type {
    ClearanceMeta,
    RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';

function providerPhone(provider: Provider): string {
    return (provider.phoneNumber ?? provider.phone ?? '').trim();
}

function customerDisplayName(customer: Customer): string {
    const first = (customer.first_name ?? '').trim();
    const last = (customer.last_name ?? '').trim();
    return [first, last].filter(Boolean).join(' ').trim() || customer.email?.trim() || 'Customer';
}

function customerPhone(customer: Customer): string {
    return formatDisplayPhone(customer.phoneNumber ?? customer.mobile_number ?? customer.phone ?? '');
}

type CompletionCommissionPreset = '10' | '7' | 'custom';
type RecurringFeePreset = '1000' | '2000' | 'custom';

interface WalletLedgerRow {
    id: string;
    amount: string | null;
    isCredit: boolean | null;
    note: string | null;
    type: string | null;
    paymentType: string | null;
    createdDate: string | null;
}

function MetaRow({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className="grid grid-cols-[minmax(0,110px)_1fr] items-start gap-3 py-2 sm:grid-cols-[minmax(0,132px)_1fr]">
            <dt className="text-[12px] font-medium text-gray-500">{label}</dt>
            <dd className="min-w-0 wrap-break-word text-[13px] text-gray-900">{value}</dd>
        </div>
    );
}

function Section({
    title,
    children,
    className,
    action,
}: {
    title: string;
    children: React.ReactNode;
    className?: string;
    action?: React.ReactNode;
}) {
    return (
        <section className={cn('rounded-xl border border-gray-200 bg-white', className)}>
            <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
                <h3 className="text-[13px] font-semibold text-gray-900">{title}</h3>
                {action}
            </div>
            <div className="px-4 py-3">{children}</div>
        </section>
    );
}

function PersonBlock({
    title,
    name,
    email,
    phone,
    idLabel,
    idValue,
    detailHref,
    extra,
    badge,
    peerEditor,
}: {
    title: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    idLabel: string;
    idValue: string;
    detailHref?: string | null;
    extra?: React.ReactNode;
    badge?: string;
    peerEditor?: React.ReactNode;
}) {
    const initial = name.trim().charAt(0).toUpperCase() || '?';
    return (
        <Section title={title}>
            <div className="mb-3 flex items-center gap-3">
                <span
                    aria-hidden
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700 ring-1 ring-indigo-100"
                >
                    {initial}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                        <p className="truncate text-sm font-semibold text-gray-900">{name || '—'}</p>
                        {detailHref ? (
                            <Link
                                href={detailHref}
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-gray-200 text-gray-500 transition-colors hover:bg-gray-50 hover:text-indigo-600"
                                aria-label={`Open ${title.toLowerCase()}`}
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                        ) : null}
                    </div>
                    {badge ? (
                        <span className="mt-0.5 inline-flex rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
                            {badge}
                        </span>
                    ) : null}
                    {email ? <p className="truncate text-xs text-gray-500">{email}</p> : null}
                </div>
            </div>
            <dl className="divide-y divide-gray-100">
                <MetaRow label="Phone" value={formatDisplayPhone(phone) || '—'} />
                <MetaRow
                    label={idLabel}
                    value={
                        <span className="font-mono text-[12px] text-gray-700" title={idValue}>
                            {idValue.length > 12 ? `${idValue.slice(0, 8)}…` : idValue}
                        </span>
                    }
                />
                {extra}
            </dl>
            {peerEditor ? <div className="mt-3 border-t border-gray-100 pt-3">{peerEditor}</div> : null}
        </Section>
    );
}

function JobStatusBadge({ status }: { status?: string }) {
    return (
        <AdminStatusBadge tone={getBookingJobStatusTone(status)}>
            {formatBookingJobStatusLabel(status)}
        </AdminStatusBadge>
    );
}

function JobStatusDropdown({
    status,
    disabled,
    updating,
    onChange,
}: {
    status?: string;
    disabled?: boolean;
    updating?: boolean;
    onChange: (status: BookedServiceStatus) => void;
}) {
    const current = status ?? 'pending';
    const toneClass = getAdminStatusToneClasses(getBookingJobStatusTone(current));

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={disabled || updating}>
                <button
                    type="button"
                    className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold transition-colors duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2',
                        'disabled:opacity-60',
                        toneClass
                    )}
                    aria-label="Change job status"
                >
                    {updating ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                    {formatBookingJobStatusLabel(current)}
                    <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-110 w-56">
                {BOOKING_JOB_STATUS_OPTIONS.map((option) => {
                    const selected = option.value === current;
                    return (
                        <DropdownMenuItem
                            key={option.value}
                            onSelect={() => {
                                if (!selected) onChange(option.value);
                            }}
                            className="justify-between gap-3"
                        >
                            <span
                                className={cn(
                                    'inline-flex rounded-md px-2 py-0.5 text-[12px] font-semibold',
                                    getAdminStatusToneClasses(getBookingJobStatusTone(option.value))
                                )}
                            >
                                {option.label}
                            </span>
                            {selected ? <Check className="h-4 w-4 shrink-0 text-foreground" aria-hidden /> : null}
                        </DropdownMenuItem>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function primaryButtonClassName(extra?: string) {
    return cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 text-[13px] font-semibold text-white',
        'transition-colors duration-150 hover:bg-indigo-700',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        extra
    );
}

function secondaryButtonClassName(extra?: string) {
    return cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-4 text-[13px] font-medium text-gray-700',
        'transition-colors duration-150 hover:bg-gray-50',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200 focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        extra
    );
}

export function BookingDetailModal({
    open,
    booking,
    loading,
    highlightIssues = false,
    onClose,
    onDelete,
    deleting,
    canDelete,
    onVerifyPayment,
    verifyingPayment = false,
    onRecollectPayment,
    recollectingPayment = false,
    onSettlePayment,
    settlingPayment = false,
    onUpdateStatus,
    updatingStatus = false,
    onSaveFollowUp,
    onChangeProvider,
    onChangeCustomer,
}: {
    open: boolean;
    booking: BookedService | null;
    loading: boolean;
    highlightIssues?: boolean;
    onClose: () => void;
    onDelete: (id: string) => Promise<void>;
    deleting: boolean;
    canDelete: boolean;
    onVerifyPayment?: (id: string) => Promise<void>;
    verifyingPayment?: boolean;
    onRecollectPayment?: (id: string, mode: 'wallet' | 'mark_paid') => Promise<void>;
    recollectingPayment?: boolean;
    onSettlePayment?: (id: string, payload: BookingSettlementPayload) => Promise<void>;
    settlingPayment?: boolean;
    onUpdateStatus?: (
        id: string,
        status: BookedServiceStatus,
        options?: {
            applyCommission?: boolean;
            commissionPercent?: number;
            commissionAmount?: number;
        }
    ) => Promise<void>;
    updatingStatus?: boolean;
    onSaveFollowUp?: (id: string, note: string) => Promise<void>;
    onChangeProvider?: (bookingId: string, providerId: string) => Promise<void>;
    onChangeCustomer?: (bookingId: string, customerId: string) => Promise<void>;
}) {
    const dispatch = useAppDispatch();
    const { providers, loading: providersLoading } = useAppSelector((state) => state.provider);
    const { customers, loading: customersLoading } = useAppSelector((state) => state.customer);
    const [walletRows, setWalletRows] = useState<WalletLedgerRow[]>([]);
    const [walletLoading, setWalletLoading] = useState(false);
    const [commissionConfig, setCommissionConfig] = useState<AdminCommissionConfig | null>(null);
    const [completionCommissionPreset, setCompletionCommissionPreset] =
        useState<CompletionCommissionPreset>('10');
    const [customCompletionCommissionPercent, setCustomCompletionCommissionPercent] = useState('10');
    const [recurringFeePreset, setRecurringFeePreset] = useState<RecurringFeePreset>('1000');
    const [customRecurringFee, setCustomRecurringFee] = useState('1000');
    const [clearanceMeta, setClearanceMeta] = useState<ClearanceMeta | null>(null);
    const [clearanceSuggestion, setClearanceSuggestion] =
        useState<RecurringClearanceSuggestion | null>(null);
    const [fromEreft, setFromEreft] = useState(false);
    const [companyName, setCompanyName] = useState<string | null>(null);
    const [clearanceLoading, setClearanceLoading] = useState(false);
    const [idCopied, setIdCopied] = useState(false);
    const [peerSaving, setPeerSaving] = useState<'customer' | 'provider' | null>(null);
    const [peerError, setPeerError] = useState<string | null>(null);
    const issuesSectionRef = useRef<HTMLElement>(null);

    useEffect(() => {
        if (!open || !canDelete) return;
        if (onChangeProvider) void dispatch(fetchProviders());
        if (onChangeCustomer) void dispatch(fetchAllCustomers());
    }, [open, canDelete, onChangeProvider, onChangeCustomer, dispatch]);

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

    const customerOptions = useMemo<SearchSelectOption[]>(() => {
        return customers
            .filter((customer): customer is Customer & { id: string } => Boolean(customer.id) && !customer.archived_at)
            .map((customer) => {
                const name = customerDisplayName(customer);
                const phone = customerPhone(customer);
                return {
                    value: customer.id,
                    label: name,
                    description: [phone, customer.email].filter(Boolean).join(' · ') || undefined,
                    searchText: [name, phone, customer.email, customer.id].filter(Boolean).join(' '),
                };
            });
    }, [customers]);

    const canVerifyChapa =
        Boolean(onVerifyPayment) &&
        Boolean(booking?.id) &&
        booking?.paymentCompleted !== true &&
        (booking?.payment_status ?? '') === 'pending_payment';

    const paymentStatusLower = (booking?.payment_status ?? '').toLowerCase();
    const isBookingUnpaid =
        Boolean(booking?.id) &&
        booking?.paymentCompleted !== true &&
        paymentStatusLower !== 'payment_completed';

    const needsRecollect =
        Boolean(onRecollectPayment) &&
        Boolean(booking?.id) &&
        (booking?.customer_refund_recorded === true ||
            hasBookingCustomerRefund(
                booking?.id ?? '',
                walletRows.filter((row) => row.isCredit === true)
            )) &&
        !customerBookingFundsHeld(booking?.id ?? '', walletRows);

    const canAdminMarkPaid = Boolean(onRecollectPayment) && isBookingUnpaid;
    const canSettlePayment = Boolean(onSettlePayment) && Boolean(booking?.id) && canDelete;

    const canEditStatus = Boolean(onUpdateStatus) && Boolean(booking?.id);
    const bookingIsRecurring = booking ? isRecurringBooking(booking) : false;

    const resolvedCompletionCommissionPercent = (() => {
        if (completionCommissionPreset === '10') return 10;
        if (completionCommissionPreset === '7') return 7;
        return clampCommissionPercent(parseFloat(customCompletionCommissionPercent));
    })();

    const resolvedRecurringCommissionAmount = (() => {
        if (recurringFeePreset === '1000') return 1000;
        if (recurringFeePreset === '2000') return 2000;
        const custom = Number(customRecurringFee);
        return Number.isFinite(custom) && custom >= 0 ? Math.round(custom * 100) / 100 : 0;
    })();

    const completePayoutPreview = (() => {
        if (!booking) return null;
        const platform =
            parseBookingAmount(booking.totalAmount) ?? parseBookingAmount(booking.price) ?? 0;
        if (!(platform > 0)) return null;
        const feeBase =
            parseBookingAmount(booking.price) ??
            parseBookingAmount(booking.subTotal) ??
            platform;
        const hybrid = feeBase > platform + 0.009;
        if (bookingIsRecurring) {
            const fee = resolvedRecurringCommissionAmount;
            return {
                gross: platform,
                fee,
                payout: Math.max(0, Math.round((platform - fee) * 100) / 100),
                percent: feeBase > 0 ? Math.round((fee / feeBase) * 1000) / 10 : 0,
                hybrid,
                mode: 'fixed' as const,
            };
        }
        const fee =
            resolvedCompletionCommissionPercent > 0
                ? computePercentCommissionFee(
                      hybrid ? feeBase : platform,
                      resolvedCompletionCommissionPercent
                  )
                : 0;
        const payout = hybrid
            ? Math.max(0, Math.round((platform - fee) * 100) / 100)
            : computeProviderPayoutWithPercent(platform, resolvedCompletionCommissionPercent);
        return {
            gross: platform,
            fee,
            payout,
            percent: resolvedCompletionCommissionPercent,
            hybrid,
            mode: 'percent' as const,
        };
    })();

    const changeJobStatus = (status: BookedServiceStatus) => {
        if (!booking || !onUpdateStatus) return;
        void onUpdateStatus(
            booking.id,
            status,
            status === 'completed'
                ? bookingIsRecurring
                    ? {
                          applyCommission: resolvedRecurringCommissionAmount > 0,
                          commissionAmount: resolvedRecurringCommissionAmount,
                      }
                    : {
                          applyCommission: resolvedCompletionCommissionPercent > 0,
                          commissionPercent: resolvedCompletionCommissionPercent,
                      }
                : undefined
        );
    };

    useEffect(() => {
        if (!booking) return;
        const base =
            parseBookingAmount(booking.price) ??
            parseBookingAmount(booking.subTotal) ??
            parseBookingAmount(booking.totalAmount) ??
            0;
        const suggested = suggestBookingCommission({
            isRecurring: isRecurringBooking(booking),
            baseAmount: base,
            storedCommission: parseBookingAmount(booking.adminCommission),
            providerSalary: clearanceMeta?.providerSalary ?? null,
        });
        if (suggested.mode !== 'fixed') {
            setCompletionCommissionPreset('10');
            setCustomCompletionCommissionPercent('10');
            return;
        }
        if (suggested.fee === 1000) setRecurringFeePreset('1000');
        else if (suggested.fee === 2000) setRecurringFeePreset('2000');
        else {
            setRecurringFeePreset('custom');
            setCustomRecurringFee(String(suggested.fee));
        }
    }, [
        booking?.id,
        booking?.adminCommission,
        booking?.price,
        booking?.subTotal,
        booking?.totalAmount,
        booking?.nextCycleDue,
        booking?.currentPeriodStart,
        booking?.currentPeriodEnd,
        clearanceMeta?.providerSalary,
    ]);

    useEffect(() => {
        if (!open || !booking?.id) {
            setClearanceMeta(null);
            setClearanceSuggestion(null);
            setFromEreft(false);
            setCompanyName(null);
            return;
        }
        let cancelled = false;
        setClearanceLoading(true);
        void (async () => {
            try {
                const res = await adminFetch(`/api/admin/bookings/${encodeURIComponent(booking.id)}`);
                const payload = (await res.json().catch(() => null)) as {
                    data?: {
                        clearanceMeta?: ClearanceMeta | null;
                        clearanceSuggestion?: RecurringClearanceSuggestion | null;
                        fromEreft?: boolean;
                        companyName?: string | null;
                    };
                } | null;
                if (cancelled) return;
                if (!res.ok) {
                    setClearanceMeta(null);
                    setClearanceSuggestion(null);
                    setFromEreft(false);
                    setCompanyName(null);
                    return;
                }
                setClearanceMeta(payload?.data?.clearanceMeta ?? null);
                setClearanceSuggestion(payload?.data?.clearanceSuggestion ?? null);
                setFromEreft(payload?.data?.fromEreft === true);
                setCompanyName(payload?.data?.companyName ?? null);
            } catch {
                if (!cancelled) {
                    setClearanceMeta(null);
                    setClearanceSuggestion(null);
                    setFromEreft(false);
                    setCompanyName(null);
                }
            } finally {
                if (!cancelled) setClearanceLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [open, booking?.id]);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        void (async () => {
            try {
                const res = await adminFetch('/api/admin/bookings/commission-config');
                const payload = (await res.json().catch(() => null)) as {
                    defaultCommissionRate?: number;
                    data?: { value?: number; isFix?: boolean; active?: boolean };
                } | null;
                if (cancelled) return;
                if (!res.ok) {
                    setCommissionConfig(null);
                    return;
                }
                if (payload?.data) {
                    setCommissionConfig(parseAdminCommissionConfig(payload.data));
                } else {
                    const rate = Number(payload?.defaultCommissionRate ?? 10);
                    setCommissionConfig(
                        parseAdminCommissionConfig({ value: rate, isFix: false, active: true })
                    );
                }
            } catch {
                if (!cancelled) setCommissionConfig(null);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [open]);

    useEffect(() => {
        if (!open || !booking?.id) {
            setWalletRows([]);
            return;
        }

        let cancelled = false;
        const bookingId = booking.id;

        async function loadWalletRows() {
            setWalletLoading(true);
            try {
                const res = await adminFetch(
                    `/api/admin/bookings/${encodeURIComponent(bookingId)}/wallet-ledger`
                );
                const payload = (await res.json().catch(() => null)) as {
                    data?: WalletLedgerRow[];
                    error?: string;
                } | null;
                if (cancelled) return;
                if (!res.ok) throw new Error(payload?.error || 'Failed to load wallet ledger');
                setWalletRows(payload?.data ?? []);
            } catch {
                if (!cancelled) setWalletRows([]);
            } finally {
                if (!cancelled) setWalletLoading(false);
            }
        }

        void loadWalletRows();

        return () => {
            cancelled = true;
        };
    }, [open, booking?.id, booking?.paymentType, booking?.payment_id, booking?.paymentCompleted]);

    const bookingRecord = booking as unknown as Record<string, unknown>;
    const anomalies = booking ? getBookingAnomalies(bookingRecord) : [];

    useEffect(() => {
        if (!open || loading || !highlightIssues || anomalies.length === 0) return;

        const frame = window.requestAnimationFrame(() => {
            issuesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });

        return () => window.cancelAnimationFrame(frame);
    }, [open, loading, highlightIssues, anomalies.length, booking?.id]);

    if (!open) return null;

    const serviceName = booking ? resolveBookingServiceName(bookingRecord) : '—';
    const serviceImage = booking ? resolveBookingServiceImage(bookingRecord) : null;
    const coupon = booking ? parseBookingCoupon(booking.coupon) : null;
    const extraChargeModel =
        booking?.extraChargeModel && typeof booking.extraChargeModel === 'object'
            ? (booking.extraChargeModel as Record<string, unknown>)
            : null;
    const totalAmount = booking ? parseBookingAmount(booking.totalAmount ?? booking.price) : null;
    const commissionAmount =
        booking != null ? resolveBookingAdminCommissionAmount(booking, commissionConfig) : 0;
    const isArchived = booking?.is_archived === true;

    const snapshotItems = booking
        ? [
              {
                  label: 'Total',
                  value: (
                      <span
                          className={cn(
                              'font-semibold tabular-nums',
                              totalAmount !== null && totalAmount < 0 ? 'text-rose-600' : 'text-gray-900'
                          )}
                      >
                          {formatBookingAmount(booking.totalAmount ?? booking.price)}
                      </span>
                  ),
              },
              {
                  label: 'Method',
                  value: (
                      <AdminStatusBadge tone={getBookingPaymentMethodTone(booking.paymentType)}>
                          {formatPaymentMethodLabel(booking.paymentType)}
                      </AdminStatusBadge>
                  ),
              },
              {
                  label: 'Payment',
                  value: (
                      <AdminStatusBadge
                          tone={getBookingPaymentStatusTone(
                              booking.payment_status,
                              booking.paymentCompleted,
                              {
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
                              }
                          )}
                        >
                          {formatBookingPaymentStatusLabel(
                              booking.payment_status,
                              booking.paymentCompleted,
                              {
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
                              }
                          )}
                      </AdminStatusBadge>
                  ),
              },
              {
                  label: 'Job',
                  value: canEditStatus && onUpdateStatus ? (
                      <div className="flex flex-col items-start gap-2">
                          <JobStatusDropdown
                              status={booking.status}
                              updating={updatingStatus}
                              onChange={changeJobStatus}
                          />
                          {booking.status !== 'completed' ? (
                              <details className="max-w-xs text-[11px] leading-snug text-gray-600">
                                  <summary className="cursor-pointer list-none font-medium text-gray-500 transition-colors hover:text-gray-800 [&::-webkit-details-marker]:hidden">
                                      {bookingIsRecurring
                                          ? `Platform fee · ${formatBookingAmount(resolvedRecurringCommissionAmount)}`
                                          : `Platform fee · ${resolvedCompletionCommissionPercent}%`}
                                  </summary>
                                  <div className="mt-2 space-y-2">
                                      {bookingIsRecurring ? (
                                          <>
                                              <div className="flex flex-wrap gap-1.5">
                                                  {(['1000', '2000', 'custom'] as const).map(
                                                      (preset) => (
                                                          <button
                                                              key={preset}
                                                              type="button"
                                                              onClick={() =>
                                                                  setRecurringFeePreset(preset)
                                                              }
                                                              className={cn(
                                                                  'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                                  recurringFeePreset === preset
                                                                      ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                                                      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                                              )}
                                                          >
                                                              {preset === 'custom'
                                                                  ? 'Custom'
                                                                  : `ETB ${Number(preset).toLocaleString('en-US')}`}
                                                          </button>
                                                      )
                                                  )}
                                              </div>
                                              {recurringFeePreset === 'custom' ? (
                                                  <label className="flex items-center gap-2">
                                                      <span>ETB</span>
                                                      <input
                                                          type="number"
                                                          min={0}
                                                          step={0.01}
                                                          value={customRecurringFee}
                                                          onChange={(event) =>
                                                              setCustomRecurringFee(
                                                                  event.target.value
                                                              )
                                                          }
                                                          className="h-8 w-24 rounded-md border border-gray-200 px-2 text-xs text-gray-900"
                                                      />
                                                  </label>
                                              ) : null}
                                          </>
                                      ) : (
                                          <>
                                              <div className="flex flex-wrap gap-1.5">
                                                  {(['10', '7', 'custom'] as const).map(
                                                      (preset) => (
                                                          <button
                                                              key={preset}
                                                              type="button"
                                                              onClick={() =>
                                                                  setCompletionCommissionPreset(
                                                                      preset
                                                                  )
                                                              }
                                                              className={cn(
                                                                  'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                                  completionCommissionPreset ===
                                                                      preset
                                                                      ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                                                      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                                              )}
                                                          >
                                                              {preset === 'custom'
                                                                  ? 'Custom'
                                                                  : `${preset}%`}
                                                          </button>
                                                      )
                                                  )}
                                              </div>
                                              {completionCommissionPreset === 'custom' ? (
                                                  <label className="flex items-center gap-2">
                                                      <span>Percent</span>
                                                      <input
                                                          type="number"
                                                          min={0}
                                                          max={100}
                                                          step={0.01}
                                                          value={customCompletionCommissionPercent}
                                                          onChange={(event) =>
                                                              setCustomCompletionCommissionPercent(
                                                                  event.target.value
                                                              )
                                                          }
                                                          className="h-8 w-20 rounded-md border border-gray-200 px-2 text-xs text-gray-900"
                                                      />
                                                  </label>
                                              ) : null}
                                          </>
                                      )}
                                      {completePayoutPreview ? (
                                          <p className="font-medium text-gray-800">
                                              Provider wallet +
                                              {formatBookingAmount(completePayoutPreview.payout)}
                                              {completePayoutPreview.fee > 0
                                                  ? ` (fee ${formatBookingAmount(completePayoutPreview.fee)}${
                                                        completePayoutPreview.mode === 'percent'
                                                            ? ` · ${completePayoutPreview.percent}%`
                                                            : ''
                                                    })`
                                                  : ' (full service)'}
                                              {completePayoutPreview.hybrid
                                                  ? ' · hybrid: fee from job total, credit from platform collected'
                                                  : ''}
                                          </p>
                                      ) : null}
                                  </div>
                              </details>
                          ) : null}
                      </div>
                  ) : (
                      <JobStatusBadge status={booking.status} />
                  ),
              },
          ]
        : [];

    return (
        <Sheet open={open} onClose={onClose} widthClassName="w-full max-w-3xl lg:max-w-4xl">
            <SheetHeader onClose={onClose} className="border-gray-200 bg-white px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-start gap-3">
                    {serviceImage ? (
                        <StorageImage
                            src={serviceImage}
                            alt=""
                            width={48}
                            height={48}
                            className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-gray-200"
                        />
                    ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200">
                            <CreditCard className="h-5 w-5 text-gray-400" aria-hidden />
                        </div>
                    )}
                    <div className="min-w-0 flex-1">
                        <SheetTitle>{loading ? 'Loading booking…' : serviceName}</SheetTitle>
                        {booking ? (
                            <SheetDescription>
                                <span className="inline-flex flex-wrap items-center gap-2">
                                    <span
                                        className="font-mono text-xs font-medium text-gray-600"
                                        title={booking.id}
                                    >
                                        #{formatBookingShortId(booking.id)}
                                    </span>
                                    <button
                                        type="button"
                                        className="inline-flex h-7 items-center gap-1 rounded-md border border-gray-200 bg-white px-2 text-[11px] font-semibold text-gray-600 transition-colors hover:bg-gray-50"
                                        title={booking.id}
                                        onClick={() => {
                                            void navigator.clipboard.writeText(booking.id).then(() => {
                                                setIdCopied(true);
                                                window.setTimeout(() => setIdCopied(false), 1500);
                                            });
                                        }}
                                    >
                                        {idCopied ? (
                                            <Check className="h-3 w-3 text-emerald-600" aria-hidden />
                                        ) : (
                                            <Copy className="h-3 w-3" aria-hidden />
                                        )}
                                        {idCopied ? 'Copied' : 'Copy ID'}
                                    </button>
                                    {isArchived ? (
                                        <span
                                            className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                                            title={booking.archive_note ?? 'Archived'}
                                        >
                                            <Archive className="h-3 w-3" aria-hidden />
                                            Archived
                                        </span>
                                    ) : null}
                                </span>
                            </SheetDescription>
                        ) : null}
                    </div>
                </div>
            </SheetHeader>

            <SheetBody className="space-y-4 bg-gray-50/80 px-4 py-4 sm:px-6">
                {loading && !booking ? (
                    <div className="space-y-3" aria-busy="true" aria-label="Loading booking details">
                        {Array.from({ length: 4 }).map((_, index) => (
                            <div key={index} className="h-28 animate-pulse rounded-xl bg-white ring-1 ring-gray-100" />
                        ))}
                    </div>
                ) : null}

                {!loading && booking ? (
                    <>
                        <BookingIssuesPanel
                            ref={issuesSectionRef}
                            anomalies={anomalies}
                            highlighted={highlightIssues && anomalies.length > 0}
                        />

                        {needsRecollect && onRecollectPayment ? (
                            <div
                                role="status"
                                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
                            >
                                <p className="text-[13px] font-medium text-amber-950">
                                    Customer was refunded. Re-collect payment before completing the job.
                                </p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        disabled={recollectingPayment}
                                        onClick={() => void onRecollectPayment(booking.id, 'wallet')}
                                        className={primaryButtonClassName('h-9 px-3 text-xs')}
                                    >
                                        {recollectingPayment ? 'Working…' : 'Re-collect from wallet'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={recollectingPayment}
                                        onClick={() => void onRecollectPayment(booking.id, 'mark_paid')}
                                        className={secondaryButtonClassName('h-9 px-3 text-xs')}
                                    >
                                        Mark re-collected
                                    </button>
                                </div>
                            </div>
                        ) : null}

                        {canAdminMarkPaid && onRecollectPayment && !needsRecollect ? (
                            <div
                                role="status"
                                className="rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3"
                            >
                                <p className="text-[13px] font-medium text-indigo-950">
                                    {isAdminBookerBooking(booking)
                                        ? 'Admin booked — record offline payment. Provider is paid when you set status to Completed.'
                                        : 'Mark as paid is for full on-platform settlement only. For 50% down + cash to provider, use Settlement below.'}
                                </p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        disabled={recollectingPayment}
                                        onClick={() => void onRecollectPayment(booking.id, 'mark_paid')}
                                        className={primaryButtonClassName('h-9 px-3 text-xs')}
                                    >
                                        {recollectingPayment ? 'Working…' : 'Mark as paid (admin)'}
                                    </button>
                                </div>
                            </div>
                        ) : null}

                        {canSettlePayment && onSettlePayment ? (
                            <BookingSettlementPanel
                                booking={booking}
                                disabled={!canDelete}
                                busy={settlingPayment}
                                onSettle={(payload) => onSettlePayment(booking.id, payload)}
                            />
                        ) : null}

                        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-gray-200 bg-gray-200 sm:grid-cols-4">
                            {snapshotItems.map((item) => (
                                <div key={item.label} className="bg-white px-3 py-3 sm:px-4">
                                    <p className="text-[11px] font-medium text-gray-500">{item.label}</p>
                                    <div className="mt-1.5 min-h-8 flex items-center">{item.value}</div>
                                </div>
                            ))}
                        </div>

                        {peerError ? (
                            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                                {peerError}
                            </div>
                        ) : null}

                        <div className="grid gap-4 md:grid-cols-2">
                            <PersonBlock
                                title="Customer"
                                name={sanitizePersonDisplayName(getBookingCustomerDisplayName(booking))}
                                email={booking.email}
                                phone={booking.phoneNumber}
                                idLabel="Customer ID"
                                idValue={booking.customer_id || '—'}
                                detailHref={
                                    booking.customer_id
                                        ? `/admin/customers/${booking.customer_id}`
                                        : null
                                }
                                badge={isAdminBookerBooking(booking) ? 'Admin booked' : undefined}
                                peerEditor={
                                    canDelete && onChangeCustomer && booking.provider_id ? (
                                        <SearchSelect
                                            id="booking-change-customer"
                                            label="Change customer"
                                            value={booking.customer_id || ''}
                                            onChange={(value) => {
                                                if (!value || value === booking.customer_id) return;
                                                setPeerError(null);
                                                setPeerSaving('customer');
                                                void onChangeCustomer(booking.id, value)
                                                    .catch((error: unknown) => {
                                                        setPeerError(
                                                            error instanceof Error
                                                                ? error.message
                                                                : 'Failed to change customer'
                                                        );
                                                    })
                                                    .finally(() => setPeerSaving(null));
                                            }}
                                            options={customerOptions}
                                            placeholder="Search customers…"
                                            searchPlaceholder="Search customers…"
                                            emptyMessage="No matches"
                                            loading={customersLoading || peerSaving === 'customer'}
                                            loadingMessage="Saving…"
                                            disabled={peerSaving !== null}
                                            compact
                                        />
                                    ) : null
                                }
                            />
                            <PersonBlock
                                title="Provider"
                                name={sanitizePersonDisplayName(getBookingProviderDisplayName(booking))}
                                email={booking.providerEmail}
                                phone={booking.providerPhone}
                                idLabel="Provider ID"
                                idValue={booking.provider_id || '—'}
                                detailHref={
                                    booking.provider_id
                                        ? `/admin/providers/${booking.provider_id}`
                                        : null
                                }
                                extra={
                                    <MetaRow
                                        label="Assignment"
                                        value={
                                            booking.providerMySelf === false
                                                ? 'Other handyman'
                                                : 'Myself'
                                        }
                                    />
                                }
                                peerEditor={
                                    canDelete && onChangeProvider && booking.customer_id ? (
                                        <SearchSelect
                                            id="booking-change-provider"
                                            label="Change provider"
                                            value={booking.provider_id || ''}
                                            onChange={(value) => {
                                                if (!value || value === booking.provider_id) return;
                                                setPeerError(null);
                                                setPeerSaving('provider');
                                                void onChangeProvider(booking.id, value)
                                                    .catch((error: unknown) => {
                                                        setPeerError(
                                                            error instanceof Error
                                                                ? error.message
                                                                : 'Failed to change provider'
                                                        );
                                                    })
                                                    .finally(() => setPeerSaving(null));
                                            }}
                                            options={providerOptions}
                                            placeholder="Search providers…"
                                            searchPlaceholder="Search providers…"
                                            emptyMessage="No matches"
                                            loading={providersLoading || peerSaving === 'provider'}
                                            loadingMessage="Saving…"
                                            disabled={peerSaving !== null}
                                            compact
                                        />
                                    ) : null
                                }
                            />
                        </div>

                        <Section title="Financial breakdown">
                            <dl className="grid gap-x-6 sm:grid-cols-2">
                                <MetaRow
                                    label="Job total"
                                    value={formatBookingAmount(
                                        booking.price ?? booking.subTotal ?? booking.totalAmount
                                    )}
                                />
                                <MetaRow label="Discount" value={formatServiceDiscountLabel(booking.discount)} />
                                <MetaRow label="Subtotal" value={formatBookingAmount(booking.subTotal)} />
                                <MetaRow
                                    label="Extra charge"
                                    value={formatBookingAmount(booking.extraChargeAmount)}
                                />
                                <MetaRow
                                    label="Coupon"
                                    value={
                                        coupon
                                            ? `${coupon.code ?? '—'} (${coupon.amount ?? '0'})${
                                                  coupon.active ? '' : ' · inactive'
                                              }`
                                            : '—'
                                    }
                                />
                                <MetaRow
                                    label="Admin commission"
                                    value={commissionAmount > 0 ? formatBookingAmount(commissionAmount) : '—'}
                                />
                                <MetaRow
                                    label="Platform collected"
                                    value={
                                        <span
                                            className={cn(
                                                'text-sm font-semibold tabular-nums',
                                                totalAmount !== null && totalAmount < 0
                                                    ? 'text-rose-600'
                                                    : 'text-gray-900'
                                            )}
                                        >
                                            {formatBookingAmount(booking.totalAmount ?? booking.price)}
                                        </span>
                                    }
                                />
                                {booking.price != null &&
                                totalAmount != null &&
                                Number(booking.price) > totalAmount + 0.009 ? (
                                    <MetaRow
                                        label="Cash to provider"
                                        value={formatBookingAmount(Number(booking.price) - totalAmount)}
                                    />
                                ) : null}
                            </dl>
                            {extraChargeModel ? (
                                <p className="mt-2 border-t border-gray-100 pt-3 text-[13px] text-gray-600">
                                    Extra charge note:{' '}
                                    {typeof extraChargeModel.chargeDetail === 'string'
                                        ? extraChargeModel.chargeDetail
                                        : '—'}
                                </p>
                            ) : null}
                        </Section>

                        {booking?.id ? (
                            <div className="border-t border-gray-100 pt-4">
                                <p className="mb-3 text-[13px] font-semibold text-gray-900">Clearance</p>
                                {clearanceLoading ? (
                                    <p className="text-[13px] text-gray-500">Loading…</p>
                                ) : (
                                    <BookingClearancePanel
                                        actorPath={`/api/admin/bookings/${encodeURIComponent(booking.id)}`}
                                        bookingId={booking.id}
                                        fromEreft={fromEreft}
                                        companyName={companyName}
                                        clearanceMeta={clearanceMeta}
                                        clearanceSuggestion={clearanceSuggestion}
                                        readOnly={!canDelete}
                                        onSaved={(meta) => {
                                            setClearanceMeta(meta);
                                            setFromEreft(meta.fromEreft);
                                        }}
                                    />
                                )}
                            </div>
                        ) : null}

                        <div className="grid gap-4 md:grid-cols-2">
                            <Section title="Payment">
                                <dl className="divide-y divide-gray-100">
                                    <MetaRow
                                        label="Method"
                                        value={formatPaymentMethodLabel(booking.paymentType)}
                                    />
                                    <MetaRow
                                        label="Status"
                                        value={formatBookingPaymentStatusLabel(
                                            booking.payment_status,
                                            booking.paymentCompleted,
                                            {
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
                                            }
                                        )}
                                    />
                                    <MetaRow
                                        label="Marked paid"
                                        value={booking.paymentCompleted ? 'Yes' : 'No'}
                                    />
                                    <MetaRow
                                        label="Pricing"
                                        value={
                                            isRecurringBooking(booking)
                                                ? 'Recurring'
                                                : 'One-time'
                                        }
                                    />
                                    <MetaRow
                                        label="Period start"
                                        value={formatBookingDateTime(booking.currentPeriodStart)}
                                    />
                                    <MetaRow
                                        label="Period end"
                                        value={formatBookingDateTime(booking.currentPeriodEnd)}
                                    />
                                    <MetaRow
                                        label="Next cycle due"
                                        value={booking.nextCycleDue === true ? 'Yes' : 'No'}
                                    />
                                    <MetaRow
                                        label="Payment ID"
                                        value={
                                            booking.payment_id ? (
                                                <span className="font-mono text-[12px]">{booking.payment_id}</span>
                                            ) : (
                                                '—'
                                            )
                                        }
                                    />
                                    {isArchived ? (
                                        <MetaRow
                                            label="Archive note"
                                            value={booking.archive_note?.trim() || 'Archived'}
                                        />
                                    ) : null}
                                </dl>
                            </Section>

                            <Section title="Job lifecycle">
                                <dl className="divide-y divide-gray-100">
                                    <MetaRow
                                        label="Status"
                                        value={
                                            canEditStatus && onUpdateStatus ? (
                                                <JobStatusDropdown
                                                    status={booking.status}
                                                    updating={updatingStatus}
                                                    onChange={changeJobStatus}
                                                />
                                            ) : (
                                                <JobStatusBadge status={booking.status} />
                                            )
                                        }
                                    />
                                    <MetaRow
                                        label="Booking date"
                                        value={formatBookingDateTime(booking.bookingDate)}
                                    />
                                    <MetaRow label="Created" value={formatBookingDateTime(booking.createdAt)} />
                                    <MetaRow label="Started" value={formatBookingDateTime(booking.startTime)} />
                                    <MetaRow label="Ended" value={formatBookingDateTime(booking.endTime)} />
                                    <MetaRow label="OTP" value={booking.otp || '—'} />
                                    <MetaRow label="Quantity" value={booking.quantity ?? '1'} />
                                </dl>
                            </Section>
                        </div>

                        <Section
                            title="Wallet ledger"
                            action={
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500">
                                    <Wallet className="h-3.5 w-3.5" aria-hidden />
                                    This booking
                                </span>
                            }
                        >
                            {walletLoading ? (
                                <p className="text-[13px] text-gray-500">Loading wallet rows…</p>
                            ) : null}
                            {!walletLoading && walletRows.length === 0 ? (
                                <p className="text-[13px] text-gray-500">
                                    No wallet movements linked to this booking.
                                </p>
                            ) : null}
                            {!walletLoading && walletRows.length > 0 ? (
                                <div className="overflow-x-auto -mx-1">
                                    <table className="w-full min-w-120 text-left text-[13px]">
                                        <thead>
                                            <tr className="border-b border-gray-100 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                                                <th className="pb-2 pr-3 font-semibold">When</th>
                                                <th className="pb-2 pr-3 font-semibold">Dir</th>
                                                <th className="pb-2 pr-3 font-semibold">Amount</th>
                                                <th className="pb-2 pr-3 font-semibold">Type</th>
                                                <th className="pb-2 font-semibold">Note</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-50">
                                            {walletRows.map((row) => (
                                                <tr key={row.id}>
                                                    <td className="whitespace-nowrap py-2.5 pr-3 text-gray-600">
                                                        {formatBookingDateTime(row.createdDate)}
                                                    </td>
                                                    <td className="py-2.5 pr-3">
                                                        <span
                                                            className={cn(
                                                                'inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
                                                                row.isCredit
                                                                    ? 'bg-emerald-50 text-emerald-700'
                                                                    : 'bg-rose-50 text-rose-700'
                                                            )}
                                                        >
                                                            {row.isCredit ? 'Credit' : 'Debit'}
                                                        </span>
                                                    </td>
                                                    <td className="py-2.5 pr-3 font-medium tabular-nums text-gray-900">
                                                        {formatBookingAmount(row.amount)}
                                                    </td>
                                                    <td className="py-2.5 pr-3 text-gray-700">{row.type || '—'}</td>
                                                    <td className="py-2.5 text-gray-600">{row.note || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : null}
                        </Section>

                        <div className="grid gap-4 md:grid-cols-2">
                            <Section
                                title="Location"
                                action={<MapPin className="h-3.5 w-3.5 text-gray-400" aria-hidden />}
                            >
                                <p className="text-[13px] leading-relaxed text-gray-800">
                                    {formatBookingAddress(booking.bookingAddress)}
                                </p>
                            </Section>
                            <Section title="Notes">
                                <dl className="divide-y divide-gray-100">
                                    <MetaRow
                                        label="Customer"
                                        value={booking.description?.trim() || '—'}
                                    />
                                    {booking.reason ? (
                                        <MetaRow label="Rejection" value={booking.reason} />
                                    ) : null}
                                    <MetaRow
                                        label="Follow-up"
                                        value={
                                            onSaveFollowUp ? (
                                                <AdminNoteField
                                                    display="text"
                                                    value={booking.admin_note ?? ''}
                                                    disabled={!canDelete}
                                                    onSave={async (note) => {
                                                        await onSaveFollowUp(booking.id, note);
                                                    }}
                                                />
                                            ) : (
                                                booking.admin_note?.trim() || '—'
                                            )
                                        }
                                    />
                                </dl>
                            </Section>
                        </div>

                        {serviceImage ? (
                            <Section title="Service image">
                                <StorageImage
                                    src={serviceImage}
                                    alt=""
                                    width={800}
                                    height={300}
                                    className="h-44 w-full rounded-lg object-cover ring-1 ring-gray-100"
                                />
                            </Section>
                        ) : null}
                    </>
                ) : null}
            </SheetBody>

            <SheetFooter className="flex-wrap gap-2 border-gray-200 bg-white px-4 py-3 sm:px-6">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    {booking && needsRecollect && onRecollectPayment ? (
                        <>
                            <button
                                type="button"
                                onClick={() => void onRecollectPayment(booking.id, 'wallet')}
                                disabled={recollectingPayment}
                                className={primaryButtonClassName()}
                            >
                                {recollectingPayment ? 'Working…' : 'Re-collect from wallet'}
                            </button>
                            <button
                                type="button"
                                onClick={() => void onRecollectPayment(booking.id, 'mark_paid')}
                                disabled={recollectingPayment}
                                className={secondaryButtonClassName()}
                            >
                                Mark re-collected
                            </button>
                        </>
                    ) : null}
                    {booking && canAdminMarkPaid && onRecollectPayment && !needsRecollect ? (
                        <button
                            type="button"
                            onClick={() => void onRecollectPayment(booking.id, 'mark_paid')}
                            disabled={recollectingPayment}
                            className={primaryButtonClassName()}
                        >
                            {recollectingPayment ? 'Working…' : 'Mark as paid (admin)'}
                        </button>
                    ) : null}
                    {booking && canVerifyChapa && onVerifyPayment ? (
                        <button
                            type="button"
                            onClick={() => void onVerifyPayment(booking.id)}
                            disabled={verifyingPayment}
                            className={primaryButtonClassName()}
                        >
                            {verifyingPayment ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                                    Verifying…
                                </>
                            ) : (
                                'Verify Chapa payment'
                            )}
                        </button>
                    ) : null}
                    {booking && canDelete ? (
                        <button
                            type="button"
                            onClick={() => void onDelete(booking.id)}
                            disabled={deleting}
                            className={cn(
                                secondaryButtonClassName(),
                                'border-rose-200 text-rose-600 hover:bg-rose-50'
                            )}
                        >
                            <Trash2 className="h-4 w-4" aria-hidden />
                            {deleting ? 'Deleting…' : 'Delete'}
                        </button>
                    ) : null}
                </div>
                <button type="button" onClick={onClose} className={secondaryButtonClassName('ml-auto')}>
                    Close
                </button>
            </SheetFooter>
        </Sheet>
    );
}
