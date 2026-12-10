import type { SupabaseClient } from '@supabase/supabase-js';
import {
    computeAdminCommissionFee,
    loadAdminCommissionConfig,
} from '@/lib/booking-admin-commission';
import { BOOKING_FIELD_LIMITS, assertBookingSecureTextFields, bookingSecureQuantityError } from '@/lib/booking-field-limits';
import {
    computeBookingAmounts,
    resolveServiceImage,
    resolveServiceName,
    resolveServiceUnitPrice,
} from '@/lib/booking-pricing';
import { bookingAutoArchiveFields } from '@/lib/booking-auto-archive';
import { resolveInitialBookingStatus, BOOKING_PAYMENT_STATUS, type BookingPaymentMode } from '@/lib/booking-status';
import { readAuthUserId } from '@/lib/wallet-transaction-user';

export type { BookingPaymentMode };

export interface BookingAddressInput {
    address?: string;
    locality?: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
}

export interface CouponInput {
    id?: number;
    code?: string;
}

interface CustomerRow {
    id: string;
    user_id?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
    phoneNumber?: string | null;
    mobile_number?: string | null;
    country_code?: string | null;
    countryCode?: string | null;
    wallet_amount?: number | string | null;
}

interface CouponRow {
    id: number;
    code?: string | null;
    amount?: number | null;
    minAmount?: number | null;
    active?: boolean | null;
    isFix?: boolean | null;
    expiredAt?: string | null;
}

export interface BuildBookingPayloadInput {
    customerId: string;
    serviceId: string;
    providerId: string;
    bookingDate: string;
    description?: string;
    quantity?: string;
    bookingAddress?: BookingAddressInput;
    coupon?: CouponInput | null;
    paymentMode: BookingPaymentMode;
    bookingId?: string;
    /** Admin override; defaults to catalog service price. */
    unitPrice?: number | string | null;
    /** Hire pipeline: link Looking Job Request when converting. */
    jobRequestId?: string | null;
}

