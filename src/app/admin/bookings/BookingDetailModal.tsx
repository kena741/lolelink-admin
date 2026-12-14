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
    platformFeeFromSalary,
    resolveBookingAdminCommissionAmount,
    suggestBookingCommission,
    type AdminCommissionConfig,
} from '@/lib/booking-admin-commission';
import {
    allocationTotal,
    parsePaymentReceipts,
    recurringStillOwed,
    suggestBankToAdminAllocation,
    sumReceiptsByRail,
} from '@/lib/booking-payment-receipts';
import { computeProviderPayoutWithPercent } from '@/lib/booking-completion-payout';

import { formatDisplayPhone } from '@/lib/phone-display';
import { adminFetch } from '@/lib/admin-api';
import { getSupabase } from '@/lib/supabaseClient';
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
import {
    Dialog,
    DialogBody,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { BookingIssuesPanel } from './BookingIssuesPanel';
import {
    BookingSettlementPanel,
    type BookingSettlementPayload,
} from './BookingSettlementPanel';
import { AdminNoteField } from '@/components/AdminNoteField';
import { BookingClearancePanel } from '@/components/bookings/BookingClearancePanel';
import { BookingPaymentOpsPanel } from '@/components/bookings/BookingPaymentOpsPanel';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { normalizeLocalEthiopianPhone } from '@/lib/customer-phone-login';
import { cn } from '@/lib/utils';
import { isRecurringBooking } from '@/lib/recurring-payments';
import type {
    ClearanceMeta,
    RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import { HIRE_STAGE_LABELS, resolveHireStage } from '@/lib/booking-hire-stage';
import { platformCollectedAmount } from '@/lib/booking-payment-progress';

type UnpaidPath = 'full' | 'hybrid';
/** Platform fee input: fixed ETB (1k/2k) or percent — both allowed on any booking. */
type FeeMode = 'fixed' | 'percent';
type CompletionCommissionPreset = '10' | '7' | 'custom';
type FixedFeePreset = '1000' | '2000' | 'custom';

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
    onRefresh,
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
    onRefresh?: () => Promise<void>;
}) {
    const dispatch = useAppDispatch();
    const { providers, loading: providersLoading } = useAppSelector((state) => state.provider);
    const { customers, loading: customersLoading } = useAppSelector((state) => state.customer);
    const [walletRows, setWalletRows] = useState<WalletLedgerRow[]>([]);
    const [walletLoading, setWalletLoading] = useState(false);
    const [commissionConfig, setCommissionConfig] = useState<AdminCommissionConfig | null>(null);
    const [feeMode, setFeeMode] = useState<FeeMode>('percent');
    const [completionCommissionPreset, setCompletionCommissionPreset] =
        useState<CompletionCommissionPreset>('10');
    const [customCompletionCommissionPercent, setCustomCompletionCommissionPercent] = useState('10');
    const [fixedFeePreset, setFixedFeePreset] = useState<FixedFeePreset>('1000');
    const [customFixedFee, setCustomFixedFee] = useState('1000');
    const [clearanceMeta, setClearanceMeta] = useState<ClearanceMeta | null>(null);
    const [clearanceSuggestion, setClearanceSuggestion] =
        useState<RecurringClearanceSuggestion | null>(null);
    const [fromEreft, setFromEreft] = useState(false);
    const [companyName, setCompanyName] = useState<string | null>(null);
    const [clearanceLoading, setClearanceLoading] = useState(false);
    const [idCopied, setIdCopied] = useState(false);
    const [peerSaving, setPeerSaving] = useState<'customer' | 'provider' | null>(null);
    const [peerError, setPeerError] = useState<string | null>(null);
    const [unpaidPath, setUnpaidPath] = useState<UnpaidPath | null>(null);
    const [completeConfirmOpen, setCompleteConfirmOpen] = useState(false);
    const issuesSectionRef = useRef<HTMLElement>(null);

    useEffect(() => {
        setUnpaidPath(null);
        setCompleteConfirmOpen(false);
        setPeerError(null);
    }, [booking?.id]);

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
    // Hybrid settlement only after an explicit unpaid fork choice.
    const showSettlePlaybook =
        canSettlePayment && !needsRecollect && unpaidPath === 'hybrid';
    const showMarkPaidPlaybook =
        canAdminMarkPaid && !needsRecollect && unpaidPath === 'full';
    const showUnpaidFork =
        !needsRecollect &&
        isBookingUnpaid &&
        unpaidPath == null &&
        (canAdminMarkPaid || canSettlePayment);
    const showPaidSettleAdjust =
        canSettlePayment && !needsRecollect && !isBookingUnpaid;

    const canEditStatus = Boolean(onUpdateStatus) && Boolean(booking?.id);
    // Hire-pipeline bookings are recurring engagement even before period fields exist.
    const bookingIsRecurring = booking
        ? isRecurringBooking(booking) || Boolean(booking.hire_stage)
        : false;
    const jobIsCompleted = String(booking?.status ?? '')
        .trim()
        .toLowerCase() === 'completed';

    const resolvedCompletionCommissionPercent = (() => {
        if (completionCommissionPreset === '10') return 10;
        if (completionCommissionPreset === '7') return 7;
        return clampCommissionPercent(parseFloat(customCompletionCommissionPercent));
    })();

    const resolvedFixedCommissionAmount = (() => {
        if (fixedFeePreset === '1000') return 1000;
        if (fixedFeePreset === '2000') return 2000;
        const custom = Number(customFixedFee);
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
        if (feeMode === 'fixed') {
            const fee = resolvedFixedCommissionAmount;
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

    const applyJobStatus = (status: BookedServiceStatus) => {
        if (!booking || !onUpdateStatus) return;
        void onUpdateStatus(
            booking.id,
            status,
            status === 'completed'
                ? feeMode === 'fixed'
                    ? {
                          applyCommission: resolvedFixedCommissionAmount > 0,
                          commissionAmount: resolvedFixedCommissionAmount,
                      }
                    : {
                          applyCommission: resolvedCompletionCommissionPercent > 0,
                          commissionPercent: resolvedCompletionCommissionPercent,
                      }
                : undefined
        );
    };

    const changeJobStatus = (status: BookedServiceStatus) => {
        if (!booking || !onUpdateStatus) return;
        if (status === 'completed' && booking.status !== 'completed') {
            setCompleteConfirmOpen(true);
            return;
        }
        applyJobStatus(status);
    };

    const confirmCompleteJob = () => {
        setCompleteConfirmOpen(false);
        applyJobStatus('completed');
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
        if (suggested.mode === 'fixed') {
            setFeeMode('fixed');
            if (suggested.fee === 1000) setFixedFeePreset('1000');
            else if (suggested.fee === 2000) setFixedFeePreset('2000');
            else {
                setFixedFeePreset('custom');
                setCustomFixedFee(String(suggested.fee));
            }
            return;
        }
        setFeeMode('percent');
        setCompletionCommissionPreset('10');
        setCustomCompletionCommissionPercent('10');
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
                const { data } = await getSupabase()
                    .from('app_settings')
                    .select('data')
                    .eq('id', 'admin_commission')
                    .maybeSingle();
                if (cancelled) return;
                setCommissionConfig(parseAdminCommissionConfig((data as { data?: unknown } | null)?.data));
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
                const { data, error } = await getSupabase()
                    .from('wallet_transaction')
                    .select('id, amount, isCredit, note, type, paymentType, createdDate')
                    .eq('transactionId', bookingId)
                    .order('createdDate', { ascending: true });
                if (cancelled) return;
                if (error) throw error;
                setWalletRows((data ?? []) as WalletLedgerRow[]);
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
    const isArchived = booking?.is_archived === true;

    const paymentStatusArgs = booking
        ? {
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
        : null;

    const jobTotalAmount = booking
        ? parseBookingAmount(booking.price ?? booking.subTotal ?? booking.totalAmount)
        : null;
    const platformCollected = booking
        ? platformCollectedAmount({
              paymentCompleted: booking.paymentCompleted,
              payment_status: booking.payment_status,
              totalAmount: booking.totalAmount,
              subTotal: booking.subTotal,
              price: booking.price,
          })
        : 0;
    const bankCollected = booking
        ? sumReceiptsByRail(parsePaymentReceipts(booking.paymentReceipts), 'bank_to_admin')
        : 0;
    // Recurring: job total = provider salary + constant platform fee (usually 1k/2k).
    const recurringPlatformFee = (() => {
        if (!booking || !bookingIsRecurring || jobTotalAmount == null) return null;
        const fromClearance = clearanceMeta?.platformFee;
        if (fromClearance != null && fromClearance > 0) return fromClearance;
        const stored = parseBookingAmount(booking.adminCommission);
        if (stored != null && stored > 0) return stored;
        return platformFeeFromSalary(jobTotalAmount);
    })();
    const providerSalaryAmount = (() => {
        if (!bookingIsRecurring || jobTotalAmount == null) return null;
        const fromClearance = clearanceMeta?.providerSalary;
        if (fromClearance != null && fromClearance > 0) return fromClearance;
        if (recurringPlatformFee != null) {
            return Math.max(0, Math.round((jobTotalAmount - recurringPlatformFee) * 100) / 100);
        }
        return null;
    })();
    const commissionAmount = bookingIsRecurring
        ? recurringPlatformFee ?? 0
        : booking != null
          ? resolveBookingAdminCommissionAmount(booking, commissionConfig)
          : 0;
    const bankPaymentPlan = clearanceMeta?.paymentPlan === 'full' ? 'full' : 'half';
    // First bank bundle: salary/fee share (50% or 100%) + 15%/30% of job total (initial).
    const firstInstallment =
        bookingIsRecurring && jobTotalAmount != null && jobTotalAmount > 0
            ? suggestBankToAdminAllocation({
                  jobTotal: jobTotalAmount,
                  providerSalary: providerSalaryAmount,
                  platformFee: recurringPlatformFee ?? commissionAmount,
                  agreementPercent: clearanceMeta?.fromEreft === true ? 30 : 15,
                  isFirstMonth: true,
                  paymentPlan: bankPaymentPlan,
              })
            : null;
    const firstInstallmentTotal = firstInstallment
        ? allocationTotal(firstInstallment)
        : null;
    const agreementPercentLabel = clearanceMeta?.fromEreft === true ? 30 : 15;
    const collectedTowardJob =
        Math.round((platformCollected + bankCollected) * 100) / 100;
    // Recurring: still owed = remaining salary + fee (initial % does not shrink that).
    const stillOwedAmount =
        jobTotalAmount == null
            ? null
            : firstInstallment
              ? recurringStillOwed({
                    jobTotal: jobTotalAmount,
                    collected: collectedTowardJob,
                    allocation: firstInstallment,
                })
              : Math.max(0, Math.round((jobTotalAmount - collectedTowardJob) * 100) / 100);
    // Hybrid leftover only — not "everything not on platform" for recurring bank collections.
    const cashToProviderAmount =
        !bookingIsRecurring &&
        booking &&
        !isBookingUnpaid &&
        unpaidPath === 'hybrid' &&
        jobTotalAmount != null &&
        platformCollected > 0 &&
        jobTotalAmount > platformCollected + 0.009
            ? jobTotalAmount - platformCollected
            : null;

    const nextAction = (() => {
        if (!booking) return null;
        if (needsRecollect) {
            return {
                title: 'Re-collect payment before completing',
                detail: 'Customer was refunded. Take payment again, then finish the job.',
                tone: 'amber' as const,
            };
        }
        if (isBookingUnpaid) {
            return {
                title: 'Nothing collected yet',
                detail:
                    'Job total is only the agreed price. Record an on-platform downpayment (e.g. 1,200) or bank-to-Admas below — or mark full platform / hybrid if that is what happened.',
                tone: 'indigo' as const,
            };
        }
        if (bookingIsRecurring) {
            return {
                title: jobIsCompleted ? 'Recurring booking' : 'Recurring engagement',
                detail: jobIsCompleted
                    ? 'Hire stage is the ops lifecycle. Completed already credited the provider wallet once — it does not advance the billing period.'
                    : 'Use hire stage (Upcoming / Testing / Hired) for ops. Job status is visit state; Completing only credits the wallet once and does not roll the cycle.',
                tone: jobIsCompleted ? ('emerald' as const) : ('slate' as const),
            };
        }
        if (!jobIsCompleted) {
            return {
                title: 'Update job status when work is done',
                detail:
                    'Completing credits the provider wallet after the platform fee (ETB 1k/2k or %). Confirm fee before you finish.',
                tone: 'slate' as const,
            };
        }
        return {
            title: 'Job completed',
            detail: isArchived
                ? 'This booking is archived.'
                : 'Review money and ledger below if you need to adjust.',
            tone: 'emerald' as const,
        };
    })();

    const hireStage = booking ? resolveHireStage(booking) : null;

    const nextActionToneClass =
        nextAction?.tone === 'amber'
            ? 'border-amber-200 bg-amber-50'
            : nextAction?.tone === 'indigo'
              ? 'border-indigo-200 bg-indigo-50/80'
              : nextAction?.tone === 'emerald'
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-gray-200 bg-white';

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

                        {nextAction ? (
                            <section
                                aria-labelledby="booking-next-action-title"
                                className={cn('rounded-xl border px-4 py-4', nextActionToneClass)}
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        <h3
                                            id="booking-next-action-title"
                                            className="text-[14px] font-semibold text-gray-950"
                                        >
                                            {nextAction.title}
                                        </h3>
                                        <p className="mt-1 text-[13px] leading-snug text-gray-700">
                                            {nextAction.detail}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <AdminStatusBadge
                                            tone={getBookingPaymentStatusTone(
                                                booking.payment_status,
                                                booking.paymentCompleted,
                                                paymentStatusArgs!
                                            )}
                                        >
                                            {formatBookingPaymentStatusLabel(
                                                booking.payment_status,
                                                booking.paymentCompleted,
                                                paymentStatusArgs!
                                            )}
                                        </AdminStatusBadge>
                                        {hireStage ? (
                                            <span className="inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                                Hire · {HIRE_STAGE_LABELS[hireStage]}
                                            </span>
                                        ) : null}
                                        <JobStatusBadge status={booking.status} />
                                    </div>
                                </div>

                                <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px]">
                                    {jobTotalAmount != null ? (
                                        <p>
                                            <span className="text-gray-500">Job total </span>
                                            <span className="font-semibold tabular-nums text-gray-900">
                                                {formatBookingAmount(jobTotalAmount)}
                                            </span>
                                        </p>
                                    ) : null}
                                    <p>
                                        <span className="text-gray-500">Collected on platform </span>
                                        <span className="font-semibold tabular-nums text-gray-900">
                                            {formatBookingAmount(platformCollected)}
                                        </span>
                                        {isBookingUnpaid ? (
                                            <span className="ml-1 text-[12px] font-normal text-gray-500">
                                                (unpaid — quote is not a collection)
                                            </span>
                                        ) : null}
                                    </p>
                                    {cashToProviderAmount != null ? (
                                        <p>
                                            <span className="text-gray-500">Cash to provider </span>
                                            <span className="font-semibold tabular-nums text-gray-900">
                                                {formatBookingAmount(cashToProviderAmount)}
                                            </span>
                                        </p>
                                    ) : null}
                                </div>

                                {needsRecollect && onRecollectPayment ? (
                                    <div className="mt-4 flex flex-wrap gap-2">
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
                                            onClick={() =>
                                                void onRecollectPayment(booking.id, 'mark_paid')
                                            }
                                            className={secondaryButtonClassName('h-9 px-3 text-xs')}
                                        >
                                            Mark re-collected
                                        </button>
                                    </div>
                                ) : null}

                                {showUnpaidFork ? (
                                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                                        {canAdminMarkPaid ? (
                                            <button
                                                type="button"
                                                onClick={() => setUnpaidPath('full')}
                                                className={cn(
                                                    secondaryButtonClassName('h-auto min-h-10 px-3 py-2 text-left'),
                                                    'items-start'
                                                )}
                                            >
                                                <span className="block text-[13px] font-semibold text-gray-900">
                                                    Full payment on platform
                                                </span>
                                                <span className="mt-0.5 block text-[12px] font-normal text-gray-600">
                                                    {isAdminBookerBooking(booking)
                                                        ? 'Record offline/admin payment, then complete the job.'
                                                        : 'Customer paid the full amount through Zemen.'}
                                                </span>
                                            </button>
                                        ) : null}
                                        {canSettlePayment ? (
                                            <button
                                                type="button"
                                                onClick={() => setUnpaidPath('hybrid')}
                                                className={cn(
                                                    secondaryButtonClassName('h-auto min-h-10 px-3 py-2 text-left'),
                                                    'items-start'
                                                )}
                                            >
                                                <span className="block text-[13px] font-semibold text-gray-900">
                                                    Downpayment + cash to provider
                                                </span>
                                                <span className="mt-0.5 block text-[12px] font-normal text-gray-600">
                                                    Set/update job total and downpayment; rest is cash off-platform.
                                                </span>
                                            </button>
                                        ) : null}
                                    </div>
                                ) : null}

                                {showMarkPaidPlaybook && onRecollectPayment ? (
                                    <div className="mt-4 space-y-2">
                                        <button
                                            type="button"
                                            className="text-[12px] font-medium text-gray-600 underline-offset-2 hover:underline"
                                            onClick={() => setUnpaidPath(null)}
                                        >
                                            ← Choose a different payment path
                                        </button>
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                type="button"
                                                disabled={recollectingPayment}
                                                onClick={() =>
                                                    void onRecollectPayment(booking.id, 'mark_paid')
                                                }
                                                className={primaryButtonClassName('h-9 px-3 text-xs')}
                                            >
                                                {recollectingPayment
                                                    ? 'Working…'
                                                    : 'Mark as paid (full on-platform)'}
                                            </button>
                                        </div>
                                    </div>
                                ) : null}

                                {canVerifyChapa && onVerifyPayment ? (
                                    <div className="mt-4">
                                        <button
                                            type="button"
                                            onClick={() => void onVerifyPayment(booking.id)}
                                            disabled={verifyingPayment}
                                            className={secondaryButtonClassName('h-9 px-3 text-xs')}
                                        >
                                            {verifyingPayment ? (
                                                <>
                                                    <Loader2
                                                        className="h-4 w-4 animate-spin"
                                                        aria-hidden
                                                    />
                                                    Verifying…
                                                </>
                                            ) : (
                                                'Verify Chapa payment'
                                            )}
                                        </button>
                                    </div>
                                ) : null}

                                {!needsRecollect &&
                                !isBookingUnpaid &&
                                !jobIsCompleted &&
                                canEditStatus &&
                                !bookingIsRecurring ? (
                                    <div className="mt-4">
                                        <button
                                            type="button"
                                            disabled={updatingStatus}
                                            onClick={() => changeJobStatus('completed')}
                                            className={primaryButtonClassName('h-9 px-3 text-xs')}
                                        >
                                            {updatingStatus ? 'Working…' : 'Complete job…'}
                                        </button>
                                    </div>
                                ) : null}

                                {!needsRecollect &&
                                !isBookingUnpaid &&
                                !jobIsCompleted &&
                                canEditStatus &&
                                bookingIsRecurring ? (
                                    <div className="mt-4">
                                        <button
                                            type="button"
                                            disabled={updatingStatus}
                                            onClick={() => changeJobStatus('completed')}
                                            className={secondaryButtonClassName('h-9 px-3 text-xs')}
                                        >
                                            {updatingStatus
                                                ? 'Working…'
                                                : 'Credit provider wallet (complete)…'}
                                        </button>
                                        <p className="mt-1.5 text-[11px] text-gray-600">
                                            Does not advance clearance period. Prefer hire stage on
                                            the Kanban for engagement.
                                        </p>
                                    </div>
                                ) : null}
                            </section>
                        ) : null}

                        {showSettlePlaybook && onSettlePayment ? (
                            <div className="space-y-2">
                                <button
                                    type="button"
                                    className="text-[12px] font-medium text-gray-600 underline-offset-2 hover:underline"
                                    onClick={() => setUnpaidPath(null)}
                                >
                                    ← Choose a different payment path
                                </button>
                                <BookingSettlementPanel
                                    booking={booking}
                                    disabled={!canDelete}
                                    busy={settlingPayment}
                                    onSettle={(payload) => onSettlePayment(booking.id, payload)}
                                />
                            </div>
                        ) : null}

                        {showPaidSettleAdjust && onSettlePayment ? (
                            <details className="rounded-xl border border-gray-200 bg-white px-4 py-3">
                                <summary className="cursor-pointer text-[13px] font-semibold text-gray-900">
                                    Adjust hybrid settlement
                                </summary>
                                <p className="mt-1 text-[12px] text-gray-600">
                                    Use only to correct a split payment already on the books
                                    (platform vs cash to provider). Not for bank-to-admin.
                                </p>
                                <div className="mt-3">
                                    <BookingSettlementPanel
                                        booking={booking}
                                        disabled={!canDelete}
                                        busy={settlingPayment}
                                        onSettle={(payload) => onSettlePayment(booking.id, payload)}
                                    />
                                </div>
                            </details>
                        ) : null}

                        <BookingPaymentOpsPanel
                            booking={booking}
                            clearanceMeta={clearanceMeta}
                            readOnly={!canDelete}
                            onSaved={onRefresh}
                        />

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

                        <Section title="Money">
                            <p className="mb-3 text-[12px] leading-snug text-gray-600">
                                {bookingIsRecurring
                                    ? bankPaymentPlan === 'full'
                                        ? 'Job total = salary + recurring fee. Full-plan first collection = 100% monthly + 15% (30% Ereft) of job total. Still owed = remaining salary + fee after that (usually 0).'
                                        : 'Job total = salary + recurring fee. Half-plan first installment = 50% salary + 50% fee + 15% (30% Ereft) of job total. Still owed = remaining salary + fee (initial does not reduce it).'
                                    : 'Job total = agreed price. Collected on platform = money actually taken after payment is marked. Platform fee is commission, not the downpayment.'}
                            </p>
                            <dl className="grid gap-x-6 sm:grid-cols-2">
                                <MetaRow
                                    label="Job total"
                                    value={formatBookingAmount(
                                        booking.price ?? booking.subTotal ?? booking.totalAmount
                                    )}
                                />
                                {bookingIsRecurring && providerSalaryAmount != null ? (
                                    <MetaRow
                                        label="Provider salary"
                                        value={formatBookingAmount(providerSalaryAmount)}
                                    />
                                ) : null}
                                <MetaRow
                                    label={
                                        bookingIsRecurring
                                            ? 'Recurring commission'
                                            : 'Platform fee (commission)'
                                    }
                                    value={
                                        commissionAmount > 0
                                            ? formatBookingAmount(commissionAmount)
                                            : '—'
                                    }
                                />
                                <MetaRow
                                    label="Collected on platform"
                                    value={
                                        <span className="text-sm font-semibold tabular-nums text-gray-900">
                                            {isBookingUnpaid
                                                ? `${formatBookingAmount(0)} · not collected yet`
                                                : formatBookingAmount(platformCollected)}
                                        </span>
                                    }
                                />
                                {bookingIsRecurring ? (
                                    <MetaRow
                                        label="Collected bank to admin"
                                        value={formatBookingAmount(bankCollected)}
                                    />
                                ) : null}
                                {stillOwedAmount != null ? (
                                    <MetaRow
                                        label="Still owed"
                                        value={formatBookingAmount(stillOwedAmount)}
                                    />
                                ) : null}
                                {cashToProviderAmount != null ? (
                                    <MetaRow
                                        label="Cash to provider (hybrid)"
                                        value={formatBookingAmount(cashToProviderAmount)}
                                    />
                                ) : null}
                                <MetaRow
                                    label="Method"
                                    value={
                                        <AdminStatusBadge
                                            tone={getBookingPaymentMethodTone(booking.paymentType)}
                                        >
                                            {formatPaymentMethodLabel(booking.paymentType)}
                                        </AdminStatusBadge>
                                    }
                                />
                                <MetaRow
                                    label="Pricing"
                                    value={bookingIsRecurring ? 'Recurring' : 'One-time'}
                                />
                            </dl>
                            {firstInstallment && firstInstallmentTotal != null ? (
                                <div className="mt-3 rounded-md border border-gray-100 bg-gray-50/80 px-3 py-2 text-[12px] leading-snug text-gray-700">
                                    <p className="font-medium text-gray-800">
                                        First collection target{' '}
                                        {formatBookingAmount(firstInstallmentTotal)}
                                        <span className="ml-1 font-normal text-gray-500">
                                            · clearance{' '}
                                            {bankPaymentPlan === 'full' ? 'full' : 'half'} plan
                                        </span>
                                    </p>
                                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                        <li>
                                            {bankPaymentPlan === 'full' ? '100%' : '50%'} salary{' '}
                                            {formatBookingAmount(firstInstallment.halfSalary)}
                                        </li>
                                        <li>
                                            {bankPaymentPlan === 'full' ? '100%' : '50%'} recurring
                                            commission{' '}
                                            {formatBookingAmount(firstInstallment.halfCommission)}
                                        </li>
                                        <li>
                                            {agreementPercentLabel}% of job total (initial){' '}
                                            {formatBookingAmount(firstInstallment.agreementFee)}
                                        </li>
                                    </ul>
                                    <p className="mt-1.5 text-gray-600">
                                        Toward it now: platform{' '}
                                        {formatBookingAmount(platformCollected)} + bank{' '}
                                        {formatBookingAmount(bankCollected)} ={' '}
                                        {formatBookingAmount(
                                            Math.round(
                                                (platformCollected + bankCollected) * 100
                                            ) / 100
                                        )}
                                        .
                                    </p>
                                </div>
                            ) : null}
                            <details className="mt-3 border-t border-gray-100 pt-3">
                                <summary className="cursor-pointer text-[12px] font-medium text-gray-600">
                                    Discounts, periods, payment IDs
                                </summary>
                                <dl className="mt-2 grid gap-x-6 sm:grid-cols-2">
                                    <MetaRow
                                        label="Discount"
                                        value={formatServiceDiscountLabel(booking.discount)}
                                    />
                                    <MetaRow
                                        label="Subtotal"
                                        value={formatBookingAmount(booking.subTotal)}
                                    />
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
                                                <span className="font-mono text-[12px]">
                                                    {booking.payment_id}
                                                </span>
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
                                {extraChargeModel ? (
                                    <p className="mt-2 text-[13px] text-gray-600">
                                        Extra charge note:{' '}
                                        {typeof extraChargeModel.chargeDetail === 'string'
                                            ? extraChargeModel.chargeDetail
                                            : '—'}
                                    </p>
                                ) : null}
                            </details>
                        </Section>

                        {booking.id && bookingIsRecurring ? (
                            <Section
                                title="Clearance"
                                action={
                                    <span className="text-[11px] font-medium text-gray-500">
                                        Recurring salary plan
                                    </span>
                                }
                            >
                                <p className="mb-3 text-[12px] leading-snug text-gray-600">
                                    Provider salary + fee = customer monthly. 50% or 100% each
                                    cycle. Not the same as bank/Chapa collection.
                                </p>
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
                            </Section>
                        ) : null}

                        <Section title="Job">
                            {bookingIsRecurring ? (
                                <p className="mb-3 text-[12px] leading-snug text-gray-600">
                                    Hire stage tracks ops engagement. Job status is the mobile visit
                                    lifecycle — Completing credits wallet once and does not roll
                                    clearance periods.
                                </p>
                            ) : null}
                            <dl className="divide-y divide-gray-100">
                                {hireStage ? (
                                    <MetaRow
                                        label="Hire stage"
                                        value={HIRE_STAGE_LABELS[hireStage]}
                                    />
                                ) : null}
                                <MetaRow
                                    label="Job status"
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
                                <MetaRow
                                    label="Created"
                                    value={formatBookingDateTime(booking.createdAt)}
                                />
                                <MetaRow
                                    label="Started"
                                    value={formatBookingDateTime(booking.startTime)}
                                />
                                <MetaRow
                                    label="Ended"
                                    value={formatBookingDateTime(booking.endTime)}
                                />
                                <MetaRow label="OTP" value={booking.otp || '—'} />
                                <MetaRow label="Quantity" value={booking.quantity ?? '1'} />
                            </dl>
                        </Section>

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
                                                <th className="pb-2 pr-3 font-semibold">Direction</th>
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

                    </>
                ) : null}
            </SheetBody>

            <SheetFooter className="flex-wrap gap-2 border-gray-200 bg-white px-4 py-3 sm:px-6">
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
                <button type="button" onClick={onClose} className={secondaryButtonClassName('ml-auto')}>
                    Close
                </button>
            </SheetFooter>

            <Dialog open={completeConfirmOpen} onClose={() => setCompleteConfirmOpen(false)}>
                <DialogHeader className="mb-3">
                    <DialogTitle>
                        {bookingIsRecurring ? 'Credit provider wallet?' : 'Complete this job?'}
                    </DialogTitle>
                </DialogHeader>
                <DialogDescription className="mb-4">
                    {bookingIsRecurring
                        ? 'Credits the provider after the platform fee. Does not advance the billing period or hire stage.'
                        : 'Completing credits the provider wallet after the platform fee. Fee can be ETB 1,000 / 2,000 or a percent.'}
                </DialogDescription>
                <DialogBody className="space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                        <button
                            type="button"
                            onClick={() => setFeeMode('fixed')}
                            className={cn(
                                'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300',
                                feeMode === 'fixed'
                                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                            )}
                        >
                            Fixed ETB
                        </button>
                        <button
                            type="button"
                            onClick={() => setFeeMode('percent')}
                            className={cn(
                                'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300',
                                feeMode === 'percent'
                                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                            )}
                        >
                            Percent
                        </button>
                    </div>
                    {feeMode === 'fixed' ? (
                        <div className="space-y-2">
                            <p className="text-[12px] font-medium text-gray-700">Platform fee (ETB)</p>
                            <div className="flex flex-wrap gap-1.5">
                                {(['1000', '2000', 'custom'] as const).map((preset) => (
                                    <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setFixedFeePreset(preset)}
                                        className={cn(
                                            'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300',
                                            fixedFeePreset === preset
                                                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                        )}
                                    >
                                        {preset === 'custom'
                                            ? 'Custom'
                                            : `ETB ${Number(preset).toLocaleString('en-US')}`}
                                    </button>
                                ))}
                            </div>
                            {fixedFeePreset === 'custom' ? (
                                <label className="flex items-center gap-2 text-[12px] text-gray-700">
                                    <span>ETB</span>
                                    <input
                                        type="number"
                                        min={0}
                                        step={0.01}
                                        value={customFixedFee}
                                        onChange={(event) => setCustomFixedFee(event.target.value)}
                                        className="h-8 w-24 rounded-md border border-gray-200 px-2 text-xs text-gray-900"
                                    />
                                </label>
                            ) : null}
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <p className="text-[12px] font-medium text-gray-700">Platform fee %</p>
                            <div className="flex flex-wrap gap-1.5">
                                {(['10', '7', 'custom'] as const).map((preset) => (
                                    <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setCompletionCommissionPreset(preset)}
                                        className={cn(
                                            'h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300',
                                            completionCommissionPreset === preset
                                                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                        )}
                                    >
                                        {preset === 'custom' ? 'Custom' : `${preset}%`}
                                    </button>
                                ))}
                            </div>
                            {completionCommissionPreset === 'custom' ? (
                                <label className="flex items-center gap-2 text-[12px] text-gray-700">
                                    <span>Percent</span>
                                    <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        step={0.01}
                                        value={customCompletionCommissionPercent}
                                        onChange={(event) =>
                                            setCustomCompletionCommissionPercent(event.target.value)
                                        }
                                        className="h-8 w-20 rounded-md border border-gray-200 px-2 text-xs text-gray-900"
                                    />
                                </label>
                            ) : null}
                        </div>
                    )}
                    {completePayoutPreview ? (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-[13px] text-emerald-950">
                            <p>
                                Provider wallet{' '}
                                <span className="font-semibold tabular-nums">
                                    +{formatBookingAmount(completePayoutPreview.payout)}
                                </span>
                            </p>
                            <p className="mt-1 text-emerald-900">
                                Fee {formatBookingAmount(completePayoutPreview.fee)}
                                {completePayoutPreview.mode === 'percent'
                                    ? ` · ${completePayoutPreview.percent}%`
                                    : ' fixed'}
                                {completePayoutPreview.hybrid
                                    ? ' · hybrid: fee from job total, credit from downpayment / on platform'
                                    : ''}
                            </p>
                        </div>
                    ) : (
                        <p className="text-[13px] text-amber-800">
                            No platform amount to pay out from. Completing will not credit the wallet.
                        </p>
                    )}
                </DialogBody>
                <DialogFooter className="mt-4 flex flex-wrap justify-end gap-2">
                    <button
                        type="button"
                        onClick={() => setCompleteConfirmOpen(false)}
                        className={secondaryButtonClassName()}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={updatingStatus}
                        onClick={confirmCompleteJob}
                        className={primaryButtonClassName()}
                    >
                        {updatingStatus ? 'Completing…' : 'Confirm complete'}
                    </button>
                </DialogFooter>
            </Dialog>
        </Sheet>
    );
}
