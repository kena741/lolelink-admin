import { NextResponse } from 'next/server';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { requireAdminPermission } from '@/lib/admin-auth';
import { parseBookingAmount } from '@/lib/booking-display';
import { buildBookingPartyFields, buildBookingPayload } from '@/lib/booking-payload';
import { upsertBookingPaymentRecord } from '@/lib/booking-payment-side-effects';
import { BOOKING_PAYMENT_STATUS } from '@/lib/booking-status';
import {
    annotateHiredBefore,
    buildPastHireDescription,
    isPastHireDescription,
    summarizeServiceHistory,
} from '@/lib/provider-service-history';
import { applyAdminHistoryBookingFields, ensureRecurringPeriodFields } from '@/lib/recurring-payments';
import {
    buildHistoryFinanceFields,
    CLEARANCE_META_MIGRATION_HINT,
    HISTORY_BOOKING_SELECT,
    HISTORY_BOOKING_SELECT_CORE,
    isMissingClearanceMetaColumn,
    loadBookingDocumentsByBookingIds,
    loadHistoryTiers,
    loadProviderCompanyByProviderIds,
    loadServicePrepayByIds,
    normalizeClearanceMetaPatch,
    parseClearanceMeta,
    resolveCreateClearance,
} from '@/lib/booking-history-enrich';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';

export const runtime = 'nodejs';

interface BookingRow {
    id: string;
    serviceName?: string | null;
    status?: string | null;
    payment_status?: string | null;
    paymentCompleted?: boolean | null;
    totalAmount?: string | number | null;
    subTotal?: string | number | null;
    price?: string | number | null;
    createdAt?: string | null;
    bookingDate?: string | null;
    customer_id?: string | null;
    service_id?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    description?: string | null;
    admin_note?: string | null;
    handyman_id?: string | null;
    providerMySelf?: boolean | null;
    adminCommission?: string | number | null;
    prePaymentExtraChargePayment?: boolean | null;
    currentPeriodStart?: string | null;
    currentPeriodEnd?: string | null;
    nextCycleDue?: boolean | null;
    cycleReminderLog?: Record<string, unknown> | null;
}

interface CreatePastHireBody {
    customer_id?: string;
    service_id?: string;
    bookingDate?: string;
    amount?: number | string;
    providerSalary?: number | string;
    paymentPlan?: 'half' | 'full';
    note?: string;
    admin_note?: string;
    handyman_id?: string | null;
    completed?: boolean;
    paid?: boolean;
}

interface UpdateBookingBody {
    booking_id?: string;
    customer_id?: string;
    admin_note?: string | null;
    handyman_id?: string | null;
    adminCommission?: number | string | null;
    clearanceMeta?: {
        providerSalary?: number;
        paymentPlan?: 'half' | 'full';
        fromEreft?: boolean;
    } | null;
}

const HANDYMAN_NAME_SELECT = 'id, provider_id, firstName, lastName, phoneNumber';

function readHandymanDisplayName(row: Record<string, unknown>): string {
    const first = typeof row.firstName === 'string' ? row.firstName.trim() : '';
    const last = typeof row.lastName === 'string' ? row.lastName.trim() : '';
    const full = [first, last].filter(Boolean).join(' ').trim();
    if (full) return full;
    if (typeof row.phoneNumber === 'string' && row.phoneNumber.trim()) return row.phoneNumber.trim();
    return '';
}

async function loadHandymanNames(
    supabaseAdmin: ReturnType<typeof getSupabaseAdminFromRequest>,
    handymanIds: string[]
): Promise<Record<string, string>> {
    const byId: Record<string, string> = {};
    if (handymanIds.length === 0) return byId;
    const { data } = await supabaseAdmin
        .from('handyman')
        .select(HANDYMAN_NAME_SELECT)
        .in('id', handymanIds);
    for (const row of (data ?? []) as Record<string, unknown>[]) {
        const id = typeof row.id === 'string' ? row.id : '';
        if (!id) continue;
        const label = readHandymanDisplayName(row);
        if (label) byId[id] = label;
    }
    return byId;
}

