'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { MapPin } from 'lucide-react';
import { StorageImage } from '@/components/StorageImage';
import { AdminNoteField } from '@/components/AdminNoteField';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { BookingHistoryDocsPanel } from '@/components/bookings/BookingHistoryDocsPanel';
import {
    getBookingCustomerDisplayName,
    getBookingProviderDisplayName,
    type BookedService,
} from '@/features/bookedService/bookedServiceSlice';
import type { Customer } from '@/features/customer/customerSlice';
import type { Provider } from '@/features/provider/providerSlice';
import { isAdminBookerBooking } from '@/lib/admin-booker-customer';
import {
    formatBookingAddress,
    formatBookingDateTime,
    resolveBookingServiceImage,
    resolveBookingServiceName,
    sanitizePersonDisplayName,
} from '@/lib/booking-display';
import type { BookedServiceStatus } from '@/lib/booking-status';
import type { BookingDocumentSummary } from '@/lib/booking-document-types';
import { normalizeLocalEthiopianPhone } from '@/lib/customer-phone-login';
import { formatDisplayPhone } from '@/lib/phone-display';
import { JobStatusBadge } from './booking-badges';
import { DetailCard, JobStatusDropdown, MetaRow, PersonBlock } from './primitives';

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

function InfoItem({ label, value }: { label: string; value: ReactNode }) {
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                {label}
            </dt>
            <dd className="min-w-0 text-[13px] font-medium text-text-primary wrap-break-word">
                {value}
            </dd>
        </div>
    );
}

interface OverviewTabProps {
    booking: BookedService;
    canDelete: boolean;
    providers: Provider[];
    providersLoading: boolean;
    customers: Customer[];
    customersLoading: boolean;
    documents: BookingDocumentSummary[];
    onDocumentsChanged: (documents: BookingDocumentSummary[]) => void;
    canEditStatus: boolean;
    updatingStatus: boolean;
    onChangeStatus: (status: BookedServiceStatus) => void;
    onSaveFollowUp?: (id: string, note: string) => Promise<void>;
    onChangeProvider?: (bookingId: string, providerId: string) => Promise<void>;
    onChangeCustomer?: (bookingId: string, customerId: string) => Promise<void>;
}

