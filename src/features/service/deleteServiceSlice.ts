import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';

interface DeleteServiceState {
    loading: boolean;
    error: string | null;
    success: boolean;
}

const initialState: DeleteServiceState = {
    loading: false,
    error: null,
    success: false,
};

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

async function archiveAction(
    serviceId: string,
    action: 'archive' | 'unarchive'
): Promise<{ ok: true } | { ok: false; error: string }> {
    const res = await adminFetch(`/api/admin/services/${encodeURIComponent(serviceId)}/archive`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
    });
    if (!res.ok) return { ok: false, error: await readError(res) };
    return { ok: true };
}

/** Soft-archive only — never hard-delete (bookings/history keep service_id). */
export const deleteService = createAsyncThunk<string, string, { rejectValue: string }>(
    'service/deleteService',
    async (serviceId, thunkAPI) => {
        try {
            const result = await archiveAction(serviceId, 'archive');
            if (!result.ok) return thunkAPI.rejectWithValue(result.error);

            const logged = await logClientAdminActivity({
                action: 'archive',
                resource_type: 'service',
                resource_id: serviceId,
                summary: `Archived service ${serviceId}`,
            });
            if (!logged) {
                return thunkAPI.rejectWithValue('Service archived, but failed to write admin activity log');
            }
            return serviceId;
        } catch (error) {
            const msg = error instanceof Error ? error.message : 'Unexpected error';
            return thunkAPI.rejectWithValue(msg);
        }
    }
);

/** Restore soft-archived service to the primary list (active + visible). */
export const unarchiveService = createAsyncThunk<string, string, { rejectValue: string }>(
    'service/unarchiveService',
    async (serviceId, thunkAPI) => {
        try {
            const result = await archiveAction(serviceId, 'unarchive');
            if (!result.ok) return thunkAPI.rejectWithValue(result.error);

            const logged = await logClientAdminActivity({
                action: 'update',
                resource_type: 'service',
                resource_id: serviceId,
                summary: `Unarchived service ${serviceId}`,
            });
            if (!logged) {
                return thunkAPI.rejectWithValue('Service unarchived, but failed to write admin activity log');
            }
            return serviceId;
        } catch (error) {
            const msg = error instanceof Error ? error.message : 'Unexpected error';
            return thunkAPI.rejectWithValue(msg);
        }
    }
);

const deleteServiceSlice = createSlice({
    name: 'deleteService',
    initialState,
    reducers: {
        resetDeleteServiceState(state) {
            state.loading = false;
            state.error = null;
            state.success = false;
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(deleteService.pending, (state) => {
                state.loading = true;
                state.error = null;
                state.success = false;
            })
            .addCase(deleteService.fulfilled, (state) => {
                state.loading = false;
                state.error = null;
                state.success = true;
            })
            .addCase(deleteService.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to archive service';
                state.success = false;
            })
            .addCase(unarchiveService.pending, (state) => {
                state.loading = true;
                state.error = null;
                state.success = false;
            })
            .addCase(unarchiveService.fulfilled, (state) => {
                state.loading = false;
                state.error = null;
                state.success = true;
            })
            .addCase(unarchiveService.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to unarchive service';
                state.success = false;
            });
    },
});

export const { resetDeleteServiceState } = deleteServiceSlice.actions;
export default deleteServiceSlice.reducer;
