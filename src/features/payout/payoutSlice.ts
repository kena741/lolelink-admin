import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { logClientAdminActivity } from '@/lib/record-admin-activity';
import { formatWithdrawalAmountEtb } from '@/lib/payout-activity-log';
import { adminFetch } from '@/lib/admin-api';
import { enrichPayoutRequests, type GetJson } from '@/lib/payout-request-enrich';
import { toPayoutBankDetails, type PayoutBankDetails } from '@/lib/payout-telebirr';

export interface PayoutRequest {
    id: string;
    providerId: string;
    provider_name?: string;
    note?: string;
    adminNote?: string;
    rejectionReason?: string;
    paymentMethodId?: string | null;
    /** Raw withdrawal row bankName (not the provider fallback in bankDetails). */
    bankName?: string | null;
    amount: string | number;
    paymentStatus: 'pending' | 'approved' | 'rejected' | 'completed';
    createdDate?: string;
    paymentDate?: string;
    bankDetails?: PayoutBankDetails | null;
}

interface PayoutRequestState {
    requests: PayoutRequest[];
    loading: boolean;
    error: string | null;
    bookingPayoutStatus: Record<string, boolean>;
    bookingPayoutLoading: boolean;
}

const initialState: PayoutRequestState = {
    requests: [],
    loading: false,
    error: null,
    bookingPayoutStatus: {},
    bookingPayoutLoading: false,
};

interface WalletTransactionRow {
    id: string;
}

interface BookingPayoutStatusPayload {
    bookingId: string;
    isProcessed: boolean;
}

// DB row shape from withdrawal_history table
type WithdrawalHistoryRow = {
    id: string;
    providerId: string;
    note?: string;
    adminNote?: string;
    rejectionReason?: string;
    paymentMethodId?: string | null;
    bankName?: string | null;
    bankCode?: string | null;
    accountNumber?: string | null;
    holderName?: string | null;
    swiftCode?: string | null;
    branchCity?: string | null;
    branchCountry?: string | null;
    amount: string;
    paymentStatus?: string;
    createdDate?: string;
    paymentDate?: string;
};

function normalizePaymentStatus(value?: string): 'pending' | 'approved' | 'rejected' | 'completed' {
    const normalized = (value ?? '').toString().trim().toLowerCase();
    if (normalized === 'approved') return 'approved';
    if (normalized === 'rejected') return 'rejected';
    if (normalized === 'completed') return 'completed';
    return 'pending';
}

type BankDetailsRow = {
    providerID?: string;
    bankName?: string;
    bankCode?: string;
    accountNumber?: string;
    holderName?: string;
    swiftCode?: string;
    branchCity?: string;
    branchCountry?: string;
};

interface ProviderPaymentMethodRow {
    id: string;
    providerID: string;
    method_type?: string;
    method_code?: string;
    method_name?: string;
    holderName?: string;
    accountNumber?: string;
    swiftCode?: string;
    bankName?: string;
    branchCity?: string;
    branchCountry?: string;
    is_active?: boolean;
    is_default?: boolean;
    currency?: string;
}

function toErrorMessage(value: unknown, fallback: string): string {
    if (typeof value === 'string' && value.trim())
        return value;
    if (value && typeof value === 'object') {
        try {
            return JSON.stringify(value);
        } catch {
            return fallback;
        }
    }
    return fallback;
}

async function createPayoutNotification(payload: {
    title: string;
    description: string;
    type: string;
    provider_id?: string;
    action_url?: string;
    dedupe_key?: string;
}): Promise<void> {
    try {
        // ponytail: move payout in-app notification creation into backend review/complete service
        await adminFetch('/api/v1/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: payload.title,
                description: payload.description,
                type: payload.type,
                providerId: payload.provider_id,
                actionUrl: payload.action_url,
                recipientRole: 'provider',
            }),
        });
    } catch (error) {
        console.error('Payout in-app notification failed:', error);
    }
}

