'use client';

import { useState } from 'react';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { adminFetch } from '@/lib/admin-api';
import {
    BOOKING_DOC_LABELS,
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

const DOC_GROUPS: Array<{ title: string; types: BookingDocType[] }> = [
    { title: 'Provider personal documents', types: ['health', 'fdre_police', 'payment_policy'] },
    { title: 'Agreement documents', types: ['both_side_agreement', 'guarantor_teyaz'] },
];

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
            const [url] = await uploadFilesToSupabase([file], `booking-docs/${bookingId}/${docType}`);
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
        <div className="space-y-4">
            {error ? (
                <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
                    {error}
                </p>
            ) : null}
            {DOC_GROUPS.map((group, groupIndex) => {
                const missing = group.types.filter((type) => !byType.get(type)?.url).length;
                return (
                    <section key={group.title} className="rounded-xl border border-border bg-card">
                        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                            <div className="flex items-center gap-2">
                                <h3 className="text-[13px] font-semibold text-text-primary">{group.title}</h3>
                                {groupIndex === 0 ? (
                                    <span
                                        title="Backend route /api/v1/admin/bookings/{id}/documents is not implemented yet — uploads and deletes will fail."
                                        className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                                    >
                                        API pending
                                    </span>
                                ) : null}
                            </div>
                            {missing > 0 ? (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                                    {missing} missing
                                </span>
                            ) : (
                                <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-accent ring-1 ring-border">
                                    Complete
                                </span>
                            )}
                        </header>
                        <ul className="divide-y divide-border px-4">
                            {group.types.map((type) => {
                                const doc = byType.get(type);
                                const busy = busyType === type;
                                return (
                                    <li
                                        key={type}
                                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]"
                                    >
                                        <div className="min-w-0">
                                            <p className="font-medium text-text-primary">
                                                {BOOKING_DOC_LABELS[type]}
                                            </p>
                                            {doc?.url ? (
                                                <a
                                                    href={doc.url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="block truncate text-primary underline-offset-2 hover:underline"
                                                >
                                                    {doc.fileName || 'View file'}
                                                </a>
                                            ) : (
                                                <span className="mt-0.5 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                                    Missing
                                                </span>
                                            )}
                                        </div>
                                        {!readOnly ? (
                                            <div className="flex items-center gap-2">
                                                <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-[12px] font-medium text-text-primary hover:bg-muted">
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
                                                            void onUpload(type, event.target.files?.[0] ?? null)
                                                        }
                                                    />
                                                </label>
                                                {doc ? (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        className="h-8 px-2"
                                                        disabled={busy}
                                                        aria-label={`Delete ${BOOKING_DOC_LABELS[type]}`}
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
                    </section>
                );
            })}
        </div>
    );
}
