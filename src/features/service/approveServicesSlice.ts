import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { normalizeServiceImageUrls } from '@/lib/media-url';
import { logClientAdminActivity } from '@/lib/record-admin-activity';

interface ApproveServicesState {
    loading: boolean;
    error: string | null;
    success: boolean;
    updatedCount: number;
    services: unknown[];
}

const initialState: ApproveServicesState = {
    loading: false,
    error: null,
    success: false,
    updatedCount: 0,
    services: [],
};

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

/** Map admin catalog service item → shape ServiceCard / approve page already read. */
function normalizeServiceRow(row: Record<string, unknown>): Record<string, unknown> {
    const featureRequestedStatus =
        typeof row.featureRequestedStatus === 'string'
            ? row.featureRequestedStatus
            : typeof row.feature_requested_status === 'string'
              ? row.feature_requested_status
              : 'none';
    return {
        ...row,
        id: String(row.id ?? ''),
        provider_id: String(row.providerId ?? row.provider_id ?? ''),
        serviceName: row.serviceName ?? row.service_name ?? '',
        providerName: row.providerName ?? row.provider_name ?? '',
        providerLocation: null,
        approved: Boolean(row.approved),
        feature: Boolean(row.feature),
        feature_requested_status: featureRequestedStatus,
        // ponytail: wallet-paid badge was FE-only supabase scan; drop until BE exposes it
        featureRequestPaid: false,
        featureRequestPaidAmount: null,
        featureRequestTransactionId: null,
        isArchived: Boolean(row.isArchived ?? row.is_archived),
        status: row.status !== false,
        price: row.price,
        categoryId: row.categoryId ?? row.category_id,
        subCategoryId: row.subCategoryId ?? row.sub_category_id,
        serviceImage: normalizeServiceImageUrls(
            row.serviceImage ?? row.service_image ?? row.images ?? row.image
        ),
        createdAt: row.createdAt ?? row.created_at,
    };
}

export const fetchServices = createAsyncThunk<
    unknown[],
    { includeArchived?: boolean } | undefined,
    { rejectValue: string }
>('service/fetchServices', async (arg, thunkAPI) => {
    try {
        const includeArchived = arg?.includeArchived === true;
        const qs = includeArchived ? '?includeArchived=true' : '';
        const res = await adminFetch(`/api/admin/services${qs}`);
        if (!res.ok) return thunkAPI.rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        return (payload.data ?? []).map(normalizeServiceRow);
    } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected error';
        return thunkAPI.rejectWithValue(msg);
    }
});

export const approveServicesByProvider = createAsyncThunk<number, string, { rejectValue: string }>(
    'service/approveServicesByProvider',
    async (providerId, thunkAPI) => {
        try {
            if (!providerId) return thunkAPI.rejectWithValue('Missing provider id');
            const res = await adminFetch('/api/admin/services/approve-by-provider', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ providerId }),
            });
            if (!res.ok) return thunkAPI.rejectWithValue(await readError(res));
            const payload = (await res.json()) as { count?: number };
            const count = payload.count ?? 0;
            const logged = await logClientAdminActivity({
                action: 'approve',
                resource_type: 'service',
                resource_id: providerId,
                summary: `Approved ${count} service(s) for provider ${providerId}`,
            });
            if (!logged) return thunkAPI.rejectWithValue('Services approved, but failed to write admin activity log');
            return count;
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unexpected error';
            return thunkAPI.rejectWithValue(msg);
        }
    }
);

export const approveServiceById = createAsyncThunk<number, string, { rejectValue: string }>(
    'service/approveServiceById',
    async (serviceId, thunkAPI) => {
        try {
            if (!serviceId) return thunkAPI.rejectWithValue('Missing service id');
            const res = await adminFetch(`/api/admin/services/${encodeURIComponent(serviceId)}/approve`, {
                method: 'POST',
            });
            if (!res.ok) return thunkAPI.rejectWithValue(await readError(res));
            const logged = await logClientAdminActivity({
                action: 'approve',
                resource_type: 'service',
                resource_id: serviceId,
                summary: `Approved service ${serviceId}`,
            });
            if (!logged) return thunkAPI.rejectWithValue('Service approved, but failed to write admin activity log');
            return 1;
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unexpected error';
            return thunkAPI.rejectWithValue(msg);
        }
    }
);

async function decideFeature(
    serviceId: string,
    decision: 'accept' | 'reject' | 'unfeature',
    thunkAPI: { rejectWithValue: (v: string) => unknown }
): Promise<number | ReturnType<typeof thunkAPI.rejectWithValue>> {
    if (!serviceId) return thunkAPI.rejectWithValue('Missing service id');
    const res = await adminFetch(`/api/admin/services/${encodeURIComponent(serviceId)}/featured`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
    });
    if (!res.ok) return thunkAPI.rejectWithValue(await readError(res));
    return 1;
}

