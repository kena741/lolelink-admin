import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';

export interface VerifyDocument {
    id: string;
    providerId: string;
    providerName?: string;
    providerEmail?: string;
    documentId?: string;
    documentName?: string;
    documentImage?: string;
    isVerify: boolean | null;
    createdAt?: string;
    subCategoryName?: string;
}

interface VerifyDocumentState {
    documents: VerifyDocument[];
    loading: boolean;
    error: string | null;
}

const initialState: VerifyDocumentState = {
    documents: [],
    loading: false,
    error: null,
};

function normalizeRow(row: Record<string, unknown>): VerifyDocument {
    const isVerifyRaw = row.isVerify ?? row.is_verify;
    return {
        id: String(row.id),
        providerId: String(row.providerId ?? row.provider_id ?? ''),
        providerName:
            typeof row.providerName === 'string'
                ? row.providerName
                : typeof row.provider_name === 'string'
                  ? row.provider_name
                  : undefined,
        providerEmail:
            typeof row.providerEmail === 'string'
                ? row.providerEmail
                : typeof row.provider_email === 'string'
                  ? row.provider_email
                  : undefined,
        documentId:
            typeof row.documentId === 'string'
                ? row.documentId
                : typeof row.document_id === 'string'
                  ? row.document_id
                  : undefined,
        documentName:
            typeof row.documentName === 'string'
                ? row.documentName
                : typeof row.document_name === 'string'
                  ? row.document_name
                  : undefined,
        documentImage:
            typeof row.documentImage === 'string'
                ? row.documentImage
                : typeof row.document_image === 'string'
                  ? row.document_image
                  : undefined,
        isVerify: typeof isVerifyRaw === 'boolean' ? isVerifyRaw : null,
        createdAt:
            typeof row.createdAt === 'string'
                ? row.createdAt
                : typeof row.created_at === 'string'
                  ? row.created_at
                  : undefined,
        subCategoryName:
            typeof row.subCategoryName === 'string'
                ? row.subCategoryName
                : typeof row.sub_category_name === 'string'
                  ? row.sub_category_name
                  : undefined,
    };
}

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchVerifyDocuments = createAsyncThunk<
    VerifyDocument[],
    void,
    { rejectValue: string }
>('verifyDocuments/fetchVerifyDocuments', async (_, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/verify-documents');
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        return (payload.data ?? []).map(normalizeRow);
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to fetch verify documents';
        return rejectWithValue(msg);
    }
});

export const verifyDocument = createAsyncThunk<
    VerifyDocument,
    string,
    { rejectValue: string }
>('verifyDocuments/verifyDocument', async (id, { rejectWithValue }) => {
    try {
        const res = await adminFetch(`/api/admin/verify-documents/${encodeURIComponent(id)}/approve`, {
            method: 'POST',
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        if (!payload.data) return rejectWithValue('Document not found');
        const normalized = normalizeRow(payload.data);
        logClientAdminActivity({
            action: 'verify',
            resource_type: 'document',
            resource_id: id,
            summary: `Verified provider document ${id}`,
            metadata: { provider_id: normalized.providerId },
        });
        return normalized;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to verify document';
        return rejectWithValue(msg);
    }
});

export const rejectDocument = createAsyncThunk<
    VerifyDocument,
    { id: string; rejectionReason: string; providerName?: string; documentName?: string },
    { rejectValue: string }
>('verifyDocuments/rejectDocument', async ({ id, rejectionReason, providerName, documentName }, { rejectWithValue }) => {
    try {
        const trimmedReason = rejectionReason.trim();
        if (!trimmedReason) return rejectWithValue('Rejection reason is required');

        const res = await adminFetch(`/api/admin/verify-documents/${encodeURIComponent(id)}/reject`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id,
                rejectionReason: trimmedReason,
                providerName: providerName ?? null,
                documentName: documentName ?? null,
            }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        if (!payload.data) return rejectWithValue('Document not found');
        const normalized = normalizeRow(payload.data);

        logClientAdminActivity({
            action: 'reject',
            resource_type: 'document',
            resource_id: id,
            summary: `Rejected provider document ${id}`,
            metadata: {
                provider_id: normalized.providerId,
                rejection_reason: trimmedReason,
            },
        });

        return normalized;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to reject document';
        return rejectWithValue(msg);
    }
});

export const approveAllDocuments = createAsyncThunk<
    VerifyDocument[],
    string,
    { rejectValue: string }
>('verifyDocuments/approveAllDocuments', async (providerId, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/verify-documents/approve-all-pending', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ providerId }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        const rows = (payload.data ?? []).map(normalizeRow);
        logClientAdminActivity({
            action: 'verify',
            resource_type: 'document',
            resource_id: providerId,
            summary: `Approved all pending documents for provider ${providerId}`,
            metadata: { count: rows.length },
        });
        return rows;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to approve all documents';
        return rejectWithValue(msg);
    }
});

export const reapproveAllRejectedDocuments = createAsyncThunk<
    VerifyDocument[],
    string,
    { rejectValue: string }
>('verifyDocuments/reapproveAllRejectedDocuments', async (providerId, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/verify-documents/reapprove-all-rejected', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ providerId }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        const rows = (payload.data ?? []).map(normalizeRow);
        logClientAdminActivity({
            action: 'verify',
            resource_type: 'document',
            resource_id: providerId,
            summary: `Re-approved rejected documents for provider ${providerId}`,
            metadata: { count: rows.length },
        });
        return rows;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Failed to re-approve rejected documents';
        return rejectWithValue(msg);
    }
});

