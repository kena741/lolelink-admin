'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ClipboardList, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { AdminDropdownSelect } from '@/components/admin/AdminDropdownSelect';
import { adminFetch } from '@/lib/admin-api';
import type { Document as AdminDocumentType } from '@/features/document/documentSlice';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';

interface ProviderDocumentRequestsProps {
    providerId: string;
    onReviewDocuments?: () => void;
}

interface DocumentRequestRow {
    id: string;
    documentId?: string;
    note?: string | null;
    status: string;
    createdAt?: string | null;
    documentName?: string | null;
    documentDescription?: string | null;
}

function formatDateTime(value: string | null | undefined): string {
    if (!value) return '—';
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

function statusLabel(status: string): { label: string; className: string } {
    if (status === 'submitted') {
        return {
            label: 'Submitted',
            className: 'bg-primary/10 text-primary',
        };
    }
    return {
        label: status === 'pending' ? 'Awaiting upload' : status,
        className: 'bg-amber-100 text-amber-800',
    };
}

export function ProviderDocumentRequests({
    providerId,
    onReviewDocuments,
}: ProviderDocumentRequestsProps) {
    const { can } = useAdminPermissions();
    const canView = can('providers:read');
    const canManage = can('providers:write');
    const canReadLibrary = can('documents:read');
    const [documentTypes, setDocumentTypes] = useState<AdminDocumentType[]>([]);
    const [requests, setRequests] = useState<DocumentRequestRow[]>([]);
    const [documentId, setDocumentId] = useState('');
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const calls: Promise<Response>[] = [
                adminFetch(
                    `/api/admin/providers/${encodeURIComponent(providerId)}/document-requests`
                ),
            ];
            if (canReadLibrary) calls.push(adminFetch('/api/admin/documents'));
            const [requestsRes, typesRes] = await Promise.all(calls);

            const requestsPayload = (await requestsRes.json()) as {
                error?: string;
                requests?: DocumentRequestRow[];
            };
            if (!requestsRes.ok) throw new Error(requestsPayload.error ?? 'Failed to load requests');
            setRequests(requestsPayload.requests ?? []);

            if (typesRes) {
                const typesPayload = (await typesRes.json()) as {
                    error?: string;
                    data?: AdminDocumentType[];
                };
                if (!typesRes.ok) throw new Error(typesPayload.error ?? 'Failed to load document types');
                const activeTypes = (typesPayload.data ?? []).filter((type) => type.active);
                setDocumentTypes(activeTypes);
                setDocumentId((current) => current || activeTypes[0]?.id || '');
            } else {
                setDocumentTypes([]);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load document requests');
            setRequests([]);
        } finally {
            setLoading(false);
        }
    }, [providerId, canReadLibrary]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    async function handleRequest(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canManage || !documentId) return;

        setSending(true);
        setError(null);
        setMessage(null);
        try {
            const res = await adminFetch(
                `/api/admin/providers/${encodeURIComponent(providerId)}/document-requests`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        documentId,
                        note: note.trim() || undefined,
                    }),
                }
            );
            const payload = (await res.json()) as {
                error?: string;
                push?: { sent?: boolean; error?: string; skipped?: string };
            };
            if (!res.ok) throw new Error(payload.error ?? 'Request failed');

            if (payload.push?.error) {
                setMessage(`Request created, but push failed: ${payload.push.error}`);
            } else if (payload.push?.skipped) {
                setMessage(`Request created. Push not sent: ${payload.push.skipped}`);
            } else {
                setMessage('Document requested and provider notified.');
            }

            setNote('');
            await loadData();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Request failed');
        } finally {
            setSending(false);
        }
    }

    if (!canView) return null;

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-border bg-card p-6">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                            <ClipboardList className="h-5 w-5" />
                        </div>
                        <div>
                            <h3 className="text-lg font-semibold text-foreground">
                                Document requests
                            </h3>
                            <p className="text-sm text-muted-foreground">
                                Ask the provider to submit a verification document. The provider
                                gets a push and uploads it from the app. Once uploaded, approve or
                                reject it under Verification documents.
                            </p>
                        </div>
                    </div>
                    {onReviewDocuments ? (
                        <Button type="button" variant="outline" size="sm" onClick={onReviewDocuments}>
                            Review uploaded documents
                        </Button>
                    ) : null}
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
                        Document library access is required to choose a document type to request.
                    </div>
                ) : null}

                {canManage && canReadLibrary && !loading && documentTypes.length === 0 ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-4">
                        <p className="text-sm text-amber-900">
                            No active document types. Add one in Documents before requesting a
                            submission.
                        </p>
                    </div>
                ) : null}

                {canManage && canReadLibrary && (loading || documentTypes.length > 0) ? (
                    <form onSubmit={(event) => void handleRequest(event)} className="grid gap-4 md:grid-cols-2">
                        <div className="md:col-span-2">
                            <Label htmlFor="requested_document">Document type</Label>
                            <div className="mt-1.5">
                                <AdminDropdownSelect
                                    id="requested_document"
                                    value={documentId}
                                    options={documentTypes.map((type) => ({
                                        value: type.id,
                                        label: type.name ?? type.id,
                                        description: type.description || undefined,
                                    }))}
                                    onChange={setDocumentId}
                                    placeholder="Add a document type first"
                                    disabled={documentTypes.length === 0}
                                />
                            </div>
                        </div>
                        <div className="md:col-span-2">
                            <Label htmlFor="request_note">Note (optional)</Label>
                            <textarea
                                id="request_note"
                                value={note}
                                onChange={(event) => setNote(event.target.value)}
                                rows={3}
                                className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                placeholder="Upload a renewed trade licence valid for 2026."
                            />
                        </div>
                        <div className="md:col-span-2">
                            <Button
                                type="submit"
                                disabled={sending || !documentId || documentTypes.length === 0}
                            >
                                <Send className="mr-2 h-4 w-4" />
                                {sending ? 'Requesting…' : 'Request document'}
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
                            <th className="px-4 py-3 text-left font-semibold">Requested</th>
                            <th className="px-4 py-3 text-left font-semibold">Note</th>
                            <th className="px-4 py-3 text-left font-semibold">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr>
                                <td colSpan={4} className="px-4 py-12 text-center text-muted-foreground">
                                    Loading document requests…
                                </td>
                            </tr>
                        ) : requests.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="px-4 py-12 text-center text-muted-foreground">
                                    No documents requested from this provider yet.
                                </td>
                            </tr>
                        ) : (
                            requests.map((request) => {
                                const status = statusLabel(request.status);
                                return (
                                    <tr key={request.id} className="border-b border-border/70">
                                        <td className="px-4 py-3">
                                            <p className="font-medium">
                                                {request.documentName ?? 'Document'}
                                            </p>
                                            {request.documentDescription ? (
                                                <p className="text-xs text-muted-foreground">
                                                    {request.documentDescription}
                                                </p>
                                            ) : null}
                                        </td>
                                        <td className="px-4 py-3 text-muted-foreground">
                                            {formatDateTime(request.createdAt)}
                                        </td>
                                        <td className="max-w-[320px] px-4 py-3">
                                            <p className="whitespace-pre-wrap">{request.note || '—'}</p>
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}
                                            >
                                                {status.label}
                                            </span>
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
