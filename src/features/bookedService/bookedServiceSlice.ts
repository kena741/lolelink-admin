import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
<<<<<<< Updated upstream
import { type BookedServiceStatus } from '@/lib/booking-status';
import { bookingsApi, type BookingDetailResponseItem } from './bookingsApi';
import { adminFetch } from '@/lib/admin-api';

function mapBookingDetailToBookedService(item: BookingDetailResponseItem): BookedService {
    return {
        id: item.id,
        provider_id: item.providerId,
        customer_id: item.customerId ?? null,
        service_id: item.serviceId ?? undefined,
        serviceName: item.serviceName ?? undefined,
        customerName: item.customerName,
        phoneNumber: item.customerPhone,
        email: item.customerEmail ?? undefined,
        providerName: item.providerName,
        providerPhone: item.providerPhone ?? undefined,
        providerEmail: item.providerEmail ?? undefined,
        price: item.price,
        totalAmount: item.totalAmount,
        quantity: item.quantity != null ? String(item.quantity) : undefined,
        bookingDate: item.bookingDate,
        paymentCompleted: item.paymentCompleted,
        payment_status: item.paymentStatus ?? null,
        paymentType: item.paymentType ?? null,
        status: (item.status as BookedService['status'] | undefined) ?? undefined,
        description: item.description ?? undefined,
        bookingAddress: item.bookingAddress,
        adminCommission: item.adminCommission ?? null,
        admin_note: item.adminNote ?? null,
        is_archived: item.isArchived ?? null,
        createdAt: item.createdAt,
    };
}
=======
import { hasBookingCustomerRefund, resolveBookingServiceId, resolveBookingServiceImage } from '@/lib/booking-display';
import { resolveServiceImage, resolveServiceName } from '@/lib/booking-pricing';
import { BOOKING_PAYMENT_STATUS, resolveBookingPaymentStatus, type BookedServiceStatus } from '@/lib/booking-status';
import { getSupabase } from '@/lib/supabaseClient';
import { filterValidBookStatuses } from '@/lib/booking-statuses';
import { readAuthUserId } from '@/lib/wallet-transaction-user';
>>>>>>> Stashed changes

export interface BookedService {
    id: string;
    provider_id: string;
    customer_id?: string | null;
    firstName?: string;
    lastName?: string;
    email?: string;
    phoneNumber?: string;
    serviceName?: string;
    service_id?: string;
    serviceImage?: string;
    price?: number;
    discount?: string;
    totalAmount?: number;
    subTotal?: number;
    quantity?: string;
    bookingDate?: string;
    createdAt?: string;
    status?:
        | 'pending'
        | 'accepted'
        | 'rejected'
        | 'on_the_way'
        | 'in_progress'
        | 'hold'
        | 'completed'
        | 'pending_extra_payment'
        | 'pending_approval'
        | 'admin_paid';
    description?: string;
    paymentCompleted?: boolean;
    payment_status?: string | null;
    paymentType?: string | null;
    payment_id?: string | null;
    providerName?: string;
    providerEmail?: string;
    providerPhone?: string;
    customerName?: string;
    customer_user_id?: string | null;
    provider_user_id?: string | null;
    customer_refund_recorded?: boolean;
    providerMySelf?: boolean;
    extraChargeAmount?: string | number | null;
    extraChargeModel?: unknown;
    coupon?: string | unknown;
    adminCommission?: string | number | null;
    bookingAddress?: unknown;
    serviceDetails?: unknown;
    otp?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    service_proof?: unknown;
    countryCode?: string | null;
    reason?: string | null;
    is_archived?: boolean | null;
    archive_note?: string | null;
    admin_note?: string | null;
    currentPeriodStart?: string | null;
    currentPeriodEnd?: string | null;
    nextCycleDue?: boolean | null;
    nextCycleNotifiedAt?: string | null;
}

interface BookedServiceState {
    items: BookedService[];
    loading: boolean;
    error: string | null;
    single: BookedService | null;
}

const initialState: BookedServiceState = {
    items: [],
    loading: false,
    error: null,
    single: null,
};

function formatPersonName(...parts: (string | null | undefined)[]): string {
    return parts
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .join(' ')
        .trim();
}

export function getBookingProviderDisplayName(booking: BookedService): string {
    return booking.providerName?.trim() || 'Unknown provider';
}

export function getBookingCustomerDisplayName(booking: BookedService): string {
    return (
        booking.customerName?.trim() ||
        formatPersonName(booking.firstName, booking.lastName) ||
        'Unknown customer'
    );
}

export const fetchProviderBookings = createAsyncThunk<
    BookedService[],
    { provider_id?: string; statuses?: string[]; includeArchived?: boolean },
    { rejectValue: string }
