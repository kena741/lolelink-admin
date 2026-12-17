import { NextResponse } from 'next/server';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { requireAdminPermission } from '@/lib/admin-auth';
import {
    clawbackProviderCompletionPayout,
    creditProviderForCompletedBooking,
} from '@/lib/booking-completion-payout';
import { refundCustomerForRejectedBooking } from '@/lib/booking-payment-side-effects';
import { sendBookingStatusUpdatedNotifications } from '@/lib/booking-notifications';
import { formatBookingJobStatusLabel, isBookedServiceStatus } from '@/lib/booking-status';
import {
    hireStageUpdatePatch,
    isHireStage,
    type HireStage,
} from '@/lib/booking-hire-stage';
import { clampCommissionPercent } from '@/lib/booking-admin-commission';
import {
    buildHistoryFinanceFields,
    CLEARANCE_META_MIGRATION_HINT,
    isMissingClearanceMetaColumn,
    loadHistoryTiers,
    loadProviderCompanyByProviderIds,
    normalizeClearanceMetaPatch,
    parseClearanceMeta,
} from '@/lib/booking-history-enrich';
import { ensureRecurringPeriodFields } from '@/lib/recurring-payments';
import {
    createBankToAdminReceipt,
    parsePaymentReceipts,
    type BankAllocation,
    type PaymentReceipt,
} from '@/lib/booking-payment-receipts';
import { BOOKING_PAYMENT_STATUS } from '@/lib/booking-status';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';

function isMissingPaymentReceiptsColumn(message: string | undefined): boolean {
    return Boolean(message?.includes('paymentReceipts'));
}

export const runtime = 'nodejs';

type RouteParams = { id: string };

async function getIdFromParams(params: Promise<RouteParams> | RouteParams): Promise<string | null> {
    const resolved = await Promise.resolve(params);
    const id = resolved?.id?.trim();
    return id && id.length > 0 ? id : null;
}

