import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';
import { buildChangeMetadata } from '@/lib/activity-log-changes';

export interface CountryTax {
    id: number;
    country?: string;
    name?: string;
    value?: number;
    active?: boolean;
    type?: string;
    isFix?: boolean;
    createdAt?: string;
}

interface TaxState {
    taxes: CountryTax[];
    loading: boolean;
    error: string | null;
}

const initialState: TaxState = {
    taxes: [],
    loading: false,
    error: null,
};

function normalizeRow(row: Record<string, unknown>): CountryTax {
    const parsedValue = row.value != null ? Number(row.value) : undefined;
    const type =
        (typeof row.type === 'string' && row.type) ||
        (row.isFix === true || row.is_fix === true ? 'fixed' : 'percentage');
    return {
        id: Number(row.id),
        country: typeof row.country === 'string' ? row.country : undefined,
        name: typeof row.name === 'string' ? row.name : undefined,
        value: Number.isFinite(parsedValue) ? parsedValue : undefined,
        active: row.active !== false,
        type,
        isFix: row.isFix === true || row.is_fix === true || type === 'fixed',
        createdAt:
            typeof row.createdAt === 'string'
                ? row.createdAt
                : typeof row.created_at === 'string'
                  ? row.created_at
                  : undefined,
    };
}

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchTaxes = createAsyncThunk<CountryTax[], void, { rejectValue: string }>(
    'tax/fetchTaxes',
    async (_, { rejectWithValue }) => {
        try {
            const res = await adminFetch('/api/admin/finance/taxes');
            if (!res.ok) return rejectWithValue(await readError(res));
            const payload = (await res.json()) as { data?: Record<string, unknown>[] };
            return (payload.data ?? []).map(normalizeRow);
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to fetch taxes');
        }
    }
);

export const createTax = createAsyncThunk<
    CountryTax,
    { country?: string; name?: string; value?: number; active?: boolean; type?: string },
    { rejectValue: string }
>('tax/createTax', async (taxData, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/finance/taxes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                country: taxData.country,
                name: taxData.name,
                value: taxData.value ?? 0,
                active: taxData.active ?? false,
                type: taxData.type || 'percentage',
                isFix: taxData.type === 'fixed',
            }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const created = normalizeRow(payload.data ?? {});
        logClientAdminActivity({
            action: 'create',
            resource_type: 'tax',
            resource_id: String(created.id),
            summary: `Created tax ${created.name || created.country || created.id}`,
        });
        return created;
    } catch (e: unknown) {
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to create tax');
    }
});

export const updateTax = createAsyncThunk<
    CountryTax,
    { id: number; country?: string; name?: string; value?: number; active?: boolean; type?: string },
    { rejectValue: string }
>('tax/updateTax', async ({ id, ...updates }, { rejectWithValue, getState }) => {
    try {
        const existing = (getState() as { tax: TaxState }).tax.taxes.find((t) => t.id === id);
        const res = await adminFetch(`/api/admin/finance/taxes/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...updates,
                ...(updates.type != null ? { isFix: updates.type === 'fixed' } : {}),
            }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const updated = normalizeRow(payload.data ?? { id });
        logClientAdminActivity({
            action: 'update',
            resource_type: 'tax',
            resource_id: String(id),
            summary: `Updated tax ${updated.name || updated.country || id}`,
            metadata: existing
                ? buildChangeMetadata(
                      existing as unknown as Record<string, unknown>,
                      updated as unknown as Record<string, unknown>,
                      Object.keys(updates)
                  )
                : undefined,
        });
        return updated;
    } catch (e: unknown) {
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to update tax');
    }
});

export const deleteTax = createAsyncThunk<number, number, { rejectValue: string }>(
    'tax/deleteTax',
    async (id, { rejectWithValue, getState }) => {
        try {
            const existing = (getState() as { tax: TaxState }).tax.taxes.find((t) => t.id === id);
            const res = await adminFetch(`/api/admin/finance/taxes/${id}`, { method: 'DELETE' });
            if (!res.ok) return rejectWithValue(await readError(res));
            logClientAdminActivity({
                action: 'delete',
                resource_type: 'tax',
                resource_id: String(id),
                summary: `Deleted tax ${existing?.name || existing?.country || id}`,
            });
            return id;
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to delete tax');
        }
    }
);

const taxSlice = createSlice({
    name: 'tax',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchTaxes.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchTaxes.fulfilled, (state, action: PayloadAction<CountryTax[]>) => {
                state.loading = false;
                state.taxes = action.payload;
            })
            .addCase(fetchTaxes.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch taxes';
            })
            .addCase(createTax.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(createTax.fulfilled, (state, action: PayloadAction<CountryTax>) => {
                state.loading = false;
                state.taxes.unshift(action.payload);
            })
            .addCase(createTax.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to create tax';
            })
            .addCase(updateTax.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(updateTax.fulfilled, (state, action: PayloadAction<CountryTax>) => {
                state.loading = false;
                const index = state.taxes.findIndex((t) => t.id === action.payload.id);
                if (index !== -1) state.taxes[index] = action.payload;
            })
            .addCase(updateTax.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to update tax';
            })
            .addCase(deleteTax.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(deleteTax.fulfilled, (state, action: PayloadAction<number>) => {
                state.loading = false;
                state.taxes = state.taxes.filter((t) => t.id !== action.payload);
            })
            .addCase(deleteTax.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to delete tax';
            });
    },
});

export default taxSlice.reducer;
