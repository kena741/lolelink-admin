'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
    Archive,
    ArrowLeft,
    Banknote,
    Check,
    Copy,
    CreditCard,
    ExternalLink,
    Info,
    Loader2,
    Receipt,
    Trash2,
    Wallet,
} from 'lucide-react';
import { StorageImage } from '@/components/StorageImage';
import { BookingIssuesPanel } from '@/app/admin/bookings/BookingIssuesPanel';
import type { BookingSettlementPayload } from '@/app/admin/bookings/BookingSettlementPanel';
import { SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { BookedService } from '@/features/bookedService/bookedServiceSlice';
import { fetchAllCustomers } from '@/features/customer/customerSlice';
import { fetchProviders } from '@/features/provider/providerSlice';
import { isAdminBookerBooking } from '@/lib/admin-booker-customer';
import {
    customerBookingFundsHeld,
    formatBookingAmount,
    formatBookingShortId,
    formatPaymentMethodLabel,
    getBookingAnomalies,
    hasBookingCustomerRefund,
    parseBookingAmount,
    resolveBookingServiceImage,
    resolveBookingServiceName,
} from '@/lib/booking-display';
import { resolveBookingAdminCommissionAmount } from '@/lib/booking-admin-commission';
import {
    customerObligationAmount,
    resolveBookingPaymentSettlement,
} from '@/lib/booking-payment-progress';
import type { BookedServiceStatus } from '@/lib/booking-status';
import { isRecurringBooking } from '@/lib/recurring-payments';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { cn } from '@/lib/utils';
import {
    JobStatusBadge,
    PaymentMethodBadge,
    PaymentStatusBadge,
    paymentAmountsFromBooking,
} from './booking-badges';
import { FeeControl } from './FeeControl';
import { TransactionsTab, WalletTab, type BookingTransactionRow } from './LedgerTabs';
import { MoneyTab } from './MoneyTab';
import { OverviewTab } from './OverviewTab';
import {
    JobStatusDropdown,
    KpiCard,
    dangerButtonClassName,
    primaryButtonClassName,
    secondaryButtonClassName,
} from './primitives';
import { useBookingDetailData } from './useBookingDetailData';
import { useCompletionFee } from './useCompletionFee';

type TabId = 'overview' | 'money' | 'transactions' | 'wallet';

export interface BookingDetailViewProps {
    /** `drawer` renders Sheet header/body/footer parts; `page` renders a standalone page layout. */
    variant: 'drawer' | 'page';
    booking: BookedService | null;
    loading: boolean;
    highlightIssues?: boolean;
    onClose?: () => void;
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
    /** Drawer only: link to the full-page detail route. */
    fullPageHref?: string | null;
}

export function BookingDetailView({
    variant,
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
    fullPageHref,
}: BookingDetailViewProps) {
    const dispatch = useAppDispatch();
    const { providers, loading: providersLoading } = useAppSelector((state) => state.provider);
    const { customers, loading: customersLoading } = useAppSelector((state) => state.customer);
    const [tab, setTab] = useState<TabId>('overview');
    const [idCopied, setIdCopied] = useState(false);
    const issuesSectionRef = useRef<HTMLElement>(null);

    const bookingId = booking?.id ?? null;

    const data = useBookingDetailData(
        bookingId,
        `${booking?.paymentType ?? ''}|${booking?.payment_id ?? ''}|${booking?.paymentCompleted ?? ''}`
    );
    const fee = useCompletionFee(booking, data.clearanceMeta?.providerSalary ?? null);

    useEffect(() => {
        setTab('overview');
    }, [bookingId]);

    useEffect(() => {
        if (!canDelete) return;
        if (onChangeProvider) void dispatch(fetchProviders());
        if (onChangeCustomer) void dispatch(fetchAllCustomers());
    }, [canDelete, onChangeProvider, onChangeCustomer, dispatch]);

    const bookingRecord = booking as unknown as Record<string, unknown>;
    const anomalies = booking ? getBookingAnomalies(bookingRecord) : [];

    useEffect(() => {
        if (loading || !highlightIssues || anomalies.length === 0) return;
        const frame = window.requestAnimationFrame(() => {
            issuesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        return () => window.cancelAnimationFrame(frame);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, highlightIssues, anomalies.length, bookingId]);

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
                data.walletRows.filter((row) => row.isCredit === true)
            )) &&
        !customerBookingFundsHeld(booking?.id ?? '', data.walletRows);

    const canAdminMarkPaid = Boolean(onRecollectPayment) && isBookingUnpaid;
    const canSettlePayment = Boolean(onSettlePayment) && Boolean(booking?.id) && canDelete;
    const canEditStatus = Boolean(onUpdateStatus) && Boolean(booking?.id);

    const changeJobStatus = (status: BookedServiceStatus) => {
        if (!booking || !onUpdateStatus) return;
        void onUpdateStatus(
            booking.id,
            status,
            status === 'completed' ? fee.completionOptions : undefined
        );
    };

    const serviceName = booking ? resolveBookingServiceName(bookingRecord) : '—';
    const serviceImage = booking ? resolveBookingServiceImage(bookingRecord) : null;
    const totalAmount = booking ? parseBookingAmount(booking.totalAmount ?? booking.price) : null;
    const commissionAmount =
        booking != null
            ? resolveBookingAdminCommissionAmount(booking, data.commissionConfig)
            : 0;
    const isArchived = booking?.is_archived === true;

    const feeBase = booking
        ? (parseBookingAmount(booking.price) ??
          parseBookingAmount(booking.subTotal) ??
          parseBookingAmount(booking.totalAmount) ??
          0)
        : 0;
    const feePercent =
        commissionAmount > 0 && feeBase > 0
            ? Math.round((commissionAmount / feeBase) * 1000) / 10
            : null;

    const paymentAmounts = booking ? paymentAmountsFromBooking(booking) : null;
    const obligation = paymentAmounts ? customerObligationAmount(paymentAmounts) : 0;
    const settlement = paymentAmounts ? resolveBookingPaymentSettlement(paymentAmounts) : null;
    const showPartial =
        settlement === 'partial' && totalAmount != null && obligation > totalAmount + 0.009;

    const transactions = useMemo<BookingTransactionRow[]>(() => {
        if (!booking) return [];
        const collected = parseBookingAmount(booking.totalAmount ?? booking.price);
        const hasPayment = (collected != null && collected !== 0) || Boolean(booking.payment_id);
        if (!hasPayment) return [];
        return [
            {
                id: booking.payment_id || 'booking-payment',
                date: booking.createdAt,
                reason: 'Incoming · Customer',
                type: isRecurringBooking(booking) ? 'Recurring' : 'One-time',
                receipt: `${formatPaymentMethodLabel(booking.paymentType)}${
                    booking.payment_id ? ` · #${booking.payment_id}` : ''
                }`,
                amount: collected,
            },
        ];
    }, [booking]);

    const copyId = () => {
        if (!booking) return;
        void navigator.clipboard.writeText(booking.id).then(() => {
            setIdCopied(true);
            window.setTimeout(() => setIdCopied(false), 1500);
        });
    };

    /* ---------------------------------------------------------------- header */

    const thumbnail = serviceImage ? (
        <StorageImage
            src={serviceImage}
            alt=""
            width={48}
            height={48}
            className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-border"
        />
    ) : (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted ring-1 ring-border">
            <CreditCard className="h-5 w-5 text-text-hint" aria-hidden />
        </div>
    );

    const titleText = loading && !booking ? 'Loading booking…' : serviceName;

    const idMeta = booking ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span
                className="rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-text-secondary"
                title={booking.id}
            >
                #{formatBookingShortId(booking.id)}
            </span>
            <button
                type="button"
                className="inline-flex h-6 items-center gap-1 rounded-sm border border-border px-1.5 text-[11px] font-semibold text-text-secondary transition-colors hover:bg-muted"
                title={booking.id}
                onClick={copyId}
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
                    className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-text-secondary"
                    title={booking.archive_note ?? 'Archived'}
                >
                    <Archive className="h-3 w-3" aria-hidden />
                    Archived
                </span>
            ) : null}
            <PaymentStatusBadge booking={booking} />
            <JobStatusBadge status={booking.status} hireStage={booking.hire_stage} />
        </div>
    ) : null;

    const verifyButton =
        booking && canVerifyChapa && onVerifyPayment ? (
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
        ) : null;

    const deleteButton =
        booking && canDelete ? (
            <button
                type="button"
                onClick={() => void onDelete(booking.id)}
                disabled={deleting}
                className={dangerButtonClassName()}
            >
                <Trash2 className="h-4 w-4" aria-hidden />
                {deleting ? 'Deleting…' : 'Delete'}
            </button>
        ) : null;

    /* ------------------------------------------------------------------ body */

    const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode; count?: number }> = [
        { id: 'overview', label: 'Overview & Docs', icon: <Info className="h-4 w-4" aria-hidden /> },
        { id: 'money', label: 'Money & Settlement', icon: <Banknote className="h-4 w-4" aria-hidden /> },
        {
            id: 'transactions',
            label: 'Transactions',
            icon: <Receipt className="h-4 w-4" aria-hidden />,
            count: transactions.length,
        },
        {
            id: 'wallet',
            label: 'Wallet',
            icon: <Wallet className="h-4 w-4" aria-hidden />,
            count: data.walletRows.length,
        },
    ];

    const bodyContent = (
        <div className="@container flex flex-col gap-4">
            {loading && !booking ? (
                <div className="space-y-3" aria-busy="true" aria-label="Loading booking details">
                    {Array.from({ length: 4 }).map((_, index) => (
                        <div
                            key={index}
                            className="h-28 animate-pulse rounded-xl bg-card ring-1 ring-border"
                        />
                    ))}
                </div>
            ) : null}

            {!loading && !booking ? (
                <div className="rounded-xl border border-border bg-card px-6 py-12 text-center">
                    <p className="text-base font-medium text-text-primary">Booking not found</p>
                    <p className="mt-1 text-sm text-text-secondary">
                        It may have been deleted, or you may not have access.
                    </p>
                </div>
            ) : null}

            {booking ? (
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
                                    className={primaryButtonClassName('h-9 px-4 text-xs')}
                                >
                                    {recollectingPayment ? 'Working…' : 'Re-collect from wallet'}
                                </button>
                                <button
                                    type="button"
                                    disabled={recollectingPayment}
                                    onClick={() => void onRecollectPayment(booking.id, 'mark_paid')}
                                    className={secondaryButtonClassName('h-9 px-4 text-xs')}
                                >
                                    Mark re-collected
                                </button>
                            </div>
                        </div>
                    ) : null}

                    {canAdminMarkPaid && onRecollectPayment && !needsRecollect ? (
                        <div
                            role="status"
                            className="rounded-xl border border-primary/25 bg-secondary px-4 py-3"
                        >
                            <p className="text-[13px] font-medium text-text-primary">
                                {isAdminBookerBooking(booking)
                                    ? 'Admin booked — record offline payment. Provider is paid when you set status to Completed.'
                                    : 'Mark as paid is for full on-platform settlement only. For 50% down + cash to provider, use Settlement in the Money tab.'}
                            </p>
                            <div className="mt-3 flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    disabled={recollectingPayment}
                                    onClick={() => void onRecollectPayment(booking.id, 'mark_paid')}
                                    className={primaryButtonClassName('h-9 px-4 text-xs')}
                                >
                                    {recollectingPayment ? 'Working…' : 'Mark as paid (admin)'}
                                </button>
                            </div>
                        </div>
                    ) : null}

                    <section
                        aria-label="Booking financial summary"
                        className="grid grid-cols-2 gap-3 @3xl:grid-cols-4"
                    >
                        <KpiCard label="Booking type">
                            <span className="inline-flex w-fit items-center rounded-full bg-secondary px-3 py-1 text-[12px] font-semibold text-accent">
                                {fee.bookingIsRecurring ? 'Recurring' : 'One-time'}
                            </span>
                            {booking.nextCycleDue === true ? (
                                <span className="text-[11px] font-semibold text-amber-800">Cycle due</span>
                            ) : null}
                        </KpiCard>
                        <KpiCard label="Total paid">
                            <span
                                className={cn(
                                    'text-base font-bold tabular-nums',
                                    totalAmount !== null && totalAmount < 0
                                        ? 'text-rose-600'
                                        : 'text-text-primary'
                                )}
                            >
                                {formatBookingAmount(booking.totalAmount ?? booking.price)}
                            </span>
                            {showPartial ? (
                                <span className="text-[11px] font-medium text-amber-800">
                                    of {formatBookingAmount(obligation)}
                                </span>
                            ) : null}
                        </KpiCard>
                        <KpiCard label="Method">
                            <PaymentMethodBadge paymentType={booking.paymentType} />
                        </KpiCard>
                        <KpiCard label="Total fee">
                            <span className="text-base font-bold tabular-nums text-text-primary">
                                {commissionAmount > 0 ? formatBookingAmount(commissionAmount) : '—'}
                            </span>
                            {feePercent != null ? (
                                <span className="text-[11px] font-medium tabular-nums text-text-secondary">
                                    {feePercent}% of job
                                </span>
                            ) : null}
                        </KpiCard>
                    </section>

                    {canEditStatus && onUpdateStatus ? (
                        <section
                            aria-label="Job status"
                            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-4 py-3"
                        >
                            <span className="text-[12px] font-semibold text-text-secondary">Job status</span>
                            <JobStatusDropdown
                                status={booking.status}
                                updating={updatingStatus}
                                onChange={changeJobStatus}
                            />
                            {booking.status !== 'completed' ? <FeeControl fee={fee} /> : null}
                        </section>
                    ) : null}

                    <div
                        role="tablist"
                        aria-label="Booking sections"
                        className="flex items-center gap-1 overflow-x-auto border-b border-border"
                    >
                        {tabs.map((item) => {
                            const selected = tab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="tab"
                                    id={`booking-tab-${item.id}`}
                                    aria-selected={selected}
                                    aria-controls={`booking-panel-${item.id}`}
                                    onClick={() => setTab(item.id)}
                                    className={cn(
                                        '-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-2.5 text-[13px] font-semibold transition-colors',
                                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                                        selected
                                            ? 'border-primary text-primary'
                                            : 'border-transparent text-text-secondary hover:text-text-primary'
                                    )}
                                >
                                    {item.icon}
                                    {item.label}
                                    {item.count != null ? (
                                        <span className="rounded-full border border-border bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                                            {item.count}
                                        </span>
                                    ) : null}
                                </button>
                            );
                        })}
                    </div>

                    <div
                        role="tabpanel"
                        id={`booking-panel-${tab}`}
                        aria-labelledby={`booking-tab-${tab}`}
                    >
                        {tab === 'overview' ? (
                            <OverviewTab
                                booking={booking}
                                canDelete={canDelete}
                                providers={providers}
                                providersLoading={providersLoading}
                                customers={customers}
                                customersLoading={customersLoading}
                                documents={data.documents}
                                onDocumentsChanged={data.setDocuments}
                                canEditStatus={canEditStatus}
                                updatingStatus={updatingStatus}
                                onChangeStatus={changeJobStatus}
                                onSaveFollowUp={onSaveFollowUp}
                                onChangeProvider={onChangeProvider}
                                onChangeCustomer={onChangeCustomer}
                            />
                        ) : null}
                        {tab === 'money' ? (
                            <MoneyTab
                                booking={booking}
                                canDelete={canDelete}
                                commissionAmount={commissionAmount}
                                feePercent={feePercent}
                                fee={fee}
                                canSettlePayment={canSettlePayment}
                                onSettlePayment={onSettlePayment}
                                settlingPayment={settlingPayment}
                                clearanceLoading={data.clearanceLoading}
                                clearanceMeta={data.clearanceMeta}
                                clearanceSuggestion={data.clearanceSuggestion}
                                fromEreft={data.fromEreft}
                                companyName={data.companyName}
                                onClearanceSaved={(meta) => {
                                    data.setClearanceMeta(meta);
                                    data.setFromEreft(meta.fromEreft);
                                }}
                            />
                        ) : null}
                        {tab === 'transactions' ? <TransactionsTab transactions={transactions} /> : null}
                        {tab === 'wallet' ? (
                            <WalletTab rows={data.walletRows} loading={data.walletLoading} />
                        ) : null}
                    </div>
                </>
            ) : null}
        </div>
    );

    /* --------------------------------------------------------------- layouts */

    if (variant === 'drawer') {
        return (
            <>
                <SheetHeader onClose={onClose} className="border-border bg-card px-5 py-4 sm:px-6">
                    <div className="flex min-w-0 items-start gap-3">
                        {thumbnail}
                        <div className="min-w-0 flex-1">
                            <SheetTitle className="text-text-primary">{titleText}</SheetTitle>
                            {idMeta}
                        </div>
                    </div>
                </SheetHeader>

                <SheetBody className="bg-muted/40 px-4 py-4 sm:px-6">{bodyContent}</SheetBody>

                <SheetFooter className="flex-wrap gap-2 border-border bg-card px-4 py-3 sm:px-6">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        {verifyButton}
                        {deleteButton}
                    </div>
                    {fullPageHref && booking ? (
                        <Link href={fullPageHref} className={secondaryButtonClassName()}>
                            <ExternalLink className="h-4 w-4" aria-hidden />
                            Open full page
                        </Link>
                    ) : null}
                    <button type="button" onClick={onClose} className={secondaryButtonClassName()}>
                        Close
                    </button>
                </SheetFooter>
            </>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <header className="sticky top-0 z-30 -mx-4 -mt-8 mb-2 flex flex-wrap items-start justify-between gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
                <div className="flex min-w-0 flex-wrap items-start gap-3">
                    <Link
                        href="/admin/bookings"
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[12px] font-semibold text-text-primary transition-colors hover:bg-muted"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden />
                        Bookings
                    </Link>
                    {thumbnail}
                    <div className="min-w-0">
                        <h1 className="text-xl font-bold tracking-tight text-text-primary text-wrap wrap-anywhere">
                            {titleText}
                        </h1>
                        {idMeta}
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {verifyButton}
                    {deleteButton}
                </div>
            </header>
            {bodyContent}
        </div>
    );
}