export const approveFeatureRequestById = createAsyncThunk<number, string, { rejectValue: string }>(
    'service/approveFeatureRequestById',
    async (serviceId, thunkAPI) => {
        try {
            const result = await decideFeature(serviceId, 'accept', thunkAPI);
            if (typeof result !== 'number') return result as never;
            const logged = await logClientAdminActivity({
                action: 'approve',
                resource_type: 'service',
                resource_id: serviceId,
                summary: `Approved featured listing request for service ${serviceId}`,
            });
            if (!logged) return thunkAPI.rejectWithValue('Feature request approved, but failed to write admin activity log');
            return result;
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unexpected error';
            return thunkAPI.rejectWithValue(msg);
        }
    }
);

export const rejectFeatureRequestById = createAsyncThunk<number, string, { rejectValue: string }>(
    'service/rejectFeatureRequestById',
    async (serviceId, thunkAPI) => {
        try {
            const result = await decideFeature(serviceId, 'reject', thunkAPI);
            if (typeof result !== 'number') return result as never;
            const logged = await logClientAdminActivity({
                action: 'reject',
                resource_type: 'service',
                resource_id: serviceId,
                summary: `Rejected featured listing request for service ${serviceId}`,
            });
            if (!logged) return thunkAPI.rejectWithValue('Feature request rejected, but failed to write admin activity log');
            return result;
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unexpected error';
            return thunkAPI.rejectWithValue(msg);
        }
    }
);

export const unfeatureServiceById = createAsyncThunk<number, string, { rejectValue: string }>(
    'service/unfeatureServiceById',
    async (serviceId, thunkAPI) => {
        try {
            const result = await decideFeature(serviceId, 'unfeature', thunkAPI);
            if (typeof result !== 'number') return result as never;
            const logged = await logClientAdminActivity({
                action: 'update',
                resource_type: 'service',
                resource_id: serviceId,
                summary: `Removed featured status from service ${serviceId}`,
            });
            if (!logged) return thunkAPI.rejectWithValue('Featured status removed, but failed to write admin activity log');
            return result;
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unexpected error';
            return thunkAPI.rejectWithValue(msg);
        }
    }
);

const approveServicesSlice = createSlice({
    name: 'approveServices',
    initialState,
    reducers: {
        resetApproveState(state) {
            state.loading = false;
            state.error = null;
            state.success = false;
            state.updatedCount = 0;
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(approveServicesByProvider.pending, (state) => {
                state.loading = true;
                state.error = null;
                state.success = false;
                state.updatedCount = 0;
            })
            .addCase(approveServicesByProvider.fulfilled, (state, action) => {
                state.loading = false;
                state.success = true;
                state.error = null;
                state.updatedCount = action.payload;
            })
            .addCase(approveServicesByProvider.rejected, (state, action) => {
                state.loading = false;
                state.success = false;
                state.error = action.payload as string;
                state.updatedCount = 0;
            });

        builder
            .addCase(approveServiceById.pending, (state) => {
                state.loading = true;
                state.error = null;
                state.success = false;
                state.updatedCount = 0;
            })
            .addCase(approveServiceById.fulfilled, (state, action) => {
                state.loading = false;
                state.success = true;
                state.error = null;
                state.updatedCount = action.payload;
            })
            .addCase(approveServiceById.rejected, (state, action) => {
                state.loading = false;
                state.success = false;
                state.error = action.payload as string;
                state.updatedCount = 0;
            });

        builder
            .addCase(approveFeatureRequestById.pending, (state) => {
                state.loading = true;
                state.error = null;
                state.success = false;
                state.updatedCount = 0;
            })
            .addCase(approveFeatureRequestById.fulfilled, (state, action) => {
                state.loading = false;
                state.success = true;
                state.error = null;
                state.updatedCount = action.payload;
            })
            .addCase(approveFeatureRequestById.rejected, (state, action) => {
                state.loading = false;
                state.success = false;
                state.error = action.payload as string;
                state.updatedCount = 0;
            })
            .addCase(rejectFeatureRequestById.pending, (state) => {
                state.loading = true;
                state.error = null;
                state.success = false;
                state.updatedCount = 0;
            })
            .addCase(rejectFeatureRequestById.fulfilled, (state, action) => {
                state.loading = false;
                state.success = true;
                state.error = null;
                state.updatedCount = action.payload;
            })
            .addCase(rejectFeatureRequestById.rejected, (state, action) => {
                state.loading = false;
                state.success = false;
                state.error = action.payload as string;
                state.updatedCount = 0;
            });

        builder
            .addCase(unfeatureServiceById.pending, (state) => {
                state.loading = true;
                state.error = null;
                state.success = false;
                state.updatedCount = 0;
            })
            .addCase(unfeatureServiceById.fulfilled, (state, action) => {
                state.loading = false;
                state.success = true;
                state.error = null;
                state.updatedCount = action.payload;
            })
            .addCase(unfeatureServiceById.rejected, (state, action) => {
                state.loading = false;
                state.success = false;
                state.error = action.payload as string;
                state.updatedCount = 0;
            });

        builder
            .addCase(fetchServices.pending, (state) => {
                if (state.services.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchServices.fulfilled, (state, action) => {
                state.loading = false;
                state.services = action.payload;
            })
            .addCase(fetchServices.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            });
    },
});

export const { resetApproveState } = approveServicesSlice.actions;
export default approveServicesSlice.reducer;