>(
    'bookedService/fetchProviderBookings',
    async ({ provider_id, statuses, includeArchived = false } = {}, { dispatch, rejectWithValue }) => {
        try {
<<<<<<< Updated upstream
            const result = await dispatch(
                bookingsApi.endpoints.listBookings.initiate({
                    statuses,
                    includeArchived,
                }),
            );
            if (result.error) {
                return rejectWithValue(rtkErrorMessage(result.error, 'Failed to fetch bookings'));
            }
            let rows = (result.data ?? []).map(mapBookingDetailToBookedService);
            if (provider_id) {
                rows = rows.filter((row) => row.provider_id === provider_id);
=======
            const validStatuses = filterValidBookStatuses(statuses ?? []);
            // Fetch across all providers (no provider_id filter)
            let query = getSupabase().from('booked_service').select('*');
            if (!includeArchived) {
                query = query.or('is_archived.is.null,is_archived.eq.false');
            }
            if (validStatuses && validStatuses.length) {
                query = query.in('status', validStatuses);
>>>>>>> Stashed changes
            }
            return rows;
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to fetch bookings';
            return rejectWithValue(msg);
        }
    }
);

function rtkErrorMessage(error: unknown, fallback: string): string {
    if (!error || typeof error !== 'object') return fallback;
    const err = error as { data?: { detail?: unknown }; error?: string; status?: number | string };
    const detail = err.data?.detail;
    if (typeof detail === 'string') return detail;
    if (detail != null) return JSON.stringify(detail);
    if (typeof err.error === 'string') return err.error;
    return `${fallback} (${String(err.status ?? 'error')})`;
}

export const fetchAllBookings = createAsyncThunk<
    BookedService[],
    { statuses?: string[]; includeArchived?: boolean } | undefined,
    { rejectValue: string }
>(
    'bookedService/fetchAllBookings',
    async (args, { dispatch, rejectWithValue }) => {
        try {
<<<<<<< Updated upstream
            const result = await dispatch(
                bookingsApi.endpoints.listBookings.initiate({
                    statuses: args?.statuses,
                    includeArchived: args?.includeArchived ?? false,
                }),
            );
            if (result.error) {
                return rejectWithValue(rtkErrorMessage(result.error, 'Failed to fetch bookings'));
            }
            return (result.data ?? []).map(mapBookingDetailToBookedService);
=======
            const validStatuses = filterValidBookStatuses(args?.statuses ?? []);
            let query = getSupabase().from('booked_service').select('*');
            if (!args?.includeArchived) {
                query = query.or('is_archived.is.null,is_archived.eq.false');
            }
            if (validStatuses && validStatuses.length) {
                query = query.in('status', validStatuses);
            }
            const { data, error } = await query.order('createdAt', { ascending: false });
            if (error) throw error;
            return enrichBookings(normalizeRows(data as BookedServiceRow[]));
>>>>>>> Stashed changes
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to fetch bookings';
            return rejectWithValue(msg);
        }
    }
);

export const fetchBookingById = createAsyncThunk<
    BookedService,
    string,
    { rejectValue: string }
>(
    'bookedService/fetchBookingById',
    async (id, { dispatch, rejectWithValue }) => {
        try {
            const result = await dispatch(bookingsApi.endpoints.getBookingById.initiate(id));
            if (result.error) {
                return rejectWithValue(rtkErrorMessage(result.error, 'Failed to fetch booking'));
            }
            if (!result.data) throw new Error('Booking not found');
            return mapBookingDetailToBookedService(result.data);
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to fetch booking';
            return rejectWithValue(msg);
        }
    }
);

export type PaymentPath = 'pay_now' | 'pay_later' | 'wallet' | 'mark_paid';

export interface BookingAddressInput {
    address?: string;
    locality?: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
}

export interface CreateBookingInput {
    provider_id: string;
    service_id: string;
    customer_id: string;
    bookingDate?: string;
    quantity?: string;
    description?: string;
    payment_path?: PaymentPath;
    payment_mode?: PaymentPath;
    bookingAddress?: BookingAddressInput;
    coupon_id?: number;
    coupon_code?: string;
    /** Admin custom unit price (ETB); overrides catalog service price. */
    unit_price?: number;
}

interface CreateBookingResponse {
    data: BookedService;
}

interface InitBookingPaymentResponse {
    checkout_url?: string;
    tx_ref: string;
    booking_id: string;
    amount: number;
}

interface VerifyBookingPaymentResponse {
    status: string;
    message?: string;
    booking_id?: string;
}

async function parseApiError(response: Response): Promise<string> {
    const payload = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    return payload?.error || payload?.message || `Request failed (${response.status})`;
}

export const createBooking = createAsyncThunk<
    BookedService,
    CreateBookingInput,
    { rejectValue: string }
>('bookedService/createBooking', async (input, { rejectWithValue }) => {
    try {
        const response = await adminFetch('/api/admin/bookings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
        });

        if (!response.ok) {
            return rejectWithValue(await parseApiError(response));
        }

        const payload = (await response.json()) as CreateBookingResponse;
        return payload.data;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to create booking';
        return rejectWithValue(msg);
    }
});

