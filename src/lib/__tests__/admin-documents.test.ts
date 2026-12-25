import { describe, expect, it } from 'vitest';
import {
    normalizeAdminDocument,
    normalizeDocumentDelivery,
} from '@/lib/admin-documents/types';

describe('admin document API response normalization', () => {
    it('maps staging camelCase document fields to the admin document shape', () => {
        expect(
            normalizeAdminDocument({
                id: 'doc-1',
                title: 'Provider agreement',
                category: 'agreement',
                storagePath: 'internal-documents/agreement.pdf',
                fileName: 'agreement.pdf',
                mimeType: 'application/pdf',
                uploadedBy: 'admin-1',
                previewUrl: 'https://storage.example/agreement.pdf',
                createdAt: '2026-12-24T09:00:00Z',
                updatedAt: '2026-12-24T09:00:00Z',
            })
        ).toEqual({
            id: 'doc-1',
            title: 'Provider agreement',
            category: 'agreement',
            storage_path: 'internal-documents/agreement.pdf',
            file_name: 'agreement.pdf',
            mime_type: 'application/pdf',
            uploaded_by: 'admin-1',
            preview_url: 'https://storage.example/agreement.pdf',
            created_at: '2026-12-24T09:00:00Z',
            updated_at: '2026-12-24T09:00:00Z',
        });
    });

    it('maps staging camelCase provider delivery fields', () => {
        expect(
            normalizeDocumentDelivery({
                id: 'delivery-1',
                documentId: 'doc-1',
                recipientType: 'provider',
                recipientId: 'provider-1',
                deliveryType: 'signature_required',
                status: 'signed_uploaded',
                signedDocumentUrl: 'https://storage.example/signed-agreement.pdf',
                sentBy: 'admin-1',
                sentAt: '2026-12-24T09:00:00Z',
                acknowledgedAt: null,
                documentTitle: 'Provider agreement',
                documentCategory: 'agreement',
                fileName: 'agreement.pdf',
            })
        ).toMatchObject({
            document_id: 'doc-1',
            recipient_type: 'provider',
            recipient_id: 'provider-1',
            delivery_type: 'signature_required',
            status: 'signed_uploaded',
            signed_document_url: 'https://storage.example/signed-agreement.pdf',
            sent_by: 'admin-1',
            acknowledged_at: null,
            document_title: 'Provider agreement',
            file_name: 'agreement.pdf',
        });
    });

    it('rejects malformed document records instead of displaying empty fields', () => {
        expect(() => normalizeAdminDocument({ id: 'doc-1' })).toThrow(
            'Invalid document response: missing category'
        );
    });
});