async function notifyPayoutPush(payload: {
    providerId?: string;
    event: 'approved' | 'rejected' | 'completed';
    amount?: string | number;
    rejectionReason?: string;
}): Promise<void> {
    if (!payload.providerId) return;
    try {
        await adminFetch('/api/admin/push/notify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
    } catch (error) {
        console.error('Payout push failed:', error);
    }
}

function normalizeProviderId(value: string | undefined): string {
    return (value || '').trim();
}

function toBankDetails(bank: BankDetailsRow): PayoutRequest['bankDetails'] {
    return {
        bankName: bank.bankName,
        bankCode: bank.bankCode,
        accountNumber: bank.accountNumber,
        holderName: bank.holderName,
        swiftCode: bank.swiftCode,
        branchCity: bank.branchCity,
        branchCountry: bank.branchCountry,
    };
}

function addBankToMap(
    bankMap: Record<string, PayoutRequest['bankDetails']>,
    bank: BankDetailsRow
): void {
    const details = toBankDetails(bank);
    const keys = [normalizeProviderId(bank.providerID)].filter(Boolean);
    keys.forEach((key) => {
        bankMap[key] = details;
    });
}

function toBankDetailsFromPaymentMethod(method: ProviderPaymentMethodRow): BankDetailsRow {
    return {
        providerID: method.providerID,
        bankName: method.bankName || method.method_name,
        bankCode: method.method_code,
        accountNumber: method.accountNumber,
        holderName: method.holderName,
        swiftCode: method.swiftCode,
        branchCity: method.branchCity,
        branchCountry: method.branchCountry,
    };
}

// Provider payment methods are fetched from a server endpoint
// to avoid client-side RLS restrictions.

async function fetchPaymentMethodsByProviderIds(providerIds: string[]): Promise<Record<string, BankDetailsRow | null>> {
    const response = await adminFetch('/api/payout/provider-payment-methods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerIds }),
    });

    const payload = (await response.json()) as {
        error?: unknown;
        data?: Record<string, BankDetailsRow | null>;
    };

    if (!response.ok)
        throw new Error(toErrorMessage(payload.error, 'Failed to fetch provider payment methods'));

    return payload.data || {};
}

const normalizeRows = (
    rows: WithdrawalHistoryRow[] | null | undefined,
    providerMap: Record<string, string>,
    bankMap: Record<string, PayoutRequest['bankDetails']>
): PayoutRequest[] =>
    (rows ?? []).map((row) => {
        const providerId = normalizeProviderId(row.providerId);
        return {
            id: row.id,
            providerId,
            provider_name: providerMap[providerId] || 'Unknown Provider',
            note: row.note,
            adminNote: row.adminNote,
            rejectionReason: row.rejectionReason,
            paymentMethodId: row.paymentMethodId ?? null,
            bankName: row.bankName ?? null,
            amount: row.amount,
            paymentStatus: normalizePaymentStatus(row.paymentStatus),
            createdDate: row.createdDate,
            paymentDate: row.paymentDate,
            bankDetails: toPayoutBankDetails(row, bankMap[providerId] || null),
        };
    });

const getJsonOrNull: GetJson = async (path) => {
    try {
        // Best-effort provider/customer lookups (e.g. provider bank-details for
        // customer withdrawals) may 404; never surface those as global banners.
        const response = await adminFetch(path, { skipErrorBanner: true });
        return response.ok ? await response.json() : null;
    } catch {
        return null;
    }
};

/** Approve/reject/complete return the bare row: keep the name and bank details already loaded. */
function mergeUpdated(current: PayoutRequest, next: PayoutRequest): PayoutRequest {
    const bank = Object.fromEntries(
        Object.entries(next.bankDetails ?? {}).filter(([, value]) => Boolean(value))
    );
    return {
        ...next,
        provider_name: next.provider_name || current.provider_name,
        bankDetails: { ...current.bankDetails, ...bank },
    };
}