export const initiateBookingPayment = createAsyncThunk<
    InitBookingPaymentResponse,
    { bookingId: string; phone_number?: string },
    { rejectValue: string }
>('bookedService/initiateBookingPayment', async ({ bookingId, phone_number }, { rejectWithValue }) => {
    try {
        const response = await adminFetch('/api/admin/bookings/payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bookingId, phone_number }),
        });

        if (!response.ok) {
            return rejectWithValue(await parseApiError(response));
        }

        return (await response.json()) as InitBookingPaymentResponse;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to initialize payment';
        return rejectWithValue(msg);
    }
});

export const verifyBookingPayment = createAsyncThunk<
    VerifyBookingPaymentResponse,
    { bookingId: string },
    { rejectValue: string }
>('bookedService/verifyBookingPayment', async ({ bookingId }, { rejectWithValue }) => {
    try {
        const response = await adminFetch('/api/admin/bookings/payment/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bookingId }),
        });

        const payload = (await response.json()) as VerifyBookingPaymentResponse & { error?: string };

        if (!response.ok) {
            return rejectWithValue(payload.error || payload.message || `Request failed (${response.status})`);
        }

        if (payload.status === 'pending') {
            return rejectWithValue(payload.message || 'Payment not yet confirmed');
        }

        return payload;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to verify payment';
        return rejectWithValue(msg);
    }
});

export const recollectBookingPayment = createAsyncThunk<
    { ok: true; mode: 'wallet' | 'mark_paid'; amount: number },
    { bookingId: string; mode: 'wallet' | 'mark_paid' },
    { rejectValue: string }
>('bookedService/recollectBookingPayment', async ({ bookingId, mode }, { rejectWithValue }) => {
    try {
        const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/recollect-payment`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode }),
            }
        );

        const payload = (await response.json()) as {
            ok?: boolean;
            mode?: 'wallet' | 'mark_paid';
            amount?: number;
            error?: string;
        };

        if (!response.ok) {
            return rejectWithValue(payload.error || `Request failed (${response.status})`);
        }

        return {
            ok: true,
            mode: payload.mode === 'mark_paid' ? 'mark_paid' : 'wallet',
            amount: Number(payload.amount ?? 0),
        };
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to re-collect payment';
        return rejectWithValue(msg);
    }
});

export const settleBookingPayment = createAsyncThunk<
    {
        ok: true;
        settlement: {
            jobTotal: number;
            platformCollected: number;
            cashToProvider: number;
            commissionFee: number;
            walletCredit: number;
        };
        payout:
            | { skipped: true; reason: string }
            | { skipped: false; amount: number; walletAmount: number };
        status: string;
    },
    {
        bookingId: string;
        jobTotal: number;
        platformCollected: number;
        cashToProvider?: number;
        commissionPercent?: number;
        commissionAmount?: number;
        completeJob?: boolean;
        replaceExistingPayout?: boolean;
    },
    { rejectValue: string }
>('bookedService/settleBookingPayment', async (args, { rejectWithValue }) => {
    try {
        const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(args.bookingId)}/settle-payment`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jobTotal: args.jobTotal,
                    platformCollected: args.platformCollected,
                    cashToProvider: args.cashToProvider,
                    commissionPercent: args.commissionPercent,
                    commissionAmount: args.commissionAmount,
                    completeJob: args.completeJob,
                    replaceExistingPayout: args.replaceExistingPayout,
                }),
            }
        );

        const payload = (await response.json()) as {
            ok?: boolean;
            settlement?: {
                jobTotal: number;
                platformCollected: number;
                cashToProvider: number;
                commissionFee: number;
                walletCredit: number;
            };
            payout?:
                | { skipped: true; reason: string }
                | { skipped: false; amount: number; walletAmount: number };
            status?: string;
            error?: string;
        };

        if (!response.ok || !payload.settlement) {
            return rejectWithValue(payload.error || `Request failed (${response.status})`);
        }

        return {
            ok: true,
            settlement: payload.settlement,
            payout: payload.payout ?? { skipped: true, reason: 'unknown' },
            status: payload.status ?? '',
        };
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to settle payment';
        return rejectWithValue(msg);
    }
});

export const deleteBooking = createAsyncThunk<
    string,
    string,
    { rejectValue: string }
>('bookedService/deleteBooking', async (bookingId, { rejectWithValue }) => {
    try {
        const response = await adminFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
            method: 'DELETE',
        });

        if (!response.ok) {
            return rejectWithValue(await parseApiError(response));
        }

        return bookingId;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to delete booking';
        return rejectWithValue(msg);
    }
});