/** Any worker can be assigned; link them onto this provider's handyman list if needed. */
async function ensureHandymanLinkedToProvider(
    supabaseAdmin: ReturnType<typeof getSupabaseAdminFromRequest>,
    handymanId: string,
    providerId: string
): Promise<string | null> {
    const { data, error } = await supabaseAdmin
        .from('handyman')
        .select('id, provider_id')
        .eq('id', handymanId)
        .maybeSingle();
    if (error) return error.message;
    if (!data) return 'Handyman not found';
    const owner = typeof data.provider_id === 'string' ? data.provider_id.trim() : '';
    if (owner === providerId) return null;
    const { error: updateError } = await supabaseAdmin
        .from('handyman')
        .update({ provider_id: providerId })
        .eq('id', handymanId);
    return updateError?.message ?? null;
}

function customerDisplayName(
    row: BookingRow,
    customerNameById: Record<string, string>
): string {
    const fromBooking = [row.firstName, row.lastName].filter(Boolean).join(' ').trim();
    if (fromBooking) return fromBooking;
    const customerId = (row.customer_id ?? '').trim();
    if (customerId && customerNameById[customerId]) return customerNameById[customerId];
    return customerId || 'Customer';
}

/** Accept YYYY-MM-DD or ISO; store noon UTC for date-only so chronology is stable. */
function resolveHistoryTimestamp(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const iso = `${trimmed}T12:00:00.000Z`;
        return Number.isFinite(Date.parse(iso)) ? iso : null;
    }
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'providers:read');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const providerId = id.trim();
    if (!providerId) {
        return NextResponse.json({ error: 'Provider id is required' }, { status: 400 });
    }

    try {
        const supabaseAdmin = getSupabaseAdminFromRequest(request);

        let bookingsQuery: { data: unknown; error: { message?: string } | null } = await supabaseAdmin
            .from('booked_service')
            .select(HISTORY_BOOKING_SELECT)
            .eq('provider_id', providerId)
            .order('createdAt', { ascending: false });

        // ponytail: tolerate DBs missing newer columns
        if (isMissingClearanceMetaColumn(bookingsQuery.error?.message)) {
            bookingsQuery = await supabaseAdmin
                .from('booked_service')
                .select(HISTORY_BOOKING_SELECT_CORE)
                .eq('provider_id', providerId)
                .order('createdAt', { ascending: false });
        } else if (bookingsQuery.error?.message) {
            bookingsQuery = await supabaseAdmin
                .from('booked_service')
                .select(
                    'id, serviceName, status, payment_status, paymentCompleted, totalAmount, subTotal, price, createdAt, bookingDate, customer_id, service_id, firstName, lastName, description, admin_note, handyman_id, providerMySelf, adminCommission'
                )
                .eq('provider_id', providerId)
                .order('createdAt', { ascending: false });
        }

        const { data: bookings, error } = bookingsQuery;
        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        const rows = (bookings ?? []) as BookingRow[];
        const tiers = await loadHistoryTiers(supabaseAdmin);
        const docsByBooking = await loadBookingDocumentsByBookingIds(
            supabaseAdmin,
            rows.map((row) => row.id)
        );
        const serviceIds = [
            ...new Set(rows.map((row) => (row.service_id ?? '').trim()).filter(Boolean)),
        ];
        const servicePrepay = await loadServicePrepayByIds(supabaseAdmin, serviceIds);
        const companyByProvider = await loadProviderCompanyByProviderIds(
            supabaseAdmin,
            [providerId],
            tiers
        );
        const customerIds = [
            ...new Set(
                rows
                    .map((row) => (row.customer_id ?? '').trim())
                    .filter(Boolean)
            ),
        ];
        const handymanIds = [
            ...new Set(
                rows.map((row) => (row.handyman_id ?? '').trim()).filter(Boolean)
            ),
        ];

        const customerNameById: Record<string, string> = {};
        if (customerIds.length > 0) {
            const { data: customers } = await supabaseAdmin
                .from('customer')
                .select('id, firstName, lastName, first_name, last_name, name, userName')
                .in('id', customerIds);

            for (const customer of (customers ?? []) as Record<string, unknown>[]) {
                const customerId = typeof customer.id === 'string' ? customer.id : '';
                if (!customerId) continue;
                const first =
                    (typeof customer.firstName === 'string' ? customer.firstName : null)
                    ?? (typeof customer.first_name === 'string' ? customer.first_name : null)
                    ?? '';
                const last =
                    (typeof customer.lastName === 'string' ? customer.lastName : null)
                    ?? (typeof customer.last_name === 'string' ? customer.last_name : null)
                    ?? '';
                const full = [first, last].filter(Boolean).join(' ').trim();
                customerNameById[customerId] =
                    full
                    || (typeof customer.name === 'string' ? customer.name : '')
                    || (typeof customer.userName === 'string' ? customer.userName : '')
                    || customerId;
            }
        }
        const handymanNameById = await loadHandymanNames(supabaseAdmin, handymanIds);

        const annotated = annotateHiredBefore(
            rows.map((row) => ({
                id: row.id,
                customerId: (row.customer_id ?? '').trim(),
                status: (row.status ?? '').trim(),
                createdAt: row.createdAt ?? row.bookingDate ?? '',
                amount: parseBookingAmount(row.totalAmount ?? row.price) ?? 0,
            }))
        );

        const annotatedById = new Map(annotated.map((item) => [item.id, item]));
        const { stats, repeatCustomers } = summarizeServiceHistory(annotated);

        const data = rows.map((row) => {
            const meta = annotatedById.get(row.id);
            const customerId = (row.customer_id ?? '').trim();
            const handymanId = (row.handyman_id ?? '').trim();
            const serviceId = (row.service_id ?? '').trim();
            const description = row.description ?? '';
            const finance = buildHistoryFinanceFields(
                row as unknown as Record<string, unknown>,
                tiers,
                docsByBooking[row.id] ?? [],
                servicePrepay[serviceId],
                companyByProvider[providerId]
            );
            return {
                id: row.id,
                serviceName: row.serviceName ?? '',
                status: row.status ?? '',
                paymentStatus: row.payment_status ?? '',
                paymentCompleted: row.paymentCompleted === true,
                totalAmount: row.totalAmount ?? null,
                subTotal: row.subTotal ?? null,
                price: row.price ?? null,
                amount: (meta?.amount ?? 0).toFixed(2),
                createdAt: row.createdAt ?? row.bookingDate ?? '',
                bookingDate: row.bookingDate ?? '',
                customerId,
                customerName: customerDisplayName(row, customerNameById),
                handymanId: handymanId || null,
                handymanName: handymanId ? handymanNameById[handymanId] ?? null : null,
                providerMySelf: !handymanId,
                hiredBefore: meta?.hiredBefore === true,
                priorCompletedCount: meta?.priorCompletedCount ?? 0,
                isPastHire: isPastHireDescription(description),
                note: description,
                followUp: row.admin_note ?? '',
                ...finance,
            };
        });

        return NextResponse.json({
            data,
            stats,
            repeatCustomers: repeatCustomers.map((customer) => ({
                ...customer,
                customerName: customerNameById[customer.customerId] ?? customer.customerId,
            })),
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to fetch provider bookings';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

/** Admin history log from provider detail — upcoming or past, no wallet/SMS/push. */
export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'bookings:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const providerId = id.trim();
    if (!providerId) {
        return NextResponse.json({ error: 'Provider id is required' }, { status: 400 });
    }

    try {
        const body = (await request.json()) as CreatePastHireBody;
        const customerId = (body.customer_id ?? '').trim();
        const serviceId = (body.service_id ?? '').trim();
        const handymanId =
            typeof body.handyman_id === 'string' ? body.handyman_id.trim() : '';
        const note = typeof body.note === 'string' ? body.note : '';
        const followUp =
            typeof body.admin_note === 'string' ? body.admin_note.trim() : note.trim();
        const at = resolveHistoryTimestamp(body.bookingDate ?? '');
        const completed = body.completed === true;
        const paid = body.paid === true;

        if (!customerId) return NextResponse.json({ error: 'customer_id is required' }, { status: 400 });
        if (!serviceId) return NextResponse.json({ error: 'service_id is required' }, { status: 400 });
        if (!at) return NextResponse.json({ error: 'bookingDate is required' }, { status: 400 });

        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        const tiers = await loadHistoryTiers(supabaseAdmin);
        const companyByProvider = await loadProviderCompanyByProviderIds(
            supabaseAdmin,
            [providerId],
            tiers
        );
        const fromEreft = companyByProvider[providerId]?.fromEreft === true;
        const createdClearance = resolveCreateClearance(
            {
                providerSalary: body.providerSalary ?? body.amount,
                paymentPlan: body.paymentPlan,
            },
            fromEreft,
            tiers
        );
        if (!createdClearance) {
            return NextResponse.json(
                { error: 'providerSalary is required (non-negative number)' },
                { status: 400 }
            );
        }

        if (handymanId) {
            const handymanError = await ensureHandymanLinkedToProvider(
                supabaseAdmin,
                handymanId,
                providerId
            );
            if (handymanError) {
                return NextResponse.json({ error: handymanError }, { status: 400 });
            }
        }

        const { row, totalAmountNumber } = await buildBookingPayload(supabaseAdmin, {
            customerId,
            serviceId,
            providerId,
            bookingDate: at,
            description: buildPastHireDescription(note, completed),
            paymentMode: paid ? 'mark_paid' : 'pay_later',
            unitPrice: createdClearance.customerMonthly,
        });

        const { recurring } = applyAdminHistoryBookingFields(row, at, { completed, paid });
        if (paid) row.payment_status = BOOKING_PAYMENT_STATUS.COMPLETED;
        if (followUp) row.admin_note = followUp;
        row.handyman_id = handymanId || null;
        row.providerMySelf = !handymanId;
        row.clearanceMeta = createdClearance.clearance;
        row.adminCommission = createdClearance.adminCommission;
        delete row.payment_id;

        let { data: created, error: insertError } = await supabaseAdmin
            .from('booked_service')
            .upsert(row, { onConflict: 'id' })
            .select('id, serviceName, customer_id, totalAmount, price, clearanceMeta, adminCommission')
            .single();

        if (isMissingClearanceMetaColumn(insertError?.message)) {
            delete row.clearanceMeta;
            ({ data: created, error: insertError } = await supabaseAdmin
                .from('booked_service')
                .upsert(row, { onConflict: 'id' })
                .select('id, serviceName, customer_id, totalAmount, price, adminCommission')
                .single());
        }

        if (insertError) {
            return NextResponse.json({ error: insertError.message }, { status: 500 });
        }

        const bookingId = String((created as { id: string }).id);
        if (paid) {
            try {
                const paymentId = await upsertBookingPaymentRecord(
                    supabaseAdmin,
                    {
                        id: bookingId,
                        customer_id: customerId,
                        totalAmount: (created as { totalAmount?: string | number }).totalAmount,
                        price: (created as { price?: string | number }).price,
                    },
                    {
                        providerRef: `past-hire-${bookingId}`,
                        paymentMethod: 'admin',
                        provider: 'admin',
                        status: BOOKING_PAYMENT_STATUS.COMPLETED,
                    }
                );
                await supabaseAdmin
                    .from('booked_service')
                    .update({ payment_id: paymentId })
                    .eq('id', bookingId);
            } catch (paymentError: unknown) {
                await supabaseAdmin.from('booked_service').delete().eq('id', bookingId);
                const message =
                    paymentError instanceof Error
                        ? paymentError.message
                        : 'Failed to attach payment record';
                return NextResponse.json({ error: message }, { status: 500 });
            }
        }

        await logAdminActivity({
            request,
            action: 'provider.history.create',
            resource_type: 'booked_service',
            resource_id: bookingId,
            summary: `Logged booking history for provider ${providerId}`,
            metadata: {
                providerId,
                customerId,
                serviceId,
                handymanId: handymanId || null,
                amount: totalAmountNumber,
                providerSalary: createdClearance.clearance.providerSalary,
                paymentPlan: createdClearance.clearance.paymentPlan,
                bookingDate: at,
                recurring,
                completed,
                paid,
            },
        });

        return NextResponse.json({
            data: {
                id: bookingId,
                amount: totalAmountNumber,
                clearanceMeta: createdClearance.clearance,
                adminCommission: createdClearance.adminCommission,
                recurring,
                completed,
                paid,
            },
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to log booking history';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

/** Update follow-up note and/or handyman on a booking in this provider's history. */
export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'bookings:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const providerId = id.trim();
    if (!providerId) {
        return NextResponse.json({ error: 'Provider id is required' }, { status: 400 });
    }

    try {
        const body = (await request.json()) as UpdateBookingBody;
        const bookingId = (body.booking_id ?? '').trim();
        if (!bookingId) {
            return NextResponse.json({ error: 'booking_id is required' }, { status: 400 });
        }

        const hasNote = typeof body.admin_note === 'string' || body.admin_note === null;
        const hasHandyman = Object.prototype.hasOwnProperty.call(body, 'handyman_id');
        const hasCommission = Object.prototype.hasOwnProperty.call(body, 'adminCommission');
        const hasClearance = Object.prototype.hasOwnProperty.call(body, 'clearanceMeta');
        const hasCustomer = Object.prototype.hasOwnProperty.call(body, 'customer_id');
        if (!hasNote && !hasHandyman && !hasCommission && !hasClearance && !hasCustomer) {
            return NextResponse.json(
                {
                    error:
                        'admin_note, handyman_id, adminCommission, clearanceMeta, or customer_id is required',
                },
                { status: 400 }
            );
        }

        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        const patchSelect = hasClearance
            ? 'id, customer_id, provider_id, admin_note, handyman_id, providerMySelf, adminCommission, clearanceMeta, bookingDate, createdAt, currentPeriodStart, currentPeriodEnd, serviceDetails'
            : 'id, customer_id, provider_id, admin_note, handyman_id, providerMySelf, adminCommission';

        const existingResult = await supabaseAdmin
            .from('booked_service')
            .select(patchSelect)
            .eq('id', bookingId)
            .eq('provider_id', providerId)
            .maybeSingle();
        const existingError = existingResult.error;
        const existing = existingResult.data as Record<string, unknown> | null;

        if (hasClearance && isMissingClearanceMetaColumn(existingError?.message)) {
            return NextResponse.json({ error: CLEARANCE_META_MIGRATION_HINT }, { status: 503 });
        }

        if (existingError) {
            const missingColumn =
                existingError.message.includes('admin_note') ||
                existingError.message.includes('handyman_id') ||
                existingError.message.includes('providerMySelf');
            return NextResponse.json(
                {
                    error: missingColumn
                        ? 'Booking update needs DB columns admin_note / handyman_id / providerMySelf'
                        : existingError.message,
                },
                { status: missingColumn ? 503 : 500 }
            );
        }
        if (!existing) {
            return NextResponse.json({ error: 'Booking not found for this provider' }, { status: 404 });
        }

        const patch: Record<string, unknown> = {};
        let nextNote: string | null | undefined;
        let nextCustomerId =
            typeof existing.customer_id === 'string' ? existing.customer_id.trim() : '';
        let nextCustomerName: string | undefined;
        if (hasCustomer) {
            const requestedCustomerId =
                typeof body.customer_id === 'string' ? body.customer_id.trim() : '';
            if (!requestedCustomerId) {
                return NextResponse.json({ error: 'customer_id is required' }, { status: 400 });
            }
            try {
                const party = await buildBookingPartyFields(supabaseAdmin, {
                    customerId: requestedCustomerId,
                    providerId,
                });
                Object.assign(patch, party.fields);
                nextCustomerId = requestedCustomerId;
                nextCustomerName = party.customerName;
            } catch (partyError: unknown) {
                const message =
                    partyError instanceof Error ? partyError.message : 'Failed to update customer';
                return NextResponse.json({ error: message }, { status: 400 });
            }
        }

        if (hasNote) {
            nextNote =
                typeof body.admin_note === 'string' ? body.admin_note.trim() || null : null;
            patch.admin_note = nextNote;
        }

        let nextHandymanId: string | null | undefined;
        if (hasHandyman) {
            nextHandymanId =
                body.handyman_id === null || body.handyman_id === undefined
                    ? null
                    : String(body.handyman_id).trim() || null;
            if (nextHandymanId) {
                const handymanError = await ensureHandymanLinkedToProvider(
                    supabaseAdmin,
                    nextHandymanId,
                    providerId
                );
                if (handymanError) {
                    return NextResponse.json({ error: handymanError }, { status: 400 });
                }
            }
            patch.handyman_id = nextHandymanId;
            patch.providerMySelf = !nextHandymanId;
        }

        let nextCommission: number | null | undefined;
        if (hasCommission) {
            if (body.adminCommission === null || body.adminCommission === '') {
                nextCommission = null;
            } else {
                const parsed = Number(body.adminCommission);
                if (!Number.isFinite(parsed) || parsed < 0) {
                    return NextResponse.json(
                        { error: 'adminCommission must be a non-negative number' },
                        { status: 400 }
                    );
                }
                nextCommission = Math.round(parsed * 100) / 100;
            }
            patch.adminCommission = nextCommission;
        }

        let nextClearance = null as ReturnType<typeof normalizeClearanceMetaPatch>;
        if (hasClearance) {
            if (body.clearanceMeta === null) {
                patch.clearanceMeta = null;
            } else {
                const tiers = await loadHistoryTiers(supabaseAdmin);
                const companyByProvider = await loadProviderCompanyByProviderIds(
                    supabaseAdmin,
                    [providerId],
                    tiers
                );
                nextClearance = normalizeClearanceMetaPatch(
                    body.clearanceMeta,
                    companyByProvider[providerId]?.fromEreft === true,
                    tiers,
                    parseClearanceMeta(existing.clearanceMeta ?? null)
                );
                if (!nextClearance) {
                    return NextResponse.json(
                        { error: 'clearanceMeta.providerSalary is required' },
                        { status: 400 }
                    );
                }
                patch.clearanceMeta = nextClearance;
                if (!hasCommission) patch.adminCommission = nextClearance.platformFee;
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
                if (period) {
                    patch.currentPeriodStart = period.currentPeriodStart;
                    patch.currentPeriodEnd = period.currentPeriodEnd;
                }
            }
        }

        const updateSelect = hasClearance
            ? 'id, customer_id, admin_note, handyman_id, providerMySelf, adminCommission, clearanceMeta, firstName, lastName, currentPeriodStart, currentPeriodEnd'
            : 'id, customer_id, admin_note, handyman_id, providerMySelf, adminCommission, firstName, lastName';

        const updateResult = await supabaseAdmin
            .from('booked_service')
            .update(patch)
            .eq('id', bookingId)
            .eq('provider_id', providerId)
            .select(updateSelect)
            .single();
        const updateError = updateResult.error;
        const updated = updateResult.data as Record<string, unknown> | null;

        if (updateError) {
            if (isMissingClearanceMetaColumn(updateError.message)) {
                return NextResponse.json({ error: CLEARANCE_META_MIGRATION_HINT }, { status: 503 });
            }
            const missingColumn =
                updateError.message.includes('admin_note') ||
                updateError.message.includes('handyman_id') ||
                updateError.message.includes('providerMySelf');
            return NextResponse.json(
                {
                    error: missingColumn
                        ? 'Booking update needs DB columns admin_note / handyman_id / providerMySelf'
                        : updateError.message,
                },
                { status: missingColumn ? 503 : 500 }
            );
        }
        if (!updated) {
            return NextResponse.json({ error: 'Booking not found for this provider' }, { status: 404 });
        }

        const handymanNameById = await loadHandymanNames(
            supabaseAdmin,
            updated.handyman_id ? [String(updated.handyman_id)] : []
        );

        await logAdminActivity({
            request,
            action: 'provider.hire_history.update',
            resource_type: 'booked_service',
            resource_id: bookingId,
            summary: `Updated hire history for provider ${providerId}`,
            metadata: {
                providerId,
                bookingId,
                customerId: nextCustomerId || null,
                admin_note: nextNote,
                handyman_id: nextHandymanId,
                adminCommission: nextCommission,
                clearanceMeta: nextClearance,
            },
        });

        const handymanId =
            typeof updated.handyman_id === 'string' ? updated.handyman_id.trim() : '';
        const storedCommission =
            updated.adminCommission === null || updated.adminCommission === undefined
                ? null
                : Number(updated.adminCommission);
        const customerIdOut =
            typeof updated.customer_id === 'string' ? updated.customer_id.trim() : nextCustomerId;
        if (!nextCustomerName) {
            const first = typeof updated.firstName === 'string' ? updated.firstName.trim() : '';
            const last = typeof updated.lastName === 'string' ? updated.lastName.trim() : '';
            nextCustomerName = [first, last].filter(Boolean).join(' ').trim() || undefined;
        }
        return NextResponse.json({
            data: {
                id: updated.id,
                customerId: customerIdOut || null,
                customerName: nextCustomerName || customerIdOut || null,
                followUp: updated.admin_note ?? '',
                handymanId: handymanId || null,
                handymanName: handymanId ? handymanNameById[handymanId] ?? null : null,
                providerMySelf: !handymanId,
                adminCommission: Number.isFinite(storedCommission as number)
                    ? storedCommission
                    : null,
                clearanceMeta: parseClearanceMeta(updated.clearanceMeta),
            },
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to update booking';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
