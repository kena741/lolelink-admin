import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';
import { buildChangeMetadata } from '@/lib/activity-log-changes';

export interface SubCategory {
    id: string;
    subCategoryName: string;
    categoryId: string;
    categoryName?: string;
    isFree: boolean;
}

interface SubCategoryState {
    subCategories: SubCategory[];
    loading: boolean;
    error: string | null;
    documentIdsBySubCategoryId: Record<string, string[]>;
}

const initialState: SubCategoryState = {
    subCategories: [],
    loading: false,
    error: null,
    documentIdsBySubCategoryId: {},
};

function normalizeRow(row: Record<string, unknown>): SubCategory {
    const docs = row.documentIds ?? row.document_ids;
    return {
        id: String(row.id),
        subCategoryName: String(row.subCategoryName ?? row.sub_category_name ?? ''),
        categoryId: String(row.categoryId ?? row.category_id ?? ''),
        categoryName:
            typeof row.categoryName === 'string'
                ? row.categoryName
                : typeof row.category_name === 'string'
                  ? row.category_name
                  : undefined,
        isFree: row.isFree === true || row.is_free === true,
    };
}

function documentIdsFromRow(row: Record<string, unknown>): string[] {
    const docs = row.documentIds ?? row.document_ids;
    if (!Array.isArray(docs)) return [];
    return docs.map((id) => String(id));
}

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchSubCategories = createAsyncThunk<SubCategory[], void, { rejectValue: string }>(
    'subcategory/fetchSubCategories',
    async (_, { rejectWithValue }) => {
        try {
            const res = await adminFetch('/api/admin/subcategories');
            if (!res.ok) return rejectWithValue(await readError(res));
            const payload = (await res.json()) as { data?: Record<string, unknown>[] };
            return (payload.data ?? []).map(normalizeRow);
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to fetch subcategories');
        }
    }
);

export const fetchSubCategoryDocumentIds = createAsyncThunk<
    string[],
    string,
    { rejectValue: string }
>('subcategory/fetchSubCategoryDocumentIds', async (subCategoryId, { rejectWithValue, getState }) => {
    try {
        const cached = (getState() as { subcategory: SubCategoryState }).subcategory
            .documentIdsBySubCategoryId[subCategoryId];
        if (cached) return cached;
        const res = await adminFetch('/api/admin/subcategories');
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        const row = (payload.data ?? []).find((item) => String(item.id) === subCategoryId);
        return row ? documentIdsFromRow(row) : [];
    } catch (e: unknown) {
        return rejectWithValue(
            e instanceof Error ? e.message : 'Failed to fetch subcategory documents'
        );
    }
});

export const fetchAllSubCategoryDocumentIds = createAsyncThunk<
    Record<string, string[]>,
    void,
    { rejectValue: string }
>('subcategory/fetchAllSubCategoryDocumentIds', async (_, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/subcategories/document-map');
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as Record<string, string[]>;
        return payload ?? {};
    } catch (e: unknown) {
        return rejectWithValue(
            e instanceof Error ? e.message : 'Failed to fetch subcategory documents'
        );
    }
});

export const createSubCategory = createAsyncThunk<
    SubCategory,
    { subCategoryName: string; categoryId: string; isFree?: boolean; documentIds?: string[] },
    { rejectValue: string }
>('subcategory/createSubCategory', async (body, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/subcategories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                subCategoryName: body.subCategoryName,
                categoryId: body.categoryId,
                isFree: body.isFree === true,
                documentIds: body.documentIds ?? [],
            }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const created = normalizeRow(payload.data ?? {});
        logClientAdminActivity({
            action: 'create',
            resource_type: 'settings',
            resource_id: created.id,
            summary: `Created subcategory ${created.subCategoryName}`,
            metadata: {
                isFree: created.isFree,
                ...(body.documentIds?.length ? { documentIds: body.documentIds } : {}),
            },
        });
        return created;
    } catch (e: unknown) {
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to create subcategory');
    }
});