export function OverviewTab({
    booking,
    canDelete,
    providers,
    providersLoading,
    customers,
    customersLoading,
    documents,
    onDocumentsChanged,
    canEditStatus,
    updatingStatus,
    onChangeStatus,
    onSaveFollowUp,
    onChangeProvider,
    onChangeCustomer,
}: OverviewTabProps) {
    const [peerSaving, setPeerSaving] = useState<'customer' | 'provider' | null>(null);
    const [peerError, setPeerError] = useState<string | null>(null);

    const bookingRecord = booking as unknown as Record<string, unknown>;
    const serviceName = resolveBookingServiceName(bookingRecord);
    const serviceImage = resolveBookingServiceImage(bookingRecord);

    const providerOptions = useMemo<SearchSelectOption[]>(() => {
        return providers
            .filter((p) => Boolean(p.id) && !p.archived_at)
            .map((p) => {
                const name =
                    [p.firstName ?? p.first_name, p.lastName ?? p.last_name]
                        .filter(Boolean)
                        .join(' ')
                        .trim() ||
                    p.name ||
                    'Provider';
                const phone = providerPhone(p);
                const phoneDigits = phone.replace(/\D/g, '');
                const local9 = normalizeLocalEthiopianPhone(phone) ?? '';
                return {
                    value: p.id,
                    label: name,
                    description: [phone, p.email].filter(Boolean).join(' · ') || undefined,
                    searchText: [name, phone, phoneDigits, local9, local9 ? `0${local9}` : '', p.email, p.id]
                        .filter(Boolean)
                        .join(' '),
                };
            });
    }, [providers]);

    const customerOptions = useMemo<SearchSelectOption[]>(() => {
        return customers
            .filter(
                (customer): customer is Customer & { id: string } =>
                    Boolean(customer.id) && !customer.archived_at
            )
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

    return (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
                <DetailCard title="General info">
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                        <InfoItem
                            label="Booking date"
                            value={formatBookingDateTime(booking.bookingDate)}
                        />
                        <InfoItem
                            label="Booking status"
                            value={
                                canEditStatus ? (
                                    <JobStatusDropdown
                                        status={booking.status}
                                        hireStage={booking.hire_stage}
                                        updating={updatingStatus}
                                        onChange={onChangeStatus}
                                    />
                                ) : (
                                    <JobStatusBadge
                                        status={booking.status}
                                        hireStage={booking.hire_stage}
                                    />
                                )
                            }
                        />
                        <InfoItem label="Created" value={formatBookingDateTime(booking.createdAt)} />
                        <InfoItem label="Started" value={formatBookingDateTime(booking.startTime)} />
                        <InfoItem label="Ended" value={formatBookingDateTime(booking.endTime)} />
                        <InfoItem label="OTP" value={booking.otp || '—'} />
                        <InfoItem label="Quantity" value={booking.quantity ?? '1'} />
                        <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                                Services
                            </dt>
                            <dd>
                                <span className="inline-flex rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-text-primary">
                                    {serviceName}
                                </span>
                            </dd>
                        </div>
                    </dl>
                </DetailCard>

                {peerError ? (
                    <div
                        role="alert"
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
                    >
                        {peerError}
                    </div>
                ) : null}

                <PersonBlock
                    title="Customer"
                    name={sanitizePersonDisplayName(getBookingCustomerDisplayName(booking))}
                    email={booking.email}
                    phone={booking.phoneNumber}
                    idLabel="Customer ID"
                    idValue={booking.customer_id || '—'}
                    detailHref={booking.customer_id ? `/admin/customers/${booking.customer_id}` : null}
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
                    detailHref={booking.provider_id ? `/admin/providers/${booking.provider_id}` : null}
                    extra={
                        <MetaRow
                            label="Assignment"
                            value={booking.providerMySelf === false ? 'Other handyman' : 'Myself'}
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

                <DetailCard
                    title="Location"
                    action={<MapPin className="h-4 w-4 text-primary" aria-hidden />}
                >
                    <p className="text-pretty text-[13px] leading-relaxed text-text-primary">
                        {formatBookingAddress(booking.bookingAddress)}
                    </p>
                </DetailCard>

                <DetailCard title="Notes">
                    <dl className="flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                            <dt className="shrink-0 text-[12px] font-medium text-text-secondary">
                                Customer
                            </dt>
                            <dd className="min-w-0 text-right text-[13px] text-text-primary wrap-break-word">
                                {booking.description?.trim() || '—'}
                            </dd>
                        </div>
                        {booking.reason ? (
                            <div className="flex items-start justify-between gap-3">
                                <dt className="shrink-0 text-[12px] font-medium text-text-secondary">
                                    Rejection
                                </dt>
                                <dd className="min-w-0 text-right text-[13px] text-text-primary wrap-break-word">
                                    {booking.reason}
                                </dd>
                            </div>
                        ) : null}
                        <div className="flex items-start justify-between gap-3 border-t border-border pt-3">
                            <dt className="shrink-0 pt-1 text-[12px] font-medium text-text-secondary">
                                Follow-up
                            </dt>
                            <dd className="min-w-0 flex-1 text-right text-[13px] text-text-primary">
                                {onSaveFollowUp ? (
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
                                )}
                            </dd>
                        </div>
                    </dl>
                </DetailCard>
            </div>

            <div className="flex flex-col gap-4">
                <BookingHistoryDocsPanel
                    bookingId={booking.id}
                    documents={documents}
                    readOnly={!canDelete}
                    onChanged={onDocumentsChanged}
                />

                {serviceImage ? (
                    <DetailCard title="Service image">
                        <StorageImage
                            src={serviceImage}
                            alt=""
                            width={800}
                            height={300}
                            className="h-44 w-full rounded-lg object-cover ring-1 ring-border"
                        />
                    </DetailCard>
                ) : null}
            </div>
        </div>
    );
}