export async function GET(request: Request, context: { params: Promise<RouteParams> }) {
    const auth = await requireAdminPermission(request, 'bookings:read');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    try {
        const id = await getIdFromParams(context.params);
        if (!id) {
            return NextResponse.json({ error: 'Invalid booking id' }, { status: 400 });
        }

        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        let bookingResult = await supabaseAdmin
            .from('booked_service')
            .select(
                'id, provider_id, customer_id, totalAmount, price, subTotal, adminCommission, clearanceMeta'
            )
            .eq('id', id)
            .maybeSingle();
        if (isMissingClearanceMetaColumn(bookingResult.error?.message)) {
            bookingResult = await supabaseAdmin
                .from('booked_service')
                .select('id, provider_id, customer_id, totalAmount, price, subTotal, adminCommission')
                .eq('id', id)
                .maybeSingle();
        }
        const { data: booking, error } = bookingResult;

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }
        if (!booking) {
            return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
        }

        const providerId =
            typeof booking.provider_id === 'string' ? booking.provider_id.trim() : '';
        const tiers = await loadHistoryTiers(supabaseAdmin);
        const companyByProvider = providerId
            ? await loadProviderCompanyByProviderIds(supabaseAdmin, [providerId], tiers)
            : {};
        const finance = buildHistoryFinanceFields(
            booking as Record<string, unknown>,
            tiers,
            [],
            undefined,
            providerId ? companyByProvider[providerId] : undefined
        );

        return NextResponse.json({
            data: {
                id: booking.id,
                providerId: providerId || null,
                customerId:
                    typeof booking.customer_id === 'string' ? booking.customer_id : null,
                adminCommission: finance.adminCommission,
                suggestedCommission: finance.suggestedCommission,
                fromEreft: finance.fromEreft,
                companyName: finance.companyName,
                clearanceMeta: finance.clearanceMeta,
                clearanceSuggestion: finance.clearanceSuggestion,
            },
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to load booking';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function PATCH(request: Request, context: { params: Promise<RouteParams> }) {
    const auth = await requireAdminPermission(request, 'bookings:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const supabaseAdmin = getSupabaseAdminFromRequest(request);

    try {
        const id = await getIdFromParams(context.params);
        if (!id) {
            return NextResponse.json({ error: 'Invalid booking id' }, { status: 400 });
        }

        const body = (await request.json()) as {
            status?: string;
            admin_note?: string | null;
            hire_stage?: HireStage | string | null;
            testing_started_at?: string | null;
            testing_ends_at?: string | null;
            needs_discussion?: boolean;
            job_request_id?: string | null;
            notifyProvider?: boolean;
            notifyCustomer?: boolean;
            /** When completing: waive platform fee (provider gets full service). */
            apply_commission?: boolean;
            /** When completing: platform fee percent from gross. Default 10 for one-time. */
            commission_percent?: number;
            /** When completing: fixed ETB fee (recurring 1k/2k). */
            commission_amount?: number;
            clearanceMeta?: {
                providerSalary?: number;
                paymentPlan?: 'half' | 'full';
                fromEreft?: boolean;
            } | null;
            booking_id?: string;
            /** First-class job total update (writes price + subTotal). */
            jobTotal?: number;
            price?: number;
            /** Append a bank-to-admin (or other) receipt to paymentReceipts. */
            paymentReceipt?: {
                rail?: 'bank_to_admin' | 'platform' | 'cash_to_provider';
                amount: number;
                receivedAt?: string;
                reference?: string | null;
                note?: string | null;
                allocation?: BankAllocation | null;
            };
            /** Record on-platform downpayment (sets totalAmount + payment completed; may be partial). */
            platformDownpayment?: number;
        };

        const hasJobTotal =
            Object.prototype.hasOwnProperty.call(body, 'jobTotal') ||
            Object.prototype.hasOwnProperty.call(body, 'price');
        const hasPaymentReceipt = Object.prototype.hasOwnProperty.call(body, 'paymentReceipt');
        const hasPlatformDownpayment = Object.prototype.hasOwnProperty.call(
            body,
            'platformDownpayment'
        );
        if (
            (hasJobTotal || hasPaymentReceipt || hasPlatformDownpayment) &&
            !(body.status ?? '').trim() &&
            !Object.prototype.hasOwnProperty.call(body, 'clearanceMeta') &&
            !Object.prototype.hasOwnProperty.call(body, 'hire_stage') &&
            !Object.prototype.hasOwnProperty.call(body, 'admin_note')
        ) {
            const { data: existing, error: existingError } = await supabaseAdmin
                .from('booked_service')
                .select(
                    'id, price, subTotal, paymentReceipts, totalAmount, paymentCompleted, payment_status'
                )
                .eq('id', id)
                .maybeSingle();
            if (existingError) {
                return NextResponse.json(
                    {
                        error: isMissingPaymentReceiptsColumn(existingError.message)
                            ? 'Payment receipts need migration 20261214090000_booking_payment_receipts.sql'
                            : existingError.message,
                    },
                    {
                        status: isMissingPaymentReceiptsColumn(existingError.message)
                            ? 503
                            : 500,
                    }
                );
            }
            if (!existing) {
                return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
            }

            const patch: Record<string, unknown> = {};
            if (hasJobTotal) {
                const raw = body.jobTotal ?? body.price;
                const jobTotal = Number(raw);
                if (!Number.isFinite(jobTotal) || jobTotal < 0) {
                    return NextResponse.json(
                        { error: 'jobTotal must be a non-negative number' },
                        { status: 400 }
                    );
                }
                const rounded = Math.round(jobTotal * 100) / 100;
                patch.price = rounded;
                patch.subTotal = rounded;
            }

            let nextReceipts: PaymentReceipt[] | undefined;
            if (hasPaymentReceipt) {
                const incoming = body.paymentReceipt;
                if (!incoming || typeof incoming !== 'object') {
                    return NextResponse.json(
                        { error: 'paymentReceipt is required' },
                        { status: 400 }
                    );
                }
                const amount = Number(incoming.amount);
                if (!Number.isFinite(amount) || amount <= 0) {
                    return NextResponse.json(
                        { error: 'paymentReceipt.amount must be a positive number' },
                        { status: 400 }
                    );
                }
                const rail = incoming.rail ?? 'bank_to_admin';
                const receipt =
                    rail === 'bank_to_admin'
                        ? createBankToAdminReceipt({
                              amount,
                              receivedAt: incoming.receivedAt,
                              reference: incoming.reference,
                              note: incoming.note,
                              allocation: incoming.allocation ?? null,
                          })
                        : {
                              id: crypto.randomUUID(),
                              rail,
                              amount: Math.round(amount * 100) / 100,
                              receivedAt:
                                  incoming.receivedAt?.trim() || new Date().toISOString(),
                              reference: incoming.reference?.trim() || null,
                              note: incoming.note?.trim() || null,
                              allocation: incoming.allocation ?? null,
                          };
                nextReceipts = [
                    ...parsePaymentReceipts(existing.paymentReceipts),
                    receipt,
                ];
                patch.paymentReceipts = nextReceipts;
            }

            if (hasPlatformDownpayment) {
                const amount = Number(body.platformDownpayment);
                if (!Number.isFinite(amount) || amount <= 0) {
                    return NextResponse.json(
                        { error: 'platformDownpayment must be a positive number' },
                        { status: 400 }
                    );
                }
                const rounded = Math.round(amount * 100) / 100;
                patch.totalAmount = rounded;
                patch.paymentCompleted = true;
                patch.payment_status = BOOKING_PAYMENT_STATUS.COMPLETED;
            }

            const { data: updated, error: updateError } = await supabaseAdmin
                .from('booked_service')
                .update(patch)
                .eq('id', id)
                .select(
                    'id, price, subTotal, paymentReceipts, totalAmount, paymentCompleted, payment_status'
                )
                .single();
            if (updateError) {
                return NextResponse.json(
                    {
                        error: isMissingPaymentReceiptsColumn(updateError.message)
                            ? 'Payment receipts need migration 20261214090000_booking_payment_receipts.sql'
                            : updateError.message,
                    },
                    {
                        status: isMissingPaymentReceiptsColumn(updateError.message)
                            ? 503
                            : 500,
                    }
                );
            }

            await logAdminActivity({
                request,
                action: hasPlatformDownpayment
                    ? 'booking.platform_downpayment.set'
                    : hasPaymentReceipt
                      ? 'booking.payment_receipt.add'
                      : 'booking.job_total.update',
                resource_type: 'booked_service',
                resource_id: id,
                summary: hasPlatformDownpayment
                    ? `Recorded platform downpayment ETB ${patch.totalAmount}`
                    : hasPaymentReceipt
                      ? `Recorded ${body.paymentReceipt?.rail ?? 'bank_to_admin'} receipt`
                      : `Updated job total to ${patch.price}`,
                metadata: patch,
            });

            return NextResponse.json({
                data: {
                    id: updated.id,
                    price: updated.price,
                    subTotal: updated.subTotal,
                    totalAmount: updated.totalAmount,
                    paymentCompleted: updated.paymentCompleted,
                    payment_status: updated.payment_status,
                    paymentReceipts: parsePaymentReceipts(updated.paymentReceipts),
                },
            });
        }

        const hasHireStage = Object.prototype.hasOwnProperty.call(body, 'hire_stage');
        const hasDiscussion = Object.prototype.hasOwnProperty.call(body, 'needs_discussion');
        const hasJobRequestId = Object.prototype.hasOwnProperty.call(body, 'job_request_id');
        const hasAdminNote = Object.prototype.hasOwnProperty.call(body, 'admin_note');
        const hasTestingStarted = Object.prototype.hasOwnProperty.call(body, 'testing_started_at');
        const hasTestingEnds = Object.prototype.hasOwnProperty.call(body, 'testing_ends_at');
        if (
            (hasHireStage || hasDiscussion || hasJobRequestId || hasTestingStarted || hasTestingEnds) &&
            !(body.status ?? '').trim() &&
            !Object.prototype.hasOwnProperty.call(body, 'clearanceMeta')
        ) {
            const { data: existing, error: existingError } = await supabaseAdmin
                .from('booked_service')
                .select(
                    'id, hire_stage, testing_started_at, testing_ends_at, needs_discussion, job_request_id, admin_note'
                )
                .eq('id', id)
                .maybeSingle();
            if (existingError) {
                const missing =
                    existingError.message.includes('hire_stage') ||
                    existingError.message.includes('needs_discussion') ||
                    existingError.message.includes('job_request_id');
                return NextResponse.json(
                    {
                        error: missing
                            ? 'Hire pipeline needs migration 20261210093000_booking_hire_stage.sql'
                            : existingError.message,
                    },
                    { status: missing ? 503 : 500 }
                );
            }
            if (!existing) {
                return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
            }

            const patch: Record<string, unknown> = {};
            if (hasHireStage) {
                const next = body.hire_stage;
                if (next !== null && next !== undefined && !isHireStage(next)) {
                    return NextResponse.json({ error: 'Invalid hire_stage' }, { status: 400 });
                }
                if (isHireStage(next)) {
                    Object.assign(
                        patch,
                        hireStageUpdatePatch(next, {
                            testing_started_at: existing.testing_started_at,
                            testing_ends_at: existing.testing_ends_at,
                        })
                    );
                } else if (next === null) {
                    patch.hire_stage = null;
                }
            }
            // Hire Action may set an explicit trial window (overrides auto 2-day stamp).
            if (hasTestingStarted) {
                const raw = typeof body.testing_started_at === 'string' ? body.testing_started_at.trim() : '';
                patch.testing_started_at = raw || null;
            }
            if (hasTestingEnds) {
                const raw = typeof body.testing_ends_at === 'string' ? body.testing_ends_at.trim() : '';
                patch.testing_ends_at = raw || null;
            }
            if (hasAdminNote) {
                const nextNote = typeof body.admin_note === 'string' ? body.admin_note.trim() : '';
                if (nextNote) {
                    const prev =
                        typeof existing.admin_note === 'string' ? existing.admin_note.trim() : '';
                    patch.admin_note = prev ? `${prev}\n${nextNote}` : nextNote;
                }
            }
            if (hasDiscussion) {
                patch.needs_discussion = body.needs_discussion === true;
            }
            if (hasJobRequestId) {
                const jr =
                    typeof body.job_request_id === 'string' ? body.job_request_id.trim() : '';
                patch.job_request_id = jr || null;
            }

            let updateResult = await supabaseAdmin
                .from('booked_service')
                .update(patch)
                .eq('id', id)
                .select(
                    'id, hire_stage, testing_started_at, testing_ends_at, needs_discussion, job_request_id, admin_note'
                )
                .single();
            // Older DBs without the cancelled-stage migration: retry without the optional column.
            if (
                updateResult.error?.message.includes('hire_cancelled_from') &&
                Object.prototype.hasOwnProperty.call(patch, 'hire_cancelled_from')
            ) {
                const fallbackPatch = { ...patch };
                delete fallbackPatch.hire_cancelled_from;
                updateResult = await supabaseAdmin
                    .from('booked_service')
                    .update(fallbackPatch)
                    .eq('id', id)
                    .select(
                        'id, hire_stage, testing_started_at, testing_ends_at, needs_discussion, job_request_id, admin_note'
                    )
                    .single();
            }
            const { data: updated, error: updateError } = updateResult;
            if (updateError) {
                return NextResponse.json({ error: updateError.message }, { status: 500 });
            }

            await logAdminActivity({
                request,
                action: 'booking.hire_stage.update',
                resource_type: 'booked_service',
                resource_id: id,
                summary: `Updated booking hire pipeline fields`,
                metadata: patch,
            });

            return NextResponse.json({ data: updated });
        }

        const hasClearance = Object.prototype.hasOwnProperty.call(body, 'clearanceMeta');
        if (hasClearance && !(body.status ?? '').trim()) {
            const { data: existing, error: existingError } = await supabaseAdmin
                .from('booked_service')
                .select(
                    'id, provider_id, clearanceMeta, adminCommission, bookingDate, createdAt, currentPeriodStart, currentPeriodEnd, serviceDetails'
                )
                .eq('id', id)
                .maybeSingle();
            if (existingError) {
                return NextResponse.json(
                    {
                        error: isMissingClearanceMetaColumn(existingError.message)
                            ? CLEARANCE_META_MIGRATION_HINT
                            : existingError.message,
                    },
                    { status: isMissingClearanceMetaColumn(existingError.message) ? 503 : 500 }
                );
            }
            if (!existing) {
                return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
            }

            const providerId =
                typeof existing.provider_id === 'string' ? existing.provider_id.trim() : '';
            const tiers = await loadHistoryTiers(supabaseAdmin);
            const companyByProvider = providerId
                ? await loadProviderCompanyByProviderIds(supabaseAdmin, [providerId], tiers)
                : {};
            const fromEreft = providerId
                ? companyByProvider[providerId]?.fromEreft === true
                : false;

            if (body.clearanceMeta === null) {
                const { data: updated, error: updateError } = await supabaseAdmin
                    .from('booked_service')
                    .update({ clearanceMeta: null })
                    .eq('id', id)
                    .select('id, adminCommission, clearanceMeta')
                    .single();
                if (updateError) {
                    return NextResponse.json({ error: updateError.message }, { status: 500 });
                }
                return NextResponse.json({
                    data: {
                        id: updated.id,
                        adminCommission: updated.adminCommission ?? null,
                        clearanceMeta: null,
                    },
                });
            }

            const nextClearance = normalizeClearanceMetaPatch(
                body.clearanceMeta,
                fromEreft,
                tiers,
                parseClearanceMeta(existing.clearanceMeta)
            );
            if (!nextClearance) {
                return NextResponse.json(
                    { error: 'clearanceMeta.providerSalary is required' },
                    { status: 400 }
                );
            }

            const period = ensureRecurringPeriodFields({
                bookingDate:
                    typeof existing.bookingDate === 'string' ? existing.bookingDate : null,
                createdAt: typeof existing.createdAt === 'string' ? existing.createdAt : null,
                currentPeriodStart:
                    typeof existing.currentPeriodStart === 'string'
                        ? existing.currentPeriodStart
                        : null,
                currentPeriodEnd:
                    typeof existing.currentPeriodEnd === 'string'
                        ? existing.currentPeriodEnd
                        : null,
                serviceDetails: existing.serviceDetails,
            });
            const clearancePatch: Record<string, unknown> = {
                clearanceMeta: nextClearance,
                adminCommission: nextClearance.platformFee,
            };
            if (period) {
                clearancePatch.currentPeriodStart = period.currentPeriodStart;
                clearancePatch.currentPeriodEnd = period.currentPeriodEnd;
            }

            const { data: updated, error: updateError } = await supabaseAdmin
                .from('booked_service')
                .update(clearancePatch)
                .eq('id', id)
                .select('id, adminCommission, clearanceMeta, currentPeriodStart, currentPeriodEnd')
                .single();
            if (updateError) {
                return NextResponse.json({ error: updateError.message }, { status: 500 });
            }

            await logAdminActivity({
                request,
                action: 'booking.clearance.update',
                resource_type: 'booked_service',
                resource_id: id,
                summary: `Updated booking clearance`,
                metadata: {
                    paymentPlan: nextClearance.paymentPlan,
                    providerSalary: nextClearance.providerSalary,
                },
            });

            return NextResponse.json({
                data: {
                    id: updated.id,
                    adminCommission: nextClearance.platformFee,
                    clearanceMeta: nextClearance,
                    currentPeriodStart: updated.currentPeriodStart ?? period?.currentPeriodStart ?? null,
                    currentPeriodEnd: updated.currentPeriodEnd ?? period?.currentPeriodEnd ?? null,
                },
            });
        }

        // Follow-up note only (no status change).
        if (
            (typeof body.admin_note === 'string' || body.admin_note === null)
            && !(body.status ?? '').trim()
        ) {
            const nextNote = body.admin_note === null ? null : body.admin_note.trim() || null;
            const { data: existing, error: existingError } = await supabaseAdmin
                .from('booked_service')
                .select('id, admin_note')
                .eq('id', id)
                .maybeSingle();
            if (existingError) {
                const missingColumn = existingError.message.includes('admin_note');
                return NextResponse.json(
                    {
                        error: missingColumn
                            ? 'Follow-up notes need DB migration: run scripts/sql/add-booked-service-admin-note.sql'
                            : existingError.message,
                    },
                    { status: missingColumn ? 503 : 500 }
                );
            }
            if (!existing) {
                return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
            }

            const { data: updated, error: updateError } = await supabaseAdmin
                .from('booked_service')
                .update({ admin_note: nextNote })
                .eq('id', id)
                .select('id, admin_note')
                .single();
            if (updateError) {
                const missingColumn = updateError.message.includes('admin_note');
                return NextResponse.json(
                    {
                        error: missingColumn
                            ? 'Follow-up notes need DB migration: run scripts/sql/add-booked-service-admin-note.sql'
                            : updateError.message,
                    },
                    { status: missingColumn ? 503 : 500 }
                );
            }

            await logAdminActivity({
                request,
                action: 'booking.follow_up',
                resource_type: 'booked_service',
                resource_id: id,
                summary: `Updated booking follow-up note`,
                metadata: { admin_note: nextNote },
            });

            return NextResponse.json({
                data: { id: updated.id, admin_note: updated.admin_note ?? null },
            });
        }

        const nextStatus = (body.status ?? '').trim();
        if (!isBookedServiceStatus(nextStatus)) {
            return NextResponse.json({ error: 'Invalid job status' }, { status: 400 });
        }

        let commissionPercent = 10;
        let commissionAmount: number | undefined;
        if (body.apply_commission === false) {
            commissionPercent = 0;
            commissionAmount = 0;
        } else if (
            typeof body.commission_amount === 'number' &&
            Number.isFinite(body.commission_amount)
        ) {
            commissionAmount = Math.max(0, Math.round(body.commission_amount * 100) / 100);
            commissionPercent = 0;
        } else if (
            typeof body.commission_percent === 'number' &&
            Number.isFinite(body.commission_percent)
        ) {
            commissionPercent = clampCommissionPercent(body.commission_percent);
        }
        const applyCommission =
            (commissionAmount != null && commissionAmount > 0) || commissionPercent > 0;

        const { data: bookingRaw, error: bookingError } = await supabaseAdmin
            .from('booked_service')
            .select('id, status, serviceName, firstName, lastName, provider_id, customer_id')
            .eq('id', id)
            .maybeSingle();

        if (bookingError) {
            return NextResponse.json({ error: bookingError.message }, { status: 500 });
        }
        if (!bookingRaw) {
            return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
        }

        const booking = bookingRaw as {
            id: string;
            status?: string | null;
            serviceName?: string | null;
            firstName?: string | null;
            lastName?: string | null;
            provider_id?: string | null;
            customer_id?: string | null;
        };

        const previousStatus = booking.status ?? '';
        const statusUnchanged = previousStatus === nextStatus;

        let payout:
            | { skipped: true; reason: string }
            | { skipped: false; amount: number; walletAmount: number }
            | null = null;

        let clawback:
            | { skipped: true; reason: string }
            | { skipped: false; amount: number; walletAmount: number }
            | null = null;

        let customerRefund:
            | { skipped: true; reason: string }
            | { skipped: false; amount: number; walletAmount: number }
            | null = null;

        if (previousStatus === 'completed' && nextStatus !== 'completed') {
            const reverse = await clawbackProviderCompletionPayout(supabaseAdmin, id);
            if (!reverse.ok) {
                return NextResponse.json({ error: reverse.error }, { status: reverse.status });
            }
            clawback = reverse.skipped
                ? { skipped: true, reason: reverse.reason }
                : { skipped: false, amount: reverse.amount, walletAmount: reverse.walletAmount };
        }

        if (nextStatus === 'rejected' && !statusUnchanged) {
            const refund = await refundCustomerForRejectedBooking(supabaseAdmin, id);
            if (!refund.ok) {
                return NextResponse.json({ error: refund.error }, { status: refund.status });
            }
            customerRefund = refund.skipped
                ? { skipped: true, reason: refund.reason }
                : { skipped: false, amount: refund.amount, walletAmount: refund.walletAmount };
        }

        if (nextStatus === 'completed') {
            const credit = await creditProviderForCompletedBooking(supabaseAdmin, id, {
                applyCommission,
                commissionAmount:
                    applyCommission && commissionAmount != null ? commissionAmount : undefined,
                commissionPercent:
                    applyCommission && commissionAmount == null ? commissionPercent : undefined,
            });
            if (!credit.ok) {
                return NextResponse.json({ error: credit.error }, { status: credit.status });
            }
            // Unpaid: still allow job status change; wallet credit only when actually paid.
            if (credit.skipped && credit.reason === 'customer_refunded') {
                return NextResponse.json(
                    {
                        error:
                            'Cannot complete: customer was refunded for this booking. Re-collect payment in booking detail first.',
                    },
                    { status: 400 }
                );
            }
            payout = credit.skipped
                ? { skipped: true, reason: credit.reason }
                : { skipped: false, amount: credit.amount, walletAmount: credit.walletAmount };
        }

        if (!statusUnchanged) {
            const { error: updateError } = await supabaseAdmin
                .from('booked_service')
                .update({ status: nextStatus })
                .eq('id', id);

            if (updateError) {
                return NextResponse.json({ error: updateError.message }, { status: 500 });
            }
        }

        const customerName = [booking.firstName, booking.lastName].filter(Boolean).join(' ').trim() || 'Customer';
        const serviceName = (booking.serviceName ?? '').trim() || 'Service';

        if (!statusUnchanged) {
            await sendBookingStatusUpdatedNotifications(supabaseAdmin, {
                bookingId: id,
                providerId: booking.provider_id,
                customerId: booking.customer_id,
                serviceName,
                status: nextStatus,
                payoutAmount: payout && payout.skipped === false ? payout.amount : undefined,
                notifyProvider: body.notifyProvider,
                notifyCustomer: body.notifyCustomer,
            });

            await logAdminActivity({
                request,
                action: 'update',
                resource_type: 'booking',
                resource_id: id,
                summary: `Updated booking status for ${customerName} (${serviceName}) to ${formatBookingJobStatusLabel(nextStatus)}`,
                metadata: {
                    from_status: previousStatus || null,
                    to_status: nextStatus,
                    commission_percent: applyCommission ? commissionPercent : 0,
                    provider_payout: payout,
                    provider_clawback: clawback,
                    customer_refund: customerRefund,
                },
            });
        }

        return NextResponse.json({
            ok: true,
            status: nextStatus,
            unchanged: statusUnchanged,
            provider_payout: payout,
            provider_clawback: clawback,
            customer_refund: customerRefund,
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function DELETE(request: Request, context: { params: Promise<RouteParams> }) {
    const auth = await requireAdminPermission(request, 'bookings:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const supabaseAdmin = getSupabaseAdminFromRequest(request);

    try {
        const id = await getIdFromParams(context.params);
        if (!id) {
            return NextResponse.json({ error: 'Invalid booking id' }, { status: 400 });
        }

        const { data: bookingRaw, error: bookingError } = await supabaseAdmin
            .from('booked_service')
            .select('id, serviceName, firstName, lastName, customer_id, provider_id')
            .eq('id', id)
            .maybeSingle();

        if (bookingError) {
            return NextResponse.json({ error: bookingError.message }, { status: 500 });
        }
        if (!bookingRaw) {
            return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
        }

        const booking = bookingRaw as {
            id: string;
            serviceName?: string | null;
            firstName?: string | null;
            lastName?: string | null;
        };

        const { error: notificationError } = await supabaseAdmin
            .from('notification')
            .delete()
            .eq('booking_id', id);

        if (notificationError) {
            return NextResponse.json({ error: notificationError.message }, { status: 500 });
        }

        const { error: paymentError } = await supabaseAdmin
            .from('payments')
            .delete()
            .eq('booking_id', id);

        if (paymentError) {
            return NextResponse.json({ error: paymentError.message }, { status: 500 });
        }

        const { error: deleteError } = await supabaseAdmin
            .from('booked_service')
            .delete()
            .eq('id', id);

        if (deleteError) {
            return NextResponse.json({ error: deleteError.message }, { status: 500 });
        }

        const customerName = [booking.firstName, booking.lastName].filter(Boolean).join(' ').trim() || 'Customer';
        const serviceName = (booking.serviceName ?? '').trim() || 'Service';

        await logAdminActivity({
            request,
            action: 'delete',
            resource_type: 'booking',
            resource_id: id,
            summary: `Deleted booking for ${customerName} (${serviceName})`,
        });

        return NextResponse.json({ ok: true });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