function mapWithdrawalApiRow(row: Record<string, unknown>): PayoutRequest {
    const providerId = normalizeProviderId(String(row.providerId ?? row.provider_id ?? ''));
    return {
        id: String(row.id),
        providerId,
        provider_name:
            typeof row.providerName === 'string'
                ? row.providerName
                : typeof row.provider_name === 'string'
                  ? row.provider_name
                  : undefined,
        note: typeof row.note === 'string' ? row.note : undefined,
        adminNote:
            typeof row.adminNote === 'string'
                ? row.adminNote
                : typeof row.admin_note === 'string'
                  ? row.admin_note
                  : undefined,
        rejectionReason:
            typeof row.rejectionReason === 'string'
                ? row.rejectionReason
                : typeof row.rejection_reason === 'string'
                  ? row.rejection_reason
                  : undefined,
        amount: row.amount as string | number,
        paymentStatus: normalizePaymentStatus(
            typeof row.paymentStatus === 'string'
                ? row.paymentStatus
                : typeof row.payment_status === 'string'
                  ? row.payment_status
                  : undefined
        ),
        createdDate:
            typeof row.createdDate === 'string'
                ? row.createdDate
                : typeof row.created_date === 'string'
                  ? row.created_date
                  : undefined,
        paymentDate:
            typeof row.paymentDate === 'string'
                ? row.paymentDate
                : typeof row.payment_date === 'string'
                  ? row.payment_date
                  : undefined,
        bankDetails: {
            bankName:
                typeof row.bankName === 'string' && row.bankName.trim()
                    ? row.bankName
                    : row.paymentMethodId === 'telebirr'
                      ? 'Telebirr'
                      : undefined,
            accountNumber: typeof row.accountNumber === 'string' ? row.accountNumber : undefined,
            holderName: typeof row.holderName === 'string' ? row.holderName : undefined,
            swiftCode: typeof row.swiftCode === 'string' ? row.swiftCode : undefined,
        },
    };
}

export const fetchPayoutRequests = createAsyncThunk<
    PayoutRequest[],
    void,
    { rejectValue: string }
>(
    'payout/fetchPayoutRequests',
    async (_, { rejectWithValue }) => {
        try {
            // ponytail: FastAPI max 100; page if payout queue grows
            const response = await adminFetch('/api/admin/finance/payouts?limit=100&offset=0');
            const payload = (await response.json()) as {
                error?: string;
                detail?: string;
                data?: Array<Record<string, unknown>>;
            };
            if (!response.ok) {
                throw new Error(payload.error || payload.detail || 'Failed to fetch payout requests');
            }
            return await enrichPayoutRequests(
                (payload.data ?? []).map(mapWithdrawalApiRow),
                getJsonOrNull
            );
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to fetch payout requests';
            return rejectWithValue(msg);
        }
    }
);

export const approvePayoutRequest = createAsyncThunk<
    PayoutRequest,
    { id: string; adminNote?: string },
    { rejectValue: string }
>(
    'payout/approvePayoutRequest',
    async ({ id, adminNote }, { rejectWithValue }) => {
        try {
            const response = await adminFetch('/api/payout/review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    withdrawalId: id,
                    action: 'approve',
                    adminNote,
                }),
            });
            const payload = (await response.json()) as {
                error?: string;
                data?: WithdrawalHistoryRow;
            };
            if (!response.ok || !payload.data) {
                return rejectWithValue(payload.error || 'Failed to approve payout request');
            }

            const withdrawalRow = payload.data;

            await createPayoutNotification({
                title: 'Withdrawal approved',
                description: `Withdrawal ${id} was approved.`,
                type: 'payout_approved',
                provider_id: withdrawalRow.providerId,
                action_url: '/admin/finance/payout-request',
                dedupe_key: `payout_approved:${id}`,
            });

            await notifyPayoutPush({
                providerId: withdrawalRow.providerId,
                event: 'approved',
                amount: withdrawalRow.amount,
            });

            return mapWithdrawalApiRow(withdrawalRow as unknown as Record<string, unknown>);
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to approve payout request';
            return rejectWithValue(msg);
        }
    }
);

export const rejectPayoutRequest = createAsyncThunk<
    PayoutRequest,
    { id: string; rejectionReason: string },
    { rejectValue: string }