// ponytail: module map for optimistic rollback; per-request map if concurrent edits collide
const optimisticPrevIsVerify: Record<string, boolean | null> = {};

function setDocVerifyOptimistic(
    state: VerifyDocumentState,
    id: string,
    next: boolean | null
) {
    const index = state.documents.findIndex((doc) => doc.id === id);
    if (index === -1) return;
    if (!(id in optimisticPrevIsVerify)) {
        optimisticPrevIsVerify[id] = state.documents[index].isVerify;
    }
    state.documents[index].isVerify = next;
}

function revertDocVerifyOptimistic(state: VerifyDocumentState, id: string) {
    if (!(id in optimisticPrevIsVerify)) return;
    const index = state.documents.findIndex((doc) => doc.id === id);
    if (index !== -1) state.documents[index].isVerify = optimisticPrevIsVerify[id];
    delete optimisticPrevIsVerify[id];
}

function clearDocVerifyOptimistic(id: string) {
    delete optimisticPrevIsVerify[id];
}

const verifyDocumentsSlice = createSlice({
    name: 'verifyDocuments',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchVerifyDocuments.pending, (state) => {
                if (state.documents.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchVerifyDocuments.fulfilled, (state, action: PayloadAction<VerifyDocument[]>) => {
                state.loading = false;
                state.documents = action.payload;
            })
            .addCase(fetchVerifyDocuments.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch verify documents';
            })
            .addCase(verifyDocument.pending, (state, action) => {
                setDocVerifyOptimistic(state, action.meta.arg, true);
            })
            .addCase(verifyDocument.fulfilled, (state, action) => {
                clearDocVerifyOptimistic(action.payload.id);
                const index = state.documents.findIndex((doc) => doc.id === action.payload.id);
                if (index !== -1) state.documents[index] = action.payload;
            })
            .addCase(verifyDocument.rejected, (state, action) => {
                revertDocVerifyOptimistic(state, action.meta.arg);
                state.error = (action.payload as string) || 'Failed to verify document';
            })
            .addCase(rejectDocument.pending, (state, action) => {
                setDocVerifyOptimistic(state, action.meta.arg.id, false);
            })
            .addCase(rejectDocument.fulfilled, (state, action) => {
                clearDocVerifyOptimistic(action.payload.id);
                const index = state.documents.findIndex((doc) => doc.id === action.payload.id);
                if (index !== -1) state.documents[index] = action.payload;
            })
            .addCase(rejectDocument.rejected, (state, action) => {
                revertDocVerifyOptimistic(state, action.meta.arg.id);
                state.error = (action.payload as string) || 'Failed to reject document';
            })
            .addCase(approveAllDocuments.fulfilled, (state, action) => {
                const byId = new Map(action.payload.map((d) => [d.id, d]));
                state.documents = state.documents.map((d) => byId.get(d.id) ?? d);
            })
            .addCase(approveAllDocuments.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to approve all documents';
            })
            .addCase(reapproveAllRejectedDocuments.fulfilled, (state, action) => {
                const byId = new Map(action.payload.map((d) => [d.id, d]));
                state.documents = state.documents.map((d) => byId.get(d.id) ?? d);
            })
            .addCase(reapproveAllRejectedDocuments.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to re-approve rejected documents';
            });
    },
});

export default verifyDocumentsSlice.reducer;
