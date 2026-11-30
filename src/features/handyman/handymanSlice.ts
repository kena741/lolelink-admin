import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';
import { buildChangeMetadata } from '@/lib/activity-log-changes';

export interface Handyman {
    id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phoneNumber?: string;
    userName?: string;
    userType?: string;
    category?: string;
    subCategory?: string;
    profileImage?: string;
    providerId?: string;
    fcmToken?: string;
    countryCode?: string;
    address?: string;
    active?: boolean;
    isActive?: boolean;
    createdAt?: string;
    userId?: string;
    categoryId?: string;
    subCategoryId?: string;
    slug?: string;
}

interface HandymanState {
    handymen: Handyman[];
    loading: boolean;
    error: string | null;
}

const initialState: HandymanState = {
    handymen: [],
    loading: false,
    error: null,
};

type HandymanApiRow = Record<string, unknown>;

function asString(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
}

function asBool(value: unknown): boolean | undefined {
    return typeof value === 'boolean' ? value : undefined;
}

function normalizeRow(row: HandymanApiRow): Handyman {
    return {
        id: String(row.id),
        firstName: asString(row.firstName ?? row.first_name),
        lastName: asString(row.lastName ?? row.last_name),
        email: asString(row.email),
        phoneNumber: asString(row.phoneNumber ?? row.phone_number),
        userName: asString(row.userName ?? row.user_name),
        userType: asString(row.userType ?? row.user_type),
        category: asString(row.category),
        subCategory: asString(row.subCategory ?? row.sub_category),
        profileImage: asString(row.profileImage ?? row.profile_image),
        providerId: asString(row.providerId ?? row.provider_id),
        fcmToken: asString(row.fcmToken ?? row.fcm_token),
        countryCode: asString(row.countryCode ?? row.country_code),
        address: asString(row.address),
        active: asBool(row.active),
        isActive: asBool(row.isActive ?? row.is_active),
        createdAt: asString(row.createdAt ?? row.created_at),
        userId: asString(row.userId ?? row.user_id),
        categoryId: asString(row.categoryId ?? row.category_id),
        subCategoryId: asString(row.subCategoryId ?? row.sub_category_id),
        slug: asString(row.slug),
    };
}

function toCreateBody(handymanData: Partial<Handyman>): Record<string, unknown> {
    return {
        providerId: handymanData.providerId,
        firstName: handymanData.firstName,
        lastName: handymanData.lastName,
        email: handymanData.email,
        phoneNumber: handymanData.phoneNumber,
        userName: handymanData.userName,
        userType: handymanData.userType,
        category: handymanData.category,
        subCategory: handymanData.subCategory,
        profileImage: handymanData.profileImage,
        countryCode: handymanData.countryCode,
        address: handymanData.address,
        active: handymanData.active ?? true,
        isActive: handymanData.isActive ?? true,
        slug: handymanData.slug,
        categoryId: handymanData.categoryId,
        subCategoryId: handymanData.subCategoryId,
    };
}

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchHandymen = createAsyncThunk<Handyman[], void, { rejectValue: string }>(
    'handyman/fetchHandymen',
    async (_, { rejectWithValue }) => {
        try {
            const res = await adminFetch('/api/admin/handymen?limit=500');
            if (!res.ok) return rejectWithValue(await readError(res));
            const payload = (await res.json()) as { items?: HandymanApiRow[] };
            return (payload.items ?? []).map(normalizeRow);
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to fetch handymen');
        }
    }
);

export const createHandyman = createAsyncThunk<
    Handyman,
    Partial<Handyman>,
    { rejectValue: string }
>('handyman/createHandyman', async (handymanData, { rejectWithValue }) => {
    try {
        if (!handymanData.providerId) {
            return rejectWithValue('providerId is required');
        }
        const res = await adminFetch('/api/admin/handymen', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(toCreateBody(handymanData)),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const created = normalizeRow((await res.json()) as HandymanApiRow);
        const displayName = [created.firstName, created.lastName].filter(Boolean).join(' ').trim();
        logClientAdminActivity({
            action: 'create',
            resource_type: 'handyman',
            resource_id: created.id,
            summary: `Created handyman ${displayName || created.id}`,
        });
        return created;
    } catch (e: unknown) {
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to create handyman');
    }
});

export const updateHandyman = createAsyncThunk<
    Handyman,
    { id: string } & Partial<Handyman>,
    { rejectValue: string }
>('handyman/updateHandyman', async ({ id, ...updates }, { rejectWithValue, getState }) => {
    try {
        const state = getState() as { handyman: HandymanState };
        const existing = state.handyman.handymen.find((h) => h.id === id);
        const res = await adminFetch(`/api/admin/handymen/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(toCreateBody(updates)),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const updated = normalizeRow((await res.json()) as HandymanApiRow);
        const displayName = [updated.firstName, updated.lastName].filter(Boolean).join(' ').trim();
        logClientAdminActivity({
            action: 'update',
            resource_type: 'handyman',
            resource_id: id,
            summary: `Updated handyman ${displayName || id}`,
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
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to update handyman');
    }
});

export const deleteHandyman = createAsyncThunk<string, string, { rejectValue: string }>(
    'handyman/deleteHandyman',
    async (id, { rejectWithValue, getState }) => {
        try {
            const state = getState() as { handyman: HandymanState };
            const existing = state.handyman.handymen.find((h) => h.id === id);
            const res = await adminFetch(`/api/admin/handymen/${encodeURIComponent(id)}`, {
                method: 'DELETE',
            });
            if (!res.ok) return rejectWithValue(await readError(res));
            const displayName = existing
                ? [existing.firstName, existing.lastName].filter(Boolean).join(' ').trim()
                : '';
            logClientAdminActivity({
                action: 'delete',
                resource_type: 'handyman',
                resource_id: id,
                summary: `Deleted handyman ${displayName || id}`,
            });
            return id;
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to delete handyman');
        }
    }
);

const handymanSlice = createSlice({
    name: 'handyman',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchHandymen.pending, (state) => {
                if (state.handymen.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchHandymen.fulfilled, (state, action: PayloadAction<Handyman[]>) => {
                state.loading = false;
                state.handymen = action.payload;
            })
            .addCase(fetchHandymen.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch handymen';
            })
            .addCase(createHandyman.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(createHandyman.fulfilled, (state, action: PayloadAction<Handyman>) => {
                state.loading = false;
                state.handymen.unshift(action.payload);
            })
            .addCase(createHandyman.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to create handyman';
            })
            .addCase(updateHandyman.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(updateHandyman.fulfilled, (state, action: PayloadAction<Handyman>) => {
                state.loading = false;
                const index = state.handymen.findIndex((h) => h.id === action.payload.id);
                if (index !== -1) state.handymen[index] = action.payload;
            })
            .addCase(updateHandyman.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to update handyman';
            })
            .addCase(deleteHandyman.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(deleteHandyman.fulfilled, (state, action: PayloadAction<string>) => {
                state.loading = false;
                state.handymen = state.handymen.filter((h) => h.id !== action.payload);
            })
            .addCase(deleteHandyman.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to delete handyman';
            });
    },
});

export default handymanSlice.reducer;
