'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ArrowRight, FileText, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { AdminDropdownSelect } from '@/components/admin/AdminDropdownSelect';
import { adminFetch } from '@/lib/admin-api';
import {
    ADMIN_DOCUMENT_CATEGORY_LABELS,
    type AdminDocument,
    type DocumentDelivery,
    normalizeAdminDocument,
    normalizeDocumentDelivery,
} from '@/lib/admin-documents/types';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';

interface ProviderSharedDocumentsProps {
    providerId: string;
}

function formatDateTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

export function ProviderSharedDocuments({ providerId }: ProviderSharedDocumentsProps) {
    const { can, canWriteDocuments } = useAdminPermissions();
    const canView = can('providers:read');
    const canManage = can('providers:write');
    const canReadLibrary = can('documents:read');
    const [documents, setDocuments] = useState<AdminDocument[]>([]);
    const [deliveries, setDeliveries] = useState<DocumentDelivery[]>([]);
    const [selectedDocumentId, setSelectedDocumentId] = useState('');
    const [deliveryTypeOverride, setDeliveryTypeOverride] = useState('');
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const selectedDocument = documents.find((document) => document.id === selectedDocumentId);
    const defaultDeliveryType =
        selectedDocument?.category === 'agreement' ? 'signature_required' : 'keep_digital';
    const deliveryType = deliveryTypeOverride || defaultDeliveryType;

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const calls: Promise<Response>[] = [
                adminFetch(`/api/admin/providers/${encodeURIComponent(providerId)}/document-deliveries`),
            ];
            if (canReadLibrary) calls.push(adminFetch('/api/admin/internal-documents'));
            const [deliveriesRes, documentsRes] = await Promise.all(calls);

            const deliveriesPayload = (await deliveriesRes.json()) as {
                error?: string;
                deliveries?: Record<string, unknown>[];
            };
            if (!deliveriesRes.ok) {
                throw new Error(deliveriesPayload.error ?? 'Failed to load deliveries');
            }
            setDeliveries((deliveriesPayload.deliveries ?? []).map(normalizeDocumentDelivery));

            if (documentsRes) {
                const documentsPayload = (await documentsRes.json()) as {
                    error?: string;
                    documents?: Record<string, unknown>[];
                };
                if (!documentsRes.ok) {
                    throw new Error(documentsPayload.error ?? 'Failed to load documents');
                }
                const loadedDocuments = (documentsPayload.documents ?? []).map(normalizeAdminDocument);
                setDocuments(loadedDocuments);
                setSelectedDocumentId(
                    (current) => current || loadedDocuments[0]?.id || ''
                );
            } else {
                setDocuments([]);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load shared documents');
            setDeliveries([]);
        } finally {
            setLoading(false);
        }
    }, [providerId, canReadLibrary]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    async function handleSend(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canManage || !selectedDocumentId) return;

        setSending(true);
        setError(null);
        setMessage(null);
        try {
            const res = await adminFetch(`/api/admin/providers/${encodeURIComponent(providerId)}/document-deliveries`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        documentId: selectedDocumentId,
                        deliveryType,
                        note: note.trim() || undefined,
                    }),
                }
            );
            const payload = (await res.json()) as {
                error?: string;
                push?: { sent?: boolean; skipped?: string; error?: string };
            };
            if (!res.ok) throw new Error(payload.error ?? 'Send failed');

            if (payload.push?.skipped) {
                setMessage(`Document recorded. Push not sent: ${payload.push.skipped}`);
            } else if (payload.push?.error) {
                setMessage(`Document sent, but push failed: ${payload.push.error}`);
            } else if (payload.push?.sent === false) {
                setMessage('Document recorded, but the provider notification was not sent.');
            } else {
                setMessage('Document sent and provider notified.');
            }

            setNote('');
            setDeliveryTypeOverride('');
            await loadData();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Send failed');
        } finally {
            setSending(false);
        }
    }

    if (!canView) return null;

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-border bg-card p-6">
                <div className="mb-4 flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <FileText className="h-5 w-5" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold text-foreground">Shared documents</h3>
                        <p className="text-sm text-muted-foreground">
                            Send a PDF from the internal library. Providers can download, acknowledge,
                            or sign and return it when required.
                        </p>
                    </div>
                </div>

                {error ? (
                    <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                        {error}
                    </div>
                ) : null}
                {message ? (
                    <div className="mb-4 rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary">
                        {message}
                    </div>
                ) : null}

                {canManage && !canReadLibrary ? (
                    <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        Document library access is required to choose a document to send.
                    </div>
                ) : null}

                {canManage && canReadLibrary && !loading && documents.length === 0 ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-4">
                        <p className="text-sm text-amber-900">
                            No internal documents yet. Upload a PDF in the library before you can
                            send one to this provider.
                        </p>
                        {canWriteDocuments ? (
                            <Link
                                href="/admin/internal-documents"
                                className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                            >
                                Go to Internal documents
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                        ) : (
                            <p className="mt-2 text-sm text-amber-800">
                                Ask an admin with document access to upload files first.
                            </p>
                        )}
                    </div>
                ) : null}

                {canManage && canReadLibrary && (loading || documents.length > 0) ? (
                    <form onSubmit={(event) => void handleSend(event)} className="grid gap-4 md:grid-cols-2">
                        <div className="md:col-span-2">
                            <Label htmlFor="shared_document">Document</Label>
                            <div className="mt-1.5">
                                <AdminDropdownSelect
                                    id="shared_document"
                                    value={selectedDocumentId}
                                    options={documents.map((document) => ({
                                        value: document.id,
                                        label: document.title,
                                        description:
                                            ADMIN_DOCUMENT_CATEGORY_LABELS[document.category],
                                    }))}
                                    onChange={(value) => {
                                        setSelectedDocumentId(value);
                                        setDeliveryTypeOverride('');
                                    }}
                                    placeholder="Upload a document first"
                                    disabled={documents.length === 0}
                                />
                            </div>
                        </div>
                        <div>
                            <Label htmlFor="shared_delivery_type">Provider action</Label>
                            <div className="mt-1.5">
                                <AdminDropdownSelect
                                    id="shared_delivery_type"
                                    value={deliveryType}
                                    options={[
                                        {
                                            value: 'keep_digital',
                                            label: 'Download and acknowledge',
                                        },
                                        {
                                            value: 'signature_required',
                                            label: 'Sign and return',
                                        },
                                    ]}
                                    onChange={setDeliveryTypeOverride}
                                />
                            </div>
                            <p className="mt-1.5 text-xs text-muted-foreground">
                                Agreements default to “Sign and return”; you can change this per delivery.
                            </p>
                        </div>
                        <div className="md:col-span-2">
                            <Label htmlFor="shared_note">Push message (optional)</Label>
                            <textarea
                                id="shared_note"
                                value={note}
                                onChange={(event) => setNote(event.target.value)}
                                rows={3}
                                className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                placeholder="Please review and acknowledge the provider agreement."
                            />
                        </div>
                        <div className="md:col-span-2">
                            <Button
                                type="submit"
                                disabled={sending || !selectedDocumentId || documents.length === 0}
                            >
                                <Send className="mr-2 h-4 w-4" />
                                {sending ? 'Sending…' : 'Send document'}
                            </Button>
                        </div>
                    </form>
                ) : null}
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-card">
                <table className="min-w-full text-sm">
                    <thead className="border-b border-border bg-muted/50">
                        <tr>
                            <th className="px-4 py-3 text-left font-semibold">Document</th>
                            <th className="px-4 py-3 text-left font-semibold">Sent</th>
                            <th className="px-4 py-3 text-left font-semibold">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr>
                                <td colSpan={3} className="px-4 py-12 text-center text-muted-foreground">
                                    Loading delivery history…
                                </td>
                            </tr>
                        ) : deliveries.length === 0 ? (
                            <tr>
                                <td colSpan={3} className="px-4 py-12 text-center text-muted-foreground">
                                    No documents sent to this provider yet.
                                </td>
                            </tr>
                        ) : (
                            deliveries.map((delivery) => {
                                const isSigned =
                                    Boolean(delivery.signed_document_url) ||
                                    delivery.status === 'signed_uploaded';
                                const isAcknowledged =
                                    Boolean(delivery.acknowledged_at) ||
                                    delivery.status === 'acknowledged';
                                const status = isSigned
                                    ? 'Signed copy submitted'
                                    : isAcknowledged
                                      ? 'Acknowledged'
                                      : delivery.delivery_type === 'signature_required'
                                        ? 'Awaiting signed copy'
                                        : 'Awaiting acknowledgement';
                                return (
                                <tr key={delivery.id} className="border-b border-border/70">
                                    <td className="px-4 py-3">
                                        <p className="font-medium">
                                            {delivery.document_title ?? 'Document'}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {delivery.file_name}
                                        </p>
                                    </td>
                                    <td className="px-4 py-3 text-muted-foreground">
                                        {formatDateTime(delivery.sent_at)}
                                    </td>
                                    <td className="px-4 py-3">
                                        <span
                                            className={
                                                isSigned || isAcknowledged
                                                    ? 'inline-flex rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary'
                                                    : 'inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800'
                                            }
                                        >
                                            {status}
                                        </span>
                                        {delivery.signed_document_url ? (
                                            <a
                                                href={delivery.signed_document_url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="mt-1 block text-xs font-medium text-primary underline-offset-4 hover:underline"
                                            >
                                                View signed copy
                                            </a>
                                        ) : null}
                                    </td>
                                </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