>(
    'payout/rejectPayoutRequest',
    async ({ id, rejectionReason }, { rejectWithValue }) => {
        try {
            const trimmedReason = rejectionReason.trim();
            if (!trimmedReason) {
                return rejectWithValue('Rejection reason is required');
            }

            const response = await adminFetch('/api/payout/review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    withdrawalId: id,
                    action: 'reject',
                    rejectionReason: trimmedReason,
                }),
            });
            const payload = (await response.json()) as {
                error?: string;
                data?: WithdrawalHistoryRow;
            };
            if (!response.ok || !payload.data) {
                return rejectWithValue(payload.error || 'Failed to reject payout request');
            }

            const withdrawalRow = payload.data;

            await createPayoutNotification({
                title: 'Withdrawal rejected',
                description: `Withdrawal ${id} was rejected. Reason: ${trimmedReason}`,
                type: 'payout_rejected',
                provider_id: withdrawalRow.providerId,
                action_url: '/admin/finance/payout-request',
                dedupe_key: `payout_rejected:${id}`,
            });

            await notifyPayoutPush({
                providerId: withdrawalRow.providerId,
                event: 'rejected',
                amount: withdrawalRow.amount,
                rejectionReason: trimmedReason,
            });

            return mapWithdrawalApiRow(withdrawalRow as unknown as Record<string, unknown>);
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to reject payout request';
            return rejectWithValue(msg);
        }
    }
);

export const completePayoutRequest = createAsyncThunk<
    PayoutRequest,
    { id: string; adminNote?: string },
    { rejectValue: string }
>(
    'payout/completePayoutRequest',
    async ({ id, adminNote }, { rejectWithValue }) => {
        try {
            const response = await adminFetch('/api/payout/complete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ withdrawalId: id, adminNote }),
            });

            const payload = (await response.json()) as {
                error?: string;
                data?: WithdrawalHistoryRow;
            };

            if (!response.ok) {
                return rejectWithValue(payload.error || 'Failed to complete payout request');
            }

            const data = payload.data;
            if (!data) {
                return rejectWithValue('Failed to complete payout request');
            }

            await createPayoutNotification({
                title: 'Withdrawal completed',
                description: `Withdrawal ${id} was marked completed.`,
                type: 'payout_completed',
                provider_id: data.providerId,
                action_url: '/admin/finance/payout-request',
                dedupe_key: `payout_completed:${id}`,
            });

            await notifyPayoutPush({
                providerId: data.providerId,
                event: 'completed',
                amount: data.amount,
            });

            return mapWithdrawalApiRow(data as unknown as Record<string, unknown>);
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to complete payout request';
            return rejectWithValue(msg);
        }
    }
);

export const sendPayoutViaChapa = createAsyncThunk<
    {
        id: string;
        txRef: string;
        transferId: string;
        message: string;
        sourceAccount: string;
        destinationProviderName: string;
        destinationBankName: string;
        destinationAccountNumber: string;
        amount: string;
        chapaFee?: string;
        netTransferAmount?: string;
    },
    { id: string },
    { rejectValue: string }
>(
    'payout/sendPayoutViaChapa',
    async ({ id }, { rejectWithValue }) => {
        try {
            const response = await adminFetch('/api/payout/chapa-transfer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ withdrawalId: id }),
            });

            const payload = (await response.json()) as {
                error?: unknown;
                tx_ref?: string;
                transfer_id?: string;
                message?: string;
                source?: {
                    account?: string;
                };
                destination?: {
                    provider_name?: string;
                    bank_name?: string;
                    account_number?: string;
                };
                amount?: string;
                chapa_fee?: string;
                net_transfer_amount?: string;
            };

            if (!response.ok)
                return rejectWithValue(toErrorMessage(payload.error, 'Failed to send payout via Chapa'));

            logClientAdminActivity({
                action: 'transfer',
                resource_type: 'withdrawal',
                resource_id: id,
                summary: `Sent withdrawal via Chapa for ${payload.destination?.provider_name || 'provider'} (${formatWithdrawalAmountEtb(payload.amount)})`,
                metadata: {
                    withdrawal_id: id,
                    provider_name: payload.destination?.provider_name,
                    amount: payload.amount,
                    amount_etb: formatWithdrawalAmountEtb(payload.amount),
                    tx_ref: payload.tx_ref,
                },
            });

            return {
                id,
                txRef: payload.tx_ref || '',
                transferId: payload.transfer_id || '',
                message: payload.message || 'Chapa payout transfer completed',
                sourceAccount: payload.source?.account || 'Platform Chapa Account',
                destinationProviderName: payload.destination?.provider_name || 'Provider',
                destinationBankName: payload.destination?.bank_name || '',
                destinationAccountNumber: payload.destination?.account_number || '',
                amount: payload.amount || '',
                chapaFee: payload.chapa_fee,
                netTransferAmount: payload.net_transfer_amount,
            };
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to send payout via Chapa';
            return rejectWithValue(msg);
        }
    }
);

