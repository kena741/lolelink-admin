import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { adminFetch } from '@/lib/admin-api';

export interface Customer {
    id?: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    gender?: string;
    ip_address?: string;
    country_code?: string;
    mobile_number?: string;
    phoneNumber?: string;
    phone?: string; // Legacy field, use mobile_number
    avatar?: string;
    created_at?: string;
    updated_at?: string;
    wallet_amount?: number;
    status?: string;
    flag?: string;
    password?: string;
    default_address?: {
        city?: string;
        state?: string;
        country?: string;
        postal_code?: string;
    } | null | string;
    customer_id?: string;
    promo_code?: string;
    updated_by_admin?: string;
    provider_id?: string; // Optional, may not be present
    address?: string; // Legacy field, use default_address
    last_request_at?: string | null; // Computed field, not from DB
    archived_at?: string | null;
    admin_note?: string | null;
    signup_source?: string | null;
    user_id?: string | null;
}

interface CustomerListState {
    customers: Customer[];
    loading: boolean;
    error: string | null;
    success: boolean;
    convertingId: string | null;
    convertError: string | null;
    convertSuccess: boolean;
}

const initialState: CustomerListState = {
    customers: [],
    loading: false,
    error: null,
    success: false,
    convertingId: null,
    convertError: null,
    convertSuccess: false,
};

function normalizeCustomerApiRow(row: Record<string, unknown>): Customer {
    const active =
        typeof row.active === 'boolean'
            ? row.active
            : typeof row.isActive === 'boolean'
              ? row.isActive
              : null;
    return {
        id: String(row.id),
        first_name: typeof row.firstName === "string" ? row.firstName : typeof row.first_name === "string" ? row.first_name : undefined,
        last_name: typeof row.lastName === "string" ? row.lastName : typeof row.last_name === "string" ? row.last_name : undefined,
        email: typeof row.email === "string" ? row.email : undefined,
        phone: typeof row.phone === "string" ? row.phone : undefined,
        mobile_number: typeof row.phone === "string" ? row.phone : undefined,
        phoneNumber: typeof row.phone === "string" ? row.phone : undefined,
        country_code: typeof row.countryCode === "string" ? row.countryCode : typeof row.country_code === "string" ? row.country_code : undefined,
        wallet_amount: typeof row.walletAmount === "number" ? row.walletAmount : typeof row.wallet_amount === "number" ? row.wallet_amount : undefined,
        status:
            typeof row.status === "string"
                ? row.status
                : active === true
                  ? "active"
                  : active === false
                    ? "inactive"
                    : undefined,
        signup_source:
            typeof row.signupSource === "string"
                ? row.signupSource
                : typeof row.signup_source === "string"
                  ? row.signup_source
                  : null,
        default_address:
            (row.defaultAddress as Customer["default_address"]) ??
            (row.default_address as Customer["default_address"]) ??
            null,
        address: typeof row.address === "string" ? row.address : undefined,
        created_at: typeof row.createdAt === "string" ? row.createdAt : typeof row.created_at === "string" ? row.created_at : undefined,
        updated_at: typeof row.updatedAt === "string" ? row.updatedAt : typeof row.updated_at === "string" ? row.updated_at : undefined,
        archived_at: typeof row.archivedAt === "string" ? row.archivedAt : typeof row.archived_at === "string" ? row.archived_at : null,
        admin_note: typeof row.adminNote === "string" ? row.adminNote : typeof row.admin_note === "string" ? row.admin_note : null,
        user_id: typeof row.userId === "string" ? row.userId : typeof row.user_id === "string" ? row.user_id : null,
        last_request_at:
            typeof row.lastRequestAt === "string"
                ? row.lastRequestAt
                : typeof row.last_request_at === "string"
                  ? row.last_request_at
                  : null,
    };
}

type CustomerMutationPayload = {
    error?: string;
    message?: string;
    detail?: unknown;
    archived_at?: string | null;
    archivedAt?: string | null;
    data?: { archived_at?: string | null; archivedAt?: string | null } | null;
};

