import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';

export interface Payment {
    id: string;
    providerId: string;
    customerId: string;
    serviceId: string;
    serviceName: string;
    firstName: string;
    lastName: string;
    phoneNumber: string;
    email: string;
    price: number;
    subTotal: number;
    totalAmount: number;
    bookingDate: string;
    status:
        | 'booked'
        | 'booked_accepted'
        | 'booked_rejected'
        | 'pending_customer_payment'
        | 'paid_for_service_booked'
        | 'booked_cancelled'
        | 'service_started'
        | 'service_completion_approval'
        | 'service_completion_approved_by_customer';
    paymentCompleted: boolean;
    paymentStatus:
        | 'pending_payment'
        | 'payment_approved_by_admin'
        | 'payment_rejected_by_admin'
        | 'payment_completed'
        | 'payment_cancelled';
    paymentId: string;
    paidAt: string;
    escrowReleasedAt: string;
    paymentType: string;
    createdAt: string;
}

export interface UpdatePaymentPayload {
    id: string;
    paymentStatus?:
        | 'pending_payment'
        | 'payment_approved_by_admin'
        | 'payment_rejected_by_admin'
        | 'payment_completed'
        | 'payment_cancelled';
    paymentId?: string;
    paidAt?: string;
    escrowReleasedAt?: string;
}

interface PaymentsState {
    payments: Payment[];
    loading: boolean;
    error: string | null;
}

const initialState: PaymentsState = {
    payments: [],
    loading: false,
    error: null,
};

const PAYMENT_STATUSES = new Set([
    'pending_payment',
    'payment_approved_by_admin',
    'payment_rejected_by_admin',
    'payment_completed',
    'payment_cancelled',
]);

function splitName(full: string): { firstName: string; lastName: string } {
    const parts = full.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return { firstName: '', lastName: '' };
    if (parts.length === 1) return { firstName: parts[0], lastName: '' };
    return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function normalizeBookingRow(row: Record<string, unknown>): Payment {
    const customerName =
        typeof row.customerName === 'string'
            ? row.customerName
            : typeof row.customer_name === 'string'
              ? row.customer_name
              : '';
    const { firstName, lastName } = splitName(customerName);
    const paymentStatusRaw = String(row.paymentStatus ?? row.payment_status ?? 'pending_payment');
    const paymentStatus = (PAYMENT_STATUSES.has(paymentStatusRaw)
        ? paymentStatusRaw
        : 'pending_payment') as Payment['paymentStatus'];

    return {
        id: String(row.id),
        providerId: String(row.providerId ?? row.provider_id ?? ''),
        customerId: String(row.customerId ?? row.customer_id ?? ''),
        serviceId: String(row.serviceId ?? row.service_id ?? ''),
        serviceName: String(row.serviceName ?? row.service_name ?? ''),
        firstName,
        lastName,
        phoneNumber: String(row.customerPhone ?? row.customer_phone ?? row.phoneNumber ?? ''),
        email: String(row.customerEmail ?? row.customer_email ?? row.email ?? ''),
        price: Number(row.price ?? 0),
        subTotal: Number(row.subTotal ?? row.totalAmount ?? row.total_amount ?? 0),
        totalAmount: Number(row.totalAmount ?? row.total_amount ?? 0),
        bookingDate: String(row.bookingDate ?? row.booking_date ?? ''),
        status: (row.status as Payment['status']) || 'booked',
        paymentCompleted: Boolean(row.paymentCompleted ?? row.payment_completed),
        paymentStatus,
        paymentId: String(row.paymentId ?? row.payment_id ?? ''),
        paidAt: String(row.paidAt ?? row.paid_at ?? ''),
        escrowReleasedAt: String(row.escrowReleasedAt ?? row.escrow_released_at ?? ''),
        paymentType: String(row.paymentType ?? row.payment_type ?? ''),
        createdAt: String(row.createdAt ?? row.created_at ?? ''),
    };
}

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchPayments = createAsyncThunk<
    Payment[],
    void,
    { rejectValue: string }
>('payments/fetchPayments', async (_, { rejectWithValue }) => {
    try {
        // ponytail: FastAPI max 100; page if payments list grows past that
        const res = await adminFetch('/api/admin/bookings?limit=100&includeArchived=false');
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        return (payload.data ?? []).map(normalizeBookingRow);
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to fetch payments';
        return rejectWithValue(message);
    }
});

export const updatePayment = createAsyncThunk<
    Payment,
    UpdatePaymentPayload,
    { rejectValue: string }
>('payments/updatePayment', async ({ id, ...payload }, { rejectWithValue }) => {
    // ponytail: payments page is read-only; status changes go through bookings settle/status APIs
    void id;
    void payload;
    return rejectWithValue('Use booking settle/status APIs to change payment status');
});

const paymentsSlice = createSlice({
    name: 'payments',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchPayments.pending, (state) => {
                if (state.payments.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchPayments.fulfilled, (state, action: PayloadAction<Payment[]>) => {
                state.loading = false;
                state.payments = action.payload;
            })
            .addCase(fetchPayments.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch payments';
            })
            .addCase(updatePayment.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(updatePayment.fulfilled, (state, action: PayloadAction<Payment>) => {
                state.loading = false;
                const paymentIndex = state.payments.findIndex((payment) => payment.id === action.payload.id);
                if (paymentIndex !== -1) state.payments[paymentIndex] = action.payload;
            })
            .addCase(updatePayment.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to update payment';
            });
    },
});

export default paymentsSlice.reducer;
