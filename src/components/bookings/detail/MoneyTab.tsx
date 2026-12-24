'use client';

import { BookingClearancePanel } from '@/components/bookings/BookingClearancePanel';
import {
    BookingSettlementPanel,
    type BookingSettlementPayload,
} from '@/app/admin/bookings/BookingSettlementPanel';
import type { BookedService } from '@/features/bookedService/bookedServiceSlice';
import {
    formatBookingAmount,
    formatBookingDateTime,
    formatPaymentMethodLabel,
    parseBookingAmount,
    parseBookingCoupon,
} from '@/lib/booking-display';
import type {
    ClearanceMeta,
    RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import { formatBookingPaymentStatusLabel } from '@/lib/booking-status';
import { formatServiceDiscountLabel } from '@/lib/service-discount';
import { cn } from '@/lib/utils';
import { paymentAmountsFromBooking } from './booking-badges';
import { DetailCard, MetaRow } from './primitives';
import type { CompletionFeeState } from './useCompletionFee';

interface MoneyTabProps {
    booking: BookedService;
    canDelete: boolean;
    commissionAmount: number;
    feePercent: number | null;
    fee: CompletionFeeState;
    canSettlePayment: boolean;
    onSettlePayment?: (id: string, payload: BookingSettlementPayload) => Promise<void>;
    settlingPayment: boolean;
    clearanceLoading: boolean;
    clearanceMeta: ClearanceMeta | null;
    clearanceSuggestion: RecurringClearanceSuggestion | null;
    fromEreft: boolean;
    companyName: string | null;
    onClearanceSaved: (meta: ClearanceMeta) => void;
}

export function MoneyTab({
    booking,
    canDelete,
    commissionAmount,
    feePercent,
    fee,
    canSettlePayment,
    onSettlePayment,
    settlingPayment,
    clearanceLoading,
    clearanceMeta,
    clearanceSuggestion,
    fromEreft,
    companyName,
    onClearanceSaved,
}: MoneyTabProps) {
    const coupon = parseBookingCoupon(booking.coupon);
    const extraChargeModel =
        booking.extraChargeModel && typeof booking.extraChargeModel === 'object'
            ? (booking.extraChargeModel as Record<string, unknown>)
            : null;
    const totalAmount = parseBookingAmount(booking.totalAmount ?? booking.price);
    const isArchived = booking.is_archived === true;
    const { bookingIsRecurring, completePayoutPreview } = fee;

    return (
        <div className="grid grid-cols-1 items-start gap-4 @2xl:grid-cols-2">
            <div className="flex flex-col gap-4">
                <DetailCard
                    title="Money & commission breakdown"
                    action={
                        <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                            {bookingIsRecurring ? 'Recurring payment' : 'One-time payment'}
                        </span>
                    }
                >
                    <div className="rounded-lg border border-border bg-muted/50 p-3">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                            Base salary &amp; payment plan
                        </p>
                        {clearanceLoading ? (
                            <p className="text-[13px] text-text-secondary">Loading…</p>
                        ) : (
                            <BookingClearancePanel
                                actorPath={`/api/admin/bookings/${encodeURIComponent(booking.id)}`}
                                bookingId={booking.id}
                                fromEreft={fromEreft}
                                companyName={companyName}
                                clearanceMeta={clearanceMeta}
                                clearanceSuggestion={clearanceSuggestion}
                                readOnly={!canDelete}
                                onSaved={onClearanceSaved}
                            />
                        )}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
                            <span className="text-[11px] font-semibold text-text-secondary">
                                Admin commission
                            </span>
                            <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                                {commissionAmount > 0 ? formatBookingAmount(commissionAmount) : '—'}
                            </span>
                        </div>
                        <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
                            <span className="text-[11px] font-semibold text-text-secondary">Fee rate</span>
                            <span className="text-[13px] font-semibold tabular-nums text-text-primary">
                                {feePercent != null ? `${feePercent}%` : '—'}
                            </span>
                        </div>
                        <div className="flex flex-col gap-1 rounded-lg bg-secondary p-3">
                            <span className="text-[11px] font-semibold text-accent">
                                Provider wallet credit
                            </span>
                            <span className="text-[13px] font-semibold tabular-nums text-accent">
                                {completePayoutPreview
                                    ? formatBookingAmount(completePayoutPreview.payout)
                                    : '—'}
                            </span>
                        </div>
                    </div>
                    <dl className="mt-3 grid gap-x-6 border-t border-border sm:grid-cols-2">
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
                            label="Platform collected"
                            value={
                                <span
                                    className={cn(
                                        'text-sm font-semibold tabular-nums',
                                        totalAmount !== null && totalAmount < 0
                                            ? 'text-rose-600'
                                            : 'text-text-primary'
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
                        <p className="mt-2 border-t border-border pt-3 text-[13px] text-text-secondary">
                            Extra charge note:{' '}
                            {typeof extraChargeModel.chargeDetail === 'string'
                                ? extraChargeModel.chargeDetail
                                : '—'}
                        </p>
                    ) : null}
                </DetailCard>
            </div>

            <div className="flex flex-col gap-4">
                {canSettlePayment && onSettlePayment ? (
                    <BookingSettlementPanel
                        booking={booking}
                        disabled={!canDelete}
                        busy={settlingPayment}
                        onSettle={(payload) => onSettlePayment(booking.id, payload)}
                    />
                ) : null}

                <DetailCard title="Payment">
                    <dl className="divide-y divide-border">
                        <MetaRow label="Method" value={formatPaymentMethodLabel(booking.paymentType)} />
                        <MetaRow
                            label="Status"
                            value={formatBookingPaymentStatusLabel(
                                booking.payment_status,
                                booking.paymentCompleted,
                                paymentAmountsFromBooking(booking)
                            )}
                        />
                        <MetaRow label="Marked paid" value={booking.paymentCompleted ? 'Yes' : 'No'} />
                        <MetaRow label="Pricing" value={bookingIsRecurring ? 'Recurring' : 'One-time'} />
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
                </DetailCard>
            </div>
        </div>
    );
}