function mutationErrorMessage(payload: CustomerMutationPayload | null, status: number, fallback: string): string {
    if (typeof payload?.error === 'string' && payload.error) return payload.error;
    if (typeof payload?.message === 'string' && payload.message) return payload.message;
    if (typeof payload?.detail === 'string' && payload.detail) return payload.detail;
    return `${fallback} (${status})`;
}

async function readCustomerError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as CustomerMutationPayload | null;
    return mutationErrorMessage(payload, res.status, 'Request failed');
}

export const addCustomer = createAsyncThunk(
    "customer/addCustomer",
    async (customer: Customer, { rejectWithValue }) => {
        const res = await adminFetch("/api/admin/customers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                firstName: customer.first_name,
                lastName: customer.last_name,
                phone: customer.phone || customer.mobile_number || customer.phoneNumber,
                email: customer.email,
                countryCode: customer.country_code,
                password: customer.password,
            }),
        });
        if (!res.ok) return rejectWithValue(await readCustomerError(res));
        return true;
    }
);

export const addCustomerWithFunction = createAsyncThunk(
    "customer/addCustomerWithFunction",
    async (
        {
            first_name,
            last_name,
            email,
            phone,
            provider_id,
            address,
        }: {
            first_name: string;
            last_name: string;
            email?: string;
            phone: string;
            provider_id?: string;
            address?: string;
        },
        { rejectWithValue }
    ) => {
        void provider_id;
        void address;
        const password = Math.random().toString(36).slice(-8);
        const res = await adminFetch("/api/admin/customers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                firstName: first_name,
                lastName: last_name,
                email,
                phone,
                password,
            }),
        });
        const result = await res.json();
        if (!res.ok) {
            return rejectWithValue(result.error || result.detail || "Failed to add customer");
        }
        return result;
    }
);

export const fetchCustomersByProviderId = createAsyncThunk(
    "customer/fetchCustomersByProviderId",
    async (provider_id: string, { rejectWithValue }) => {
        const res = await adminFetch(`/api/admin/customers/by-provider/${encodeURIComponent(provider_id)}`);
        if (!res.ok) return rejectWithValue(await readCustomerError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        return (payload.data ?? []).map((row) => ({
            ...normalizeCustomerApiRow(row),
            provider_id,
        }));
    }
);

export const fetchAllCustomers = createAsyncThunk(
    "customer/fetchAllCustomers",
    async (_, { rejectWithValue }) => {
        const res = await adminFetch("/api/admin/customers?includeArchived=true");
        if (!res.ok) return rejectWithValue(await readCustomerError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        return (payload.data ?? []).map(normalizeCustomerApiRow);
    }
);

export const convertToProvider = createAsyncThunk<
    { providerId: string },
    string,
    { rejectValue: string }
>(
    "customer/convertToProvider",
    async (customerId, { rejectWithValue }) => {
        try {
            const res = await adminFetch(
                `/api/admin/customers/${encodeURIComponent(customerId)}/convert-to-provider`,
                { method: "POST" },
            );
            const result = await res.json();
            if (!res.ok) {
                return rejectWithValue(result.error || result.detail || "Failed to convert customer");
            }
            const providerId =
                (result?.data?.id as string | undefined) ||
                (result?.id as string | undefined);
            if (!providerId) {
                return rejectWithValue("Convert succeeded but provider id missing");
            }
            return { providerId };
        } catch {
            return rejectWithValue("Network error while converting customer");
        }
    }
);

export const archiveCustomer = createAsyncThunk<
    { customerId: string; archived_at: string },
    string,
    { rejectValue: string }
>("customer/archiveCustomer", async (customerId, { rejectWithValue }) => {
    try {
        const res = await adminFetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "archive" }),
        });
        const result = (await res.json().catch(() => null)) as CustomerMutationPayload | null;
        if (!res.ok) {
            return rejectWithValue(mutationErrorMessage(result, res.status, "Failed to archive customer"));
        }
        const archivedAt =
            result?.archived_at ??
            result?.archivedAt ??
            result?.data?.archived_at ??
            result?.data?.archivedAt ??
            new Date().toISOString();
        return { customerId, archived_at: archivedAt };
    } catch {
        return rejectWithValue("Network error while archiving customer");
    }
});

export const restoreCustomer = createAsyncThunk<
    { customerId: string },
    string,
    { rejectValue: string }