export const updateSubCategory = createAsyncThunk<
    SubCategory,
    {
        id: string;
        subCategoryName?: string;
        categoryId?: string;
        isFree?: boolean;
        documentIds?: string[];
    },
    { rejectValue: string }
>('subcategory/updateSubCategory', async ({ id, documentIds, ...updates }, { rejectWithValue, getState }) => {
    try {
        const existing = (getState() as { subcategory: SubCategoryState }).subcategory.subCategories.find(
            (s) => s.id === id
        );
        const body: Record<string, unknown> = { ...updates };
        if (documentIds !== undefined) body.documentIds = documentIds;
        const res = await adminFetch(`/api/admin/subcategories/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        const updated = normalizeRow(payload.data ?? { id });
        const metadata = existing
            ? buildChangeMetadata(
                  existing as unknown as Record<string, unknown>,
                  updated as unknown as Record<string, unknown>,
                  Object.keys(updates)
              )
            : {};
        if (documentIds !== undefined) {
            (metadata as Record<string, unknown>).documentIds = { before: null, after: documentIds };
        }
        logClientAdminActivity({
            action: 'update',
            resource_type: 'settings',
            resource_id: id,
            summary: `Updated subcategory ${updated.subCategoryName ?? id}`,
            metadata,
        });
        return updated;
    } catch (e: unknown) {
        return rejectWithValue(e instanceof Error ? e.message : 'Failed to update subcategory');
    }
});

export const deleteSubCategory = createAsyncThunk<string, string, { rejectValue: string }>(
    'subcategory/deleteSubCategory',
    async (id, { rejectWithValue, getState }) => {
        try {
            const existing = (getState() as { subcategory: SubCategoryState }).subcategory.subCategories.find(
                (s) => s.id === id
            );
            const res = await adminFetch(`/api/admin/subcategories/${encodeURIComponent(id)}`, {
                method: 'DELETE',
            });
            if (!res.ok) return rejectWithValue(await readError(res));
            logClientAdminActivity({
                action: 'delete',
                resource_type: 'settings',
                resource_id: id,
                summary: `Deleted subcategory ${existing?.subCategoryName || id}`,
            });
            return id;
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : 'Failed to delete subcategory');
        }
    }
);

const subcategorySlice = createSlice({
    name: 'subcategory',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchSubCategories.pending, (state) => {
                if (state.subCategories.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchSubCategories.fulfilled, (state, action: PayloadAction<SubCategory[]>) => {
                state.loading = false;
                state.subCategories = action.payload;
            })
            .addCase(fetchSubCategories.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch subcategories';
            })
            .addCase(createSubCategory.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(createSubCategory.fulfilled, (state, action: PayloadAction<SubCategory>) => {
                state.loading = false;
                state.subCategories.push(action.payload);
            })
            .addCase(createSubCategory.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to create subcategory';
            })
            .addCase(updateSubCategory.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(updateSubCategory.fulfilled, (state, action: PayloadAction<SubCategory>) => {
                state.loading = false;
                const index = state.subCategories.findIndex((sub) => sub.id === action.payload.id);
                if (index !== -1) state.subCategories[index] = action.payload;
            })
            .addCase(updateSubCategory.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to update subcategory';
            })
            .addCase(deleteSubCategory.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(deleteSubCategory.fulfilled, (state, action: PayloadAction<string>) => {
                state.loading = false;
                state.subCategories = state.subCategories.filter((sub) => sub.id !== action.payload);
            })
            .addCase(deleteSubCategory.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to delete subcategory';
            })
            .addCase(fetchSubCategoryDocumentIds.fulfilled, (state, action) => {
                state.documentIdsBySubCategoryId[action.meta.arg] = action.payload;
            })
            .addCase(fetchAllSubCategoryDocumentIds.fulfilled, (state, action) => {
                state.documentIdsBySubCategoryId = {
                    ...state.documentIdsBySubCategoryId,
                    ...action.payload,
                };
            });
    },
});

export default subcategorySlice.reducer;
