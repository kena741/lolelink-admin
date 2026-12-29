export type AdminDocumentCategory = 'agreement' | 'policy' | 'other';

export interface AdminDocument {
    id: string;
    title: string;
    category: AdminDocumentCategory;
    storage_path: string;
    file_name: string;
    mime_type: string;
    uploaded_by: string | null;
    created_at: string;
    updated_at: string;
    preview_url?: string | null;
}

export interface DocumentDelivery {
    id: string;
    document_id: string;
    recipient_type: string;
    recipient_id: string;
    delivery_type: string;
    status: string;
    signed_document_url: string | null;
    rejection_reason: string | null;
    sent_by: string | null;
    sent_at: string;
    acknowledged_at: string | null;
    responded_at: string | null;
    document_title?: string | null;
    document_category?: string | null;
    file_name?: string | null;
}

export const ADMIN_DOCUMENT_CATEGORY_LABELS: Record<AdminDocumentCategory, string> = {
    agreement: 'Agreement',
    policy: 'Policy',
    other: 'Other',
};

function readString(row: Record<string, unknown>, ...keys: string[]): string | null {
    for (const key of keys) {
        const value = row[key];
        if (typeof value === 'string') return value;
    }
    return null;
}

function requiredString(row: Record<string, unknown>, label: string, ...keys: string[]): string {
    const value = readString(row, ...keys);
    if (value === null) throw new Error(`Invalid document response: missing ${label}`);
    return value;
}

export function normalizeAdminDocument(row: Record<string, unknown>): AdminDocument {
    const category = requiredString(row, 'category', 'category');
    if (category !== 'agreement' && category !== 'policy' && category !== 'other') {
        throw new Error('Invalid document response: unsupported category');
    }

    return {
        id: requiredString(row, 'id', 'id'),
        title: requiredString(row, 'title', 'title'),
        category,
        storage_path: requiredString(row, 'storage path', 'storagePath', 'storage_path'),
        file_name: requiredString(row, 'file name', 'fileName', 'file_name'),
        mime_type: requiredString(row, 'mime type', 'mimeType', 'mime_type'),
        uploaded_by: readString(row, 'uploadedBy', 'uploaded_by'),
        created_at: requiredString(row, 'created date', 'createdAt', 'created_at'),
        updated_at: requiredString(row, 'updated date', 'updatedAt', 'updated_at'),
        preview_url: readString(row, 'previewUrl', 'preview_url'),
    };
}

export function normalizeDocumentDelivery(row: Record<string, unknown>): DocumentDelivery {
    return {
        id: requiredString(row, 'id', 'id'),
        document_id: requiredString(row, 'document id', 'documentId', 'document_id'),
        recipient_type: requiredString(row, 'recipient type', 'recipientType', 'recipient_type'),
        recipient_id: requiredString(row, 'recipient id', 'recipientId', 'recipient_id'),
        delivery_type: readString(row, 'deliveryType', 'delivery_type') ?? 'keep_digital',
        status: readString(row, 'status') ?? 'sent',
        signed_document_url: readString(row, 'signedDocumentUrl', 'signed_document_url'),
        rejection_reason: readString(row, 'rejectionReason', 'rejection_reason'),
        sent_by: readString(row, 'sentBy', 'sent_by'),
        sent_at: requiredString(row, 'sent date', 'sentAt', 'sent_at'),
        acknowledged_at: readString(row, 'acknowledgedAt', 'acknowledged_at'),
        responded_at: readString(row, 'respondedAt', 'responded_at'),
        document_title: readString(row, 'documentTitle', 'document_title'),
        document_category: readString(row, 'documentCategory', 'document_category'),
        file_name: readString(row, 'fileName', 'file_name'),
    };
}