>("customer/restoreCustomer", async (customerId, { rejectWithValue }) => {
    try {
        const res = await adminFetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "restore" }),
        });
        const result = (await res.json().catch(() => null)) as CustomerMutationPayload | null;
        if (!res.ok) {
            return rejectWithValue(mutationErrorMessage(result, res.status, "Failed to restore customer"));
        }
        return { customerId };
    } catch {
        return rejectWithValue("Network error while restoring customer");
    }
});

export const deleteCustomer = createAsyncThunk<string, string, { rejectValue: string }>(
    "customer/deleteCustomer",
    async (customerId, { rejectWithValue }) => {
        try {
            const res = await adminFetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
                method: "DELETE",
            });
            const result = (await res.json().catch(() => null)) as CustomerMutationPayload | null;
            if (!res.ok) {
                return rejectWithValue(mutationErrorMessage(result, res.status, "Failed to delete customer"));
            }
            return customerId;
        } catch {
            return rejectWithValue("Network error while deleting customer");
        }
    }
);

const customerSlice = createSlice({
    name: "customer",
    initialState,
    reducers: {
        resetCustomerState: (state) => {
            state.loading = false;
            state.error = null;
            state.success = false;
        },
        resetConvertState: (state) => {
            state.convertingId = null;
            state.convertError = null;
            state.convertSuccess = false;
        },
        setCustomerAdminNote: (
            state,
            action: { payload: { id: string; admin_note: string | null } }
        ) => {
            const idx = state.customers.findIndex((c) => c.id === action.payload.id);
            if (idx !== -1) {
                state.customers[idx] = {
                    ...state.customers[idx],
                    admin_note: action.payload.admin_note,
                };
            }
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchCustomersByProviderId.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchCustomersByProviderId.fulfilled, (state, action) => {
                state.loading = false;
                state.customers = action.payload as Customer[];
            })
            .addCase(fetchCustomersByProviderId.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })
            .addCase(fetchAllCustomers.pending, (state) => {
                if (state.customers.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchAllCustomers.fulfilled, (state, action) => {
                state.loading = false;
                state.customers = action.payload as Customer[];
            })
            .addCase(fetchAllCustomers.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })
            .addCase(addCustomer.pending, (state) => {
                state.loading = true;
                state.success = false;
                state.error = null;
            })
            .addCase(addCustomer.fulfilled, (state) => {
                state.loading = false;
                state.success = true;
            })
            .addCase(addCustomer.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })
            .addCase(addCustomerWithFunction.pending, (state) => {
                state.loading = true;
                state.success = false;
                state.error = null;
            })
            .addCase(addCustomerWithFunction.fulfilled, (state) => {
                state.loading = false;
                state.success = true;
            })
            .addCase(addCustomerWithFunction.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })
            .addCase(convertToProvider.pending, (state, action) => {
                state.convertingId = action.meta.arg;
                state.convertError = null;
                state.convertSuccess = false;
            })
            .addCase(convertToProvider.fulfilled, (state, action) => {
                state.convertingId = null;
                state.convertSuccess = true;
                const convertedId = action.meta.arg;
                state.customers = state.customers.filter((c) => c.id !== convertedId);
            })
            .addCase(convertToProvider.rejected, (state, action) => {
                state.convertingId = null;
                state.convertError = action.payload as string;
            })
            .addCase(archiveCustomer.fulfilled, (state, action) => {
                const { customerId, archived_at } = action.payload;
                const idx = state.customers.findIndex((c) => c.id === customerId);
                if (idx !== -1) {
                    state.customers[idx] = { ...state.customers[idx], archived_at };
                }
            })
            .addCase(restoreCustomer.fulfilled, (state, action) => {
                const { customerId } = action.payload;
                const idx = state.customers.findIndex((c) => c.id === customerId);
                if (idx !== -1) {
                    state.customers[idx] = { ...state.customers[idx], archived_at: null };
                }
            })
            .addCase(deleteCustomer.fulfilled, (state, action) => {
                const id = action.payload;
                state.customers = state.customers.filter((c) => c.id !== id);
            });
    },
});

export const { resetCustomerState, resetConvertState, setCustomerAdminNote } = customerSlice.actions;
export default customerSlice.reducer;
