'use client';

import { useState } from 'react';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { adminFetch } from '@/lib/admin-api';
import {
    BOOKING_DOC_LABELS,
    BOOKING_DOC_TYPES,
    type BookingDocType,
    type BookingDocumentSummary,
} from '@/lib/booking-document-types';
import { uploadFilesToSupabase } from '@/lib/upload';
import { Button } from '@/components/ui/button';

interface BookingHistoryDocsPanelProps {
    bookingId: string;
    documents: BookingDocumentSummary[];
    readOnly?: boolean;
    onChanged?: (documents: BookingDocumentSummary[]) => void;
}

export function BookingHistoryDocsPanel({
    bookingId,
    documents,
    readOnly = false,
    onChanged,
}: BookingHistoryDocsPanelProps) {
    const [busyType, setBusyType] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const byType = new Map(documents.map((doc) => [doc.type, doc]));

    async function refresh() {
        const res = await adminFetch(`/api/admin/bookings/${bookingId}/documents`);
        const payload = (await res.json().catch(() => null)) as {
            data?: BookingDocumentSummary[];
            error?: string;
        } | null;
        if (!res.ok) throw new Error(payload?.error || 'Failed to reload documents');
        onChanged?.(payload?.data ?? []);
    }

    async function onUpload(docType: BookingDocType, file: File | null) {
        if (!file || readOnly) return;
        setBusyType(docType);
        setError(null);
        try {
            const [url] = await uploadFilesToSupabase(
                [file],
                `booking-docs/${bookingId}/${docType}`
            );
            const res = await adminFetch(`/api/admin/bookings/${bookingId}/documents`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    docType,
                    storageUrl: url,
                    fileName: file.name,
                }),
            });
            const payload = (await res.json().catch(() => null)) as { error?: string } | null;
            if (!res.ok) throw new Error(payload?.error || 'Upload failed');
            await refresh();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Upload failed');
        } finally {
            setBusyType(null);
        }
    }

    async function onDelete(doc: BookingDocumentSummary) {
        if (readOnly) return;
        setBusyType(doc.type);
        setError(null);
        try {
            const res = await adminFetch(
                `/api/admin/bookings/${bookingId}/documents?docId=${encodeURIComponent(doc.id)}`,
                { method: 'DELETE' }
            );
            const payload = (await res.json().catch(() => null)) as { error?: string } | null;
            if (!res.ok) throw new Error(payload?.error || 'Delete failed');
            await refresh();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Delete failed');
        } finally {
            setBusyType(null);
        }
    }

    return (
        <div className="space-y-2 rounded-md border border-subtle p-3">
            <div className="flex items-center gap-2">
                <p className="text-[13px] font-semibold text-primary">Booking documents</p>
                <span
                    title="Backend route /api/v1/admin/bookings/{id}/documents is not implemented yet — uploads and deletes will fail."
                    className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                >
                    API pending
                </span>
            </div>
            {error ? <p className="text-[13px] text-accent-error">{error}</p> : null}
            <ul className="space-y-2">
                {BOOKING_DOC_TYPES.map((type) => {
                    const doc = byType.get(type);
                    const busy = busyType === type;
                    return (
                        <li
                            key={type}
                            className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
                        >
                            <div className="min-w-0">
                                <p className="font-medium text-primary">
                                    {BOOKING_DOC_LABELS[type]}
                                </p>
                                {doc?.url ? (
                                    <a
                                        href={doc.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="truncate text-accent-info underline"
                                    >
                                        {doc.fileName || 'View file'}
                                    </a>
                                ) : (
                                    <p className="text-secondary">Missing</p>
                                )}
                            </div>
                            {!readOnly ? (
                                <div className="flex items-center gap-2">
                                    <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-subtle px-2">
                                        {busy ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Upload className="h-4 w-4" />
                                        )}
                                        <span>{doc ? 'Replace' : 'Upload'}</span>
                                        <input
                                            type="file"
                                            className="hidden"
                                            disabled={busy}
                                            onChange={(event) =>
                                                void onUpload(
                                                    type,
                                                    event.target.files?.[0] ?? null
                                                )
                                            }
                                        />
                                    </label>
                                    {doc ? (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="h-8 px-2"
                                            disabled={busy}
                                            onClick={() => void onDelete(doc)}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    ) : null}
                                </div>
                            ) : null}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
