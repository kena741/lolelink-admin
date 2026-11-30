import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';
import { buildChangeMetadata } from '@/lib/activity-log-changes';

export interface Category {
    id: string;
    categoryName: string;
    image?: string;
    active: boolean;
    description?: string;
}

interface CategoryState {
    categories: Category[];
    loading: boolean;
    error: string | null;
}

const initialState: CategoryState = {
    categories: [],
    loading: false,
    error: null,
};

function normalizeRow(row: Record<string, unknown>): Category {
    return {
        id: String(row.id),
        categoryName: String(row.categoryName ?? row.category_name ?? ''),
        image: typeof row.image === 'string' ? row.image : undefined,
        active: row.active !== false,
        description: typeof row.description === 'string' ? row.description : undefined,
    };
}

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchCategories = createAsyncThunk<Category[], void, { rejectValue: string }>(
    'category/fetchCategories',
    async (_, { rejectWithValue }) => {
        try {
            const res = await adminFetch('/api/admin/categories');
            if (!res.ok) return rejectWithValue(await readError(res));
            const payload = (await res.json()) as { data?: Record<string, unknown>[] };
            return (payload.data ?? []).map(normalizeRow);
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to fetch categories');
        }
    }
);

export const createCategory = createAsyncThunk<
    Category,
    { categoryName: string; image?: string; active?: boolean; description?: string },
    { rejectValue: string }
>('category/createCategory', async (body, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/categories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const created = normalizeRow(payload.data ?? {});
        logClientAdminActivity({
            action: 'create',
            resource_type: 'settings',
            resource_id: created.id,
            summary: `Created category ${created.categoryName}`,
        });
        return created;
    } catch (e: unknown) {
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to create category');
    }
});

export const updateCategory = createAsyncThunk<
    Category,
    { id: string; categoryName?: string; image?: string; active?: boolean; description?: string },
    { rejectValue: string }
>('category/updateCategory', async ({ id, ...updates }, { rejectWithValue, getState }) => {
    try {
        const existing = (getState() as { category: CategoryState }).category.categories.find(
            (c) => c.id === id
        );
        const res = await adminFetch(`/api/admin/categories/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updates),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const updated = normalizeRow(payload.data ?? { id });
        logClientAdminActivity({
            action: 'update',
            resource_type: 'settings',
            resource_id: id,
            summary: `Updated category ${updated.categoryName ?? id}`,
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
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to update category');
    }
});

export const deleteCategory = createAsyncThunk<string, string, { rejectValue: string }>(
    'category/deleteCategory',
    async (id, { rejectWithValue }) => {
        try {
            const res = await adminFetch(`/api/admin/categories/${encodeURIComponent(id)}`, {
                method: 'DELETE',
            });
            if (!res.ok) return rejectWithValue(await readError(res));
            logClientAdminActivity({
                action: 'delete',
                resource_type: 'settings',
                resource_id: id,
                summary: `Deleted category ${id}`,
            });
            return id;
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to delete category');
        }
    }
);

const categorySlice = createSlice({
    name: 'category',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchCategories.pending, (state) => {
                if (state.categories.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchCategories.fulfilled, (state, action: PayloadAction<Category[]>) => {
                state.loading = false;
                state.categories = action.payload;
            })
            .addCase(fetchCategories.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch categories';
            })
            .addCase(createCategory.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(createCategory.fulfilled, (state, action: PayloadAction<Category>) => {
                state.loading = false;
                state.categories.push(action.payload);
            })
            .addCase(createCategory.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to create category';
            })
            .addCase(updateCategory.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(updateCategory.fulfilled, (state, action: PayloadAction<Category>) => {
                state.loading = false;
                const index = state.categories.findIndex((cat) => cat.id === action.payload.id);
                if (index !== -1) state.categories[index] = action.payload;
            })
            .addCase(updateCategory.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to update category';
            })
            .addCase(deleteCategory.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(deleteCategory.fulfilled, (state, action: PayloadAction<string>) => {
                state.loading = false;
                state.categories = state.categories.filter((cat) => cat.id !== action.payload);
            })
            .addCase(deleteCategory.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to delete category';
            });
    },
});

export default categorySlice.reducer;