export const updateBookingStatus = createAsyncThunk<
    {
        bookingId: string;
        status: BookedServiceStatus;
        provider_payout?:
            | { skipped: true; reason: string }
            | { skipped: false; amount: number; walletAmount: number }
            | null;
        provider_clawback?:
            | { skipped: true; reason: string }
            | { skipped: false; amount: number; walletAmount: number }
            | null;
        customer_refund?:
            | { skipped: true; reason: string }
            | { skipped: false; amount: number; walletAmount: number }
            | null;
    },
    {
        bookingId: string;
        status: BookedServiceStatus;
        applyCommission?: boolean;
        commissionPercent?: number;
        commissionAmount?: number;
    },
    { rejectValue: string }
>(
    'bookedService/updateBookingStatus',
    async (
        { bookingId, status, applyCommission, commissionPercent, commissionAmount },
        { rejectWithValue }
    ) => {
        try {
            const response = await adminFetch(
                `/api/admin/bookings/${encodeURIComponent(bookingId)}/status`,
                {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        status,
                        applyCommission: applyCommission !== false,
                        commissionPercent: commissionPercent,
                        commissionAmount: commissionAmount,
                    }),
                }
            );

            if (!response.ok) {
                return rejectWithValue(await parseApiError(response));
            }

            const payload = (await response.json()) as {
                provider_payout?:
                    | { skipped: true; reason: string }
                    | { skipped: false; amount: number; walletAmount: number }
                    | null;
                provider_clawback?:
                    | { skipped: true; reason: string }
                    | { skipped: false; amount: number; walletAmount: number }
                    | null;
                customer_refund?:
                    | { skipped: true; reason: string }
                    | { skipped: false; amount: number; walletAmount: number }
                    | null;
            };

            return {
                bookingId,
                status,
                provider_payout: payload.provider_payout ?? null,
                provider_clawback: payload.provider_clawback ?? null,
                customer_refund: payload.customer_refund ?? null,
            };
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to update booking status';
            return rejectWithValue(msg);
        }
    }
);

const bookedServiceSlice = createSlice({
    name: 'bookedService',
    initialState,
    reducers: {
        clearSingle(state) {
            state.single = null;
        },
        setBookingAdminNote(
            state,
            action: PayloadAction<{ id: string; admin_note: string | null }>
        ) {
            const { id, admin_note } = action.payload;
            state.items = state.items.map((item) =>
                item.id === id ? { ...item, admin_note } : item
            );
            if (state.single?.id === id) {
                state.single = { ...state.single, admin_note };
            }
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchProviderBookings.pending, (state) => {
                // ponytail: keep rows visible while refetching (not RTK Query)
                if (state.items.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchProviderBookings.fulfilled, (state, action: PayloadAction<BookedService[]>) => {
                state.loading = false;
                state.items = action.payload;
            })
            .addCase(fetchProviderBookings.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch bookings';
            })
            .addCase(fetchAllBookings.pending, (state) => {
                if (state.items.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchAllBookings.fulfilled, (state, action: PayloadAction<BookedService[]>) => {
                state.loading = false;
                state.items = action.payload;
            })
            .addCase(fetchAllBookings.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch bookings';
            })
            .addCase(fetchBookingById.pending, (state, action) => {
                state.error = null;
                if (!state.single || state.single.id !== action.meta.arg) {
                    state.single = null;
                    state.loading = true;
                }
            })
            .addCase(fetchBookingById.fulfilled, (state, action: PayloadAction<BookedService>) => {
                state.loading = false;
                state.single = action.payload;
            })
            .addCase(fetchBookingById.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch booking';
            })
            .addCase(createBooking.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(createBooking.fulfilled, (state, action: PayloadAction<BookedService>) => {
                state.loading = false;
                state.items = [action.payload, ...state.items.filter((item) => item.id !== action.payload.id)];
            })
            .addCase(createBooking.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to create booking';
            })
            .addCase(deleteBooking.pending, (state) => {
                state.error = null;
            })
            .addCase(deleteBooking.fulfilled, (state, action: PayloadAction<string>) => {
                const deletedId = action.payload;
                state.items = state.items.filter((item) => item.id !== deletedId);
                if (state.single?.id === deletedId) {
                    state.single = null;
                }
            })
            .addCase(deleteBooking.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to delete booking';
            })
            .addCase(updateBookingStatus.fulfilled, (state, action) => {
                const { bookingId, status } = action.payload;
                state.items = state.items.map((item) =>
                    item.id === bookingId ? { ...item, status } : item
                );
                if (state.single?.id === bookingId) {
                    state.single = { ...state.single, status };
                }
            })
            .addCase(updateBookingStatus.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to update booking status';
            });
    },
});

export const { clearSingle, setBookingAdminNote } = bookedServiceSlice.actions;
export default bookedServiceSlice.reducer;