export const fetchBookingPayoutStatus = createAsyncThunk<
    BookingPayoutStatusPayload,
    { bookingId: string },
    { rejectValue: string }
>(
    'payout/fetchBookingPayoutStatus',
    async ({ bookingId }, { rejectWithValue }) => {
        try {
            const response = await adminFetch(
                `/api/admin/bookings/${encodeURIComponent(bookingId)}/wallet-ledger`
            );
            const payload = (await response.json()) as {
                error?: string;
                detail?: string;
                data?: Array<{ type?: string | null; note?: string | null }>;
            };
            if (!response.ok) {
                throw new Error(payload.error || payload.detail || 'Failed to fetch booking payout status');
            }
            const isProcessed = (payload.data ?? []).some((row) => {
                const type = (row.type ?? '').toLowerCase();
                const note = (row.note ?? '').toLowerCase();
                return type === 'provider_payout' || note.includes(`provider-payout:${bookingId.toLowerCase()}`);
            });
            return { bookingId, isProcessed };
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Failed to fetch booking payout status';
            return rejectWithValue(msg);
        }
    }
);

const payoutSlice = createSlice({
    name: 'payout',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchPayoutRequests.pending, (state) => {
                if (state.requests.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchPayoutRequests.fulfilled, (state, action: PayloadAction<PayoutRequest[]>) => {
                state.loading = false;
                state.requests = action.payload;
            })
            .addCase(fetchPayoutRequests.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch payout requests';
            })
            .addCase(approvePayoutRequest.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(approvePayoutRequest.fulfilled, (state, action: PayloadAction<PayoutRequest>) => {
                state.loading = false;
                const index = state.requests.findIndex(req => req.id === action.payload.id);
                if (index !== -1) {
                    state.requests[index] = mergeUpdated(state.requests[index], action.payload);
                }
            })
            .addCase(approvePayoutRequest.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to approve payout request';
            })
            .addCase(rejectPayoutRequest.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(rejectPayoutRequest.fulfilled, (state, action: PayloadAction<PayoutRequest>) => {
                state.loading = false;
                const index = state.requests.findIndex(req => req.id === action.payload.id);
                if (index !== -1) {
                    state.requests[index] = mergeUpdated(state.requests[index], action.payload);
                }
            })
            .addCase(rejectPayoutRequest.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to reject payout request';
            })
            .addCase(completePayoutRequest.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(completePayoutRequest.fulfilled, (state, action: PayloadAction<PayoutRequest>) => {
                state.loading = false;
                const index = state.requests.findIndex(req => req.id === action.payload.id);
                if (index !== -1) {
                    state.requests[index] = mergeUpdated(state.requests[index], action.payload);
                }
            })
            .addCase(completePayoutRequest.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to complete payout request';
            })
            .addCase(sendPayoutViaChapa.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(sendPayoutViaChapa.fulfilled, (state, action) => {
                state.loading = false;
                const index = state.requests.findIndex(req => req.id === action.payload.id);
                if (index !== -1 && state.requests[index].paymentStatus === 'approved')
                    state.requests[index].adminNote = [
                        state.requests[index].adminNote,
                        action.payload.txRef ? `Chapa transfer reference: ${action.payload.txRef}` : undefined,
                    ]
                        .filter(Boolean)
                        .join('\n');
            })
            .addCase(sendPayoutViaChapa.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to send payout via Chapa';
            })
            .addCase(fetchBookingPayoutStatus.pending, (state) => {
                state.bookingPayoutLoading = true;
            })
            .addCase(fetchBookingPayoutStatus.fulfilled, (state, action: PayloadAction<BookingPayoutStatusPayload>) => {
                state.bookingPayoutLoading = false;
                state.bookingPayoutStatus[action.payload.bookingId] = action.payload.isProcessed;
            })
            .addCase(fetchBookingPayoutStatus.rejected, (state, action) => {
                state.bookingPayoutLoading = false;
                state.error = (action.payload as string) || 'Failed to fetch booking payout status';
            });
    },
});

export default payoutSlice.reducer;