function readField(row: Record<string, unknown>, keys: string[]): string {
    for (const key of keys) {
        const value = row[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
}

/** Snapshot customer + provider ids/names onto a booking when the hire peer changes. */
export async function buildBookingPartyFields(
    admin: SupabaseClient,
    input: { customerId: string; providerId: string }
): Promise<{
    fields: {
        customer_id: string;
        provider_id: string;
        customer_user_id: string | null;
        provider_user_id: string | null;
        firstName: string;
        lastName: string;
        email: string;
        phoneNumber: string;
        countryCode: string;
    };
    customerName: string;
    providerName: string;
}> {
    const customerId = input.customerId.trim();
    const providerId = input.providerId.trim();
    if (!customerId) throw new Error('Customer is required');
    if (!providerId) throw new Error('Provider is required');

    const [{ data: customerRaw, error: customerError }, { data: providerRaw, error: providerError }] =
        await Promise.all([
            admin.from('customer').select('*').eq('id', customerId).maybeSingle(),
            admin
                .from('provider')
                .select('id, user_id, firstName, lastName, userName')
                .eq('id', providerId)
                .maybeSingle(),
        ]);

    if (customerError) throw new Error(customerError.message);
    if (providerError) throw new Error(providerError.message);
    if (!customerRaw) throw new Error('Customer not found');
    if (!providerRaw) throw new Error('Provider not found');

    const customer = customerRaw as CustomerRow;
    const provider = providerRaw as Record<string, unknown>;
    const firstName = readField(customer as unknown as Record<string, unknown>, [
        'firstName',
        'first_name',
    ]);
    const lastName = readField(customer as unknown as Record<string, unknown>, [
        'lastName',
        'last_name',
    ]);
    const email = readField(customer as unknown as Record<string, unknown>, ['email']);
    const phoneNumber = readField(customer as unknown as Record<string, unknown>, [
        'phoneNumber',
        'mobile_number',
        'phone',
    ]);
    const countryCode =
        readField(customer as unknown as Record<string, unknown>, ['countryCode', 'country_code']) ||
        '+251';

    const providerFirst = readField(provider, ['firstName', 'first_name']);
    const providerLast = readField(provider, ['lastName', 'last_name']);
    const providerName =
        [providerFirst, providerLast].filter(Boolean).join(' ').trim() ||
        readField(provider, ['userName', 'user_name']) ||
        providerId;

    return {
        fields: {
            customer_id: customerId,
            provider_id: providerId,
            customer_user_id: readAuthUserId(customer.user_id),
            provider_user_id: readAuthUserId(
                typeof provider.user_id === 'string' ? provider.user_id : null
            ),
            firstName,
            lastName,
            email,
            phoneNumber,
            countryCode,
        },
        customerName: [firstName, lastName].filter(Boolean).join(' ').trim() || email || customerId,
        providerName,
    };
}

function generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

function parseObjectValue(value: unknown): Record<string, unknown> {
    if (!value) return {};
    if (typeof value === 'string') {
        try {
            return (JSON.parse(value) as Record<string, unknown>) ?? {};
        } catch {
            return {};
        }
    }
    if (typeof value === 'object') return value as Record<string, unknown>;
    return {};
}

async function loadExtraChargeGst(admin: SupabaseClient): Promise<boolean> {
    const { data } = await admin
        .from('app_settings')
        .select('data')
        .eq('id', 'constant')
        .maybeSingle();

    const row = parseObjectValue((data as { data?: unknown } | null)?.data);
    return row.extraChargeGst === true || row.extra_charge_gst === true;
}

async function resolveCoupon(
    admin: SupabaseClient,
    coupon?: CouponInput | null
): Promise<CouponRow | null> {
    if (!coupon) return null;

    if (coupon.id) {
        const { data } = await admin.from('coupon').select('*').eq('id', coupon.id).maybeSingle();
        return (data as CouponRow | null) ?? null;
    }

    const code = (coupon.code ?? '').trim();
    if (!code) return null;

    const { data } = await admin.from('coupon').select('*').eq('code', code).maybeSingle();
    return (data as CouponRow | null) ?? null;
}

function buildBookingAddressObject(input?: BookingAddressInput): Record<string, unknown> | null {
    if (!input) return null;
    const address = (input.address ?? '').trim().slice(0, BOOKING_FIELD_LIMITS.addressMax);
    const locality = (input.locality ?? '').trim().slice(0, BOOKING_FIELD_LIMITS.localityMax);
    const landmark = (input.landmark ?? '').trim().slice(0, BOOKING_FIELD_LIMITS.landmarkMax);
    if (!address && !locality && !landmark) return null;

    if (!address) throw new Error('Customer address is required');
    if (locality.length < BOOKING_FIELD_LIMITS.localityMin) {
        throw new Error(`Locality must be at least ${BOOKING_FIELD_LIMITS.localityMin} characters`);
    }
    if (typeof input.latitude !== 'number' || typeof input.longitude !== 'number') {
        throw new Error('Customer address must include map coordinates');
    }

    assertBookingSecureTextFields({ address, locality, landmark });

    return {
        address,
        locality,
        landmark,
        location: { latitude: input.latitude, longitude: input.longitude },
    };
}

export async function buildBookingPayload(
    admin: SupabaseClient,
    input: BuildBookingPayloadInput
): Promise<{ row: Record<string, unknown>; couponAmount: number; totalAmountNumber: number }> {
    const quantity = parseInt((input.quantity ?? '1').trim() || '1', 10);
    if (!Number.isFinite(quantity) || quantity < BOOKING_FIELD_LIMITS.quantityMin) {
        throw new Error(`Quantity must be at least ${BOOKING_FIELD_LIMITS.quantityMin}`);
    }
    if (quantity > BOOKING_FIELD_LIMITS.quantityMax) {
        throw new Error(`Quantity cannot exceed ${BOOKING_FIELD_LIMITS.quantityMax}`);
    }

    const description = (input.description ?? '').trim();
    if (description.length > BOOKING_FIELD_LIMITS.descriptionMax) {
        throw new Error(`Description cannot exceed ${BOOKING_FIELD_LIMITS.descriptionMax} characters`);
    }
    assertBookingSecureTextFields({ description });

    if (input.quantity) {
        const quantitySecurityError = bookingSecureQuantityError(input.quantity);
        if (quantitySecurityError) throw new Error(quantitySecurityError);
    }

    if (input.bookingDate) {
        const bookingMs = Date.parse(input.bookingDate);
        if (!Number.isFinite(bookingMs)) throw new Error('Booking date is invalid');
        const maxAheadMs =
            Date.now() + BOOKING_FIELD_LIMITS.bookingDateMaxDaysAhead * 24 * 60 * 60 * 1000;
        if (bookingMs > maxAheadMs) {
            throw new Error(
                `Booking date cannot be more than ${BOOKING_FIELD_LIMITS.bookingDateMaxDaysAhead} days ahead`
            );
        }
    }

    const { data: customerRaw, error: customerError } = await admin
        .from('customer')
        .select('*')
        .eq('id', input.customerId)
        .maybeSingle();

    if (customerError) throw new Error(customerError.message);
    if (!customerRaw) throw new Error('Customer not found');

    const customer = customerRaw as CustomerRow;

    const { data: providerRaw, error: providerError } = await admin
        .from('provider')
        .select('user_id')
        .eq('id', input.providerId)
        .maybeSingle();

    if (providerError) throw new Error(providerError.message);
    if (!providerRaw) throw new Error('Provider not found');

    const providerAuthUserId = readAuthUserId((providerRaw as { user_id?: string | null }).user_id);
    if (!providerAuthUserId) {
        throw new Error('Provider is not linked to an auth account');
    }

    const customerAuthUserId = readAuthUserId(customer.user_id);

    const { data: serviceRaw, error: serviceError } = await admin
        .from('service')
        .select('*')
        .eq('id', input.serviceId)
        .eq('provider_id', input.providerId)
        .maybeSingle();

    if (serviceError) throw new Error(serviceError.message);
    if (!serviceRaw) throw new Error('Service not found for this provider');

    const service = serviceRaw as Record<string, unknown>;
    if (service.isArchived === true) throw new Error('Service is archived');
    if (service.status === false) throw new Error('Service is inactive');

    const catalogPrice = resolveServiceUnitPrice(service.price);
    const hasCustomPrice =
        input.unitPrice !== undefined && input.unitPrice !== null && String(input.unitPrice).trim() !== '';
    const unitPrice = hasCustomPrice
        ? resolveServiceUnitPrice(input.unitPrice)
        : catalogPrice;
    if (!Number.isFinite(unitPrice) || unitPrice < BOOKING_FIELD_LIMITS.unitPriceMin) {
        throw new Error(
            hasCustomPrice
                ? `Unit price must be at least ${BOOKING_FIELD_LIMITS.unitPriceMin}`
                : 'Service price is invalid — set a custom unit price'
        );
    }
    if (unitPrice > BOOKING_FIELD_LIMITS.unitPriceMax) {
        throw new Error(`Unit price cannot exceed ${BOOKING_FIELD_LIMITS.unitPriceMax}`);
    }

    const discountRaw = typeof service.discount === 'string' ? service.discount : undefined;
    const couponRow = await resolveCoupon(admin, input.coupon);
    const amounts = computeBookingAmounts(unitPrice, discountRaw, quantity, couponRow);
    const commissionConfig = await loadAdminCommissionConfig(admin);
    const adminCommission = computeAdminCommissionFee(amounts.totalAmount, commissionConfig);
    const extraChargeGst = await loadExtraChargeGst(admin);
    const now = new Date().toISOString();
    const bookingId = input.bookingId ?? crypto.randomUUID();
    const bookingAddress = buildBookingAddressObject(input.bookingAddress);

    const paymentCompleted = input.paymentMode === 'mark_paid';
    const bookingStatus = resolveInitialBookingStatus(input.paymentMode);
    const paymentType =
        input.paymentMode === 'mark_paid'
            ? 'admin'
            : input.paymentMode === 'wallet'
                ? 'wallet'
                : input.paymentMode === 'chapa'
                    ? 'chapa'
                    : '';

    const firstName = readField(customer as unknown as Record<string, unknown>, ['firstName', 'first_name']);
    const lastName = readField(customer as unknown as Record<string, unknown>, ['lastName', 'last_name']);
    const email = readField(customer as unknown as Record<string, unknown>, ['email']);

    const row: Record<string, unknown> = {
        id: bookingId,
        customer_id: input.customerId,
        provider_id: input.providerId,
        customer_user_id: customerAuthUserId,
        provider_user_id: providerAuthUserId,
        service_id: input.serviceId,
        firstName,
        lastName,
        email,
        countryCode: readField(customer as unknown as Record<string, unknown>, ['countryCode', 'country_code']) || '+251',
        phoneNumber: readField(customer as unknown as Record<string, unknown>, ['phoneNumber', 'mobile_number', 'phone']),
        serviceName: resolveServiceName(service),
        serviceImage: resolveServiceImage(service),
        price: String(unitPrice),
        discount: amounts.discount ?? '',
        subTotal: String(amounts.subTotal),
        totalAmount: String(amounts.totalAmount),
        quantity: String(quantity),
        bookingDate: input.bookingDate || now,
        description: description,
        status: bookingStatus,
        paymentCompleted: input.paymentMode === 'mark_paid',
        payment_status: paymentCompleted ? BOOKING_PAYMENT_STATUS.COMPLETED : BOOKING_PAYMENT_STATUS.PENDING,
        paymentType,
        // ponytail: no handyman_id on create ⇒ myself; assign path flips this
        providerMySelf: true,
        handyman_id: null,
        postJobPayment: false,
        extraChargeGst,
        adminCommission,
        otp: generateOtp(),
        serviceDetails: service,
        createdAt: now,
        taxList: [],
        hire_stage: 'upcoming',
        needs_discussion: false,
        ...bookingAutoArchiveFields({
            customer_id: input.customerId,
            provider_id: input.providerId,
            email,
            firstName,
            lastName,
        }),
    };

    const jobRequestId = (input.jobRequestId ?? '').trim();
    if (jobRequestId) {
        row.job_request_id = jobRequestId;
    }

    if (bookingAddress) {
        row.bookingAddress = bookingAddress;
    }

    if (couponRow && amounts.couponAmount > 0) {
        row.coupon = couponRow;
    }

    // FK booked_service_payment_id_fkey: never invent payment_id before payments row exists.
    delete row.payment_id;

    return {
        row,
        couponAmount: amounts.couponAmount,
        totalAmountNumber: amounts.totalAmount,
    };
}
