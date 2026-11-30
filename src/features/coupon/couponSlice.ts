import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';
import { buildChangeMetadata } from '@/lib/activity-log-changes';

export interface Coupon {
    id: number;
    title?: string;
    code?: string;
    amount?: number;
    minAmount?: number;
    active?: boolean;
    isPrivate?: boolean;
    isFix?: boolean;
    expiredAt?: string;
    createdAt?: string;
}

interface CouponState {
    coupons: Coupon[];
    loading: boolean;
    error: string | null;
}

const initialState: CouponState = {
    coupons: [],
    loading: false,
    error: null,
};

function normalizeRow(row: Record<string, unknown>): Coupon {
    const amount = row.amount != null ? Number(row.amount) : undefined;
    const minAmount = row.minAmount ?? row.min_amount;
    return {
        id: Number(row.id),
        title: typeof row.title === 'string' ? row.title : undefined,
        code: typeof row.code === 'string' ? row.code : undefined,
        amount: Number.isFinite(amount) ? amount : undefined,
        minAmount: minAmount != null ? Number(minAmount) : undefined,
        active: row.active !== false,
        isPrivate: row.isPrivate === true || row.is_private === true,
        isFix: row.isFix === true || row.is_fix === true,
        expiredAt:
            typeof row.expiredAt === 'string'
                ? row.expiredAt
                : typeof row.expired_at === 'string'
                  ? row.expired_at
                  : undefined,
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

export const fetchCoupons = createAsyncThunk<Coupon[], void, { rejectValue: string }>(
    'coupon/fetchCoupons',
    async (_, { rejectWithValue }) => {
        try {
            const res = await adminFetch('/api/admin/coupons');
            if (!res.ok) return rejectWithValue(await readError(res));
            const payload = (await res.json()) as { data?: Record<string, unknown>[] };
            return (payload.data ?? []).map(normalizeRow);
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to fetch coupons');
        }
    }
);

export const createCoupon = createAsyncThunk<
    Coupon,
    {
        title: string;
        code: string;
        amount?: number;
        minAmount?: number;
        active?: boolean;
        isPrivate?: boolean;
        isFix?: boolean;
        expiredAt?: string;
    },
    { rejectValue: string }
>('coupon/createCoupon', async (couponData, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/coupons', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: couponData.title,
                code: couponData.code,
                amount: couponData.amount ?? 0,
                minAmount: couponData.minAmount,
                active: couponData.active ?? true,
                isPrivate: couponData.isPrivate ?? false,
                isFix: couponData.isFix ?? false,
                expiredAt: couponData.expiredAt || null,
            }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const created = normalizeRow(payload.data ?? {});
        logClientAdminActivity({
            action: 'create',
            resource_type: 'coupon',
            resource_id: String(created.id),
            summary: `Created coupon ${created.code || created.title || created.id}`,
        });
        return created;
    } catch (e: unknown) {
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to create coupon');
    }
});

export const updateCoupon = createAsyncThunk<
    Coupon,
    {
        id: number;
        title?: string;
        code?: string;
        amount?: number;
        minAmount?: number;
        active?: boolean;
        isPrivate?: boolean;
        isFix?: boolean;
        expiredAt?: string;
    },
    { rejectValue: string }
>('coupon/updateCoupon', async ({ id, ...updates }, { rejectWithValue, getState }) => {
    try {
        const existing = (getState() as { coupon: CouponState }).coupon.coupons.find((c) => c.id === id);
        const res = await adminFetch(`/api/admin/coupons/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updates),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const updated = normalizeRow(payload.data ?? { id });
        logClientAdminActivity({
            action: 'update',
            resource_type: 'coupon',
            resource_id: String(id),
            summary: `Updated coupon ${updated.code || updated.title || id}`,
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
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to update coupon');
    }
});

export const deleteCoupon = createAsyncThunk<number, number, { rejectValue: string }>(
    'coupon/deleteCoupon',
    async (id, { rejectWithValue, getState }) => {
        try {
            const existing = (getState() as { coupon: CouponState }).coupon.coupons.find((c) => c.id === id);
            const res = await adminFetch(`/api/admin/coupons/${id}`, { method: 'DELETE' });
            if (!res.ok) return rejectWithValue(await readError(res));
            logClientAdminActivity({
                action: 'delete',
                resource_type: 'coupon',
                resource_id: String(id),
                summary: `Deleted coupon ${existing?.code || existing?.title || id}`,
            });
            return id;
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to delete coupon');
        }
    }
);

const couponSlice = createSlice({
    name: 'coupon',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchCoupons.pending, (state) => {
                if (state.coupons.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchCoupons.fulfilled, (state, action) => {
                state.loading = false;
                state.coupons = action.payload;
            })
            .addCase(fetchCoupons.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload || 'Failed to fetch coupons';
            })
            .addCase(createCoupon.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(createCoupon.fulfilled, (state, action) => {
                state.loading = false;
                state.coupons.unshift(action.payload);
            })
            .addCase(createCoupon.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload || 'Failed to create coupon';
            })
            .addCase(updateCoupon.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(updateCoupon.fulfilled, (state, action) => {
                state.loading = false;
                const index = state.coupons.findIndex((coupon) => coupon.id === action.payload.id);
                if (index !== -1) state.coupons[index] = action.payload;
            })
            .addCase(updateCoupon.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload || 'Failed to update coupon';
            })
            .addCase(deleteCoupon.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(deleteCoupon.fulfilled, (state, action) => {
                state.loading = false;
                state.coupons = state.coupons.filter((coupon) => coupon.id !== action.payload);
            })
            .addCase(deleteCoupon.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload || 'Failed to delete coupon';
            });
    },
});

export default couponSlice.reducer;
