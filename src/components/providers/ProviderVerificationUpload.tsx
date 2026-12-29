'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    CheckCircle2,
    FileCheck2,
    FileText,
    Loader2,
    RotateCcw,
    Upload,
    XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { AdminDropdownSelect } from '@/components/admin/AdminDropdownSelect';
import { DocumentMediaPreview } from '@/components/DocumentMediaPreview';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchDocuments } from '@/features/document/documentSlice';
import {
    approveAllDocuments,
    fetchVerifyDocuments,
    rejectDocument,
    verifyDocument,
    type VerifyDocument,
} from '@/features/verifyDocuments/verifyDocumentsSlice';
import { uploadFilesToSupabase } from '@/lib/upload';
import { getDisplayImageUrl } from '@/lib/media-url';
import { adminFetch } from '@/lib/admin-api';

interface ProviderVerificationUploadProps {
    providerId: string;
    providerUserId?: string | null;
    onPreview?: (url: string) => void;
}

function documentSortRank(name: string): number {
    const lower = name.toLowerCase();
    if (lower.includes('front')) return 0;
    if (lower.includes('back')) return 1;
    return 2;
}

function formatDateTime(value?: string): string {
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

export function ProviderVerificationUpload({
    providerId,
    providerUserId,
    onPreview,
}: ProviderVerificationUploadProps) {
    const dispatch = useAppDispatch();
    const { canWriteProviders, canVerifyProviders } = useAdminPermissions();
    const { documents: catalog, loading: catalogLoading } = useAppSelector((s) => s.document);
    const { documents: verifyDocs } = useAppSelector((s) => s.verifyDocuments);

    const [documentId, setDocumentId] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    const [processingId, setProcessingId] = useState<string | null>(null);
    const [approvingAll, setApprovingAll] = useState(false);
    const [rejectingId, setRejectingId] = useState<string | null>(null);
    const [rejectionReason, setRejectionReason] = useState('');
    const [actionError, setActionError] = useState<string | null>(null);
    const [actionMessage, setActionMessage] = useState<string | null>(null);

    useEffect(() => {
        if (catalog.length === 0) void dispatch(fetchDocuments());
    }, [catalog.length, dispatch]);

    const documentOptions = useMemo(() => {
        const list = catalog.filter((doc) => doc.active !== false && doc.id && doc.name).slice();
        list.sort((a, b) => {
            const rank = documentSortRank(a.name || '') - documentSortRank(b.name || '');
            return rank !== 0 ? rank : (a.name || '').localeCompare(b.name || '');
        });
        return list;
    }, [catalog]);

    useEffect(() => {
        if (!documentId && documentOptions[0]?.id) setDocumentId(documentOptions[0].id);
    }, [documentId, documentOptions]);

    const providerDocuments = useMemo(
        () => verifyDocs.filter((doc) => doc.providerId === providerId),
        [verifyDocs, providerId]
    );
    const pendingDocuments = useMemo(
        () => providerDocuments.filter((doc) => doc.isVerify === null),
        [providerDocuments]
    );

    const storageUserId = (providerUserId || providerId).trim();

    async function handleUpload() {
        if (!canWriteProviders) return;
        if (!documentId) {
            setError('Select a document type');
            return;
        }
        if (!file) {
            setError('Choose a file to upload');
            return;
        }

        setUploading(true);
        setError(null);
        setMessage(null);
        try {
            // Same storage layout as the provider mobile app.
            const [url] = await uploadFilesToSupabase(
                [file],
                `documentImage/${documentId}/${storageUserId}`
            );

            const response = await adminFetch(
                `/api/admin/providers/${encodeURIComponent(providerId)}/verify-documents`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ documentId, documentImage: url }),
                }
            );
            const payload = (await response.json()) as { error?: string };
            if (!response.ok) throw new Error(payload.error || 'Failed to save document');

            setFile(null);
            setMessage('Document uploaded and queued for verification.');
            await dispatch(fetchVerifyDocuments());
        } catch (uploadError: unknown) {
            setError(uploadError instanceof Error ? uploadError.message : 'Upload failed');
        } finally {
            setUploading(false);
        }
    }

    async function handleApprove(doc: VerifyDocument) {
        if (!canVerifyProviders) return;
        setProcessingId(doc.id);
        setActionError(null);
        setActionMessage(null);
        try {
            await dispatch(verifyDocument(doc.id)).unwrap();
            setActionMessage(`Approved ${doc.documentName || 'document'}.`);
            setRejectingId(null);
            setRejectionReason('');
        } catch (approveError: unknown) {
            setActionError(
                approveError instanceof Error ? approveError.message : 'Failed to approve document'
            );
        } finally {
            setProcessingId(null);
        }
    }

    async function handleReject(doc: VerifyDocument) {
        if (!canVerifyProviders) return;
        const trimmedReason = rejectionReason.trim();
        if (!trimmedReason) {
            setActionError('Enter a rejection reason.');
            return;
        }

        setProcessingId(doc.id);
        setActionError(null);
        setActionMessage(null);
        try {
            await dispatch(
                rejectDocument({
                    id: doc.id,
                    rejectionReason: trimmedReason,
                    providerName: doc.providerName,
                    documentName: doc.documentName,
                })
            ).unwrap();
            setActionMessage(`Rejected ${doc.documentName || 'document'}.`);
            setRejectingId(null);
            setRejectionReason('');
        } catch (rejectError: unknown) {
            setActionError(
                rejectError instanceof Error ? rejectError.message : 'Failed to reject document'
            );
        } finally {
            setProcessingId(null);
        }
    }

    async function handleApproveAll() {
        if (!canVerifyProviders || pendingDocuments.length === 0) return;
        setApprovingAll(true);
        setActionError(null);
        setActionMessage(null);
        try {
            await dispatch(approveAllDocuments(providerId)).unwrap();
            setActionMessage(`Approved ${pendingDocuments.length} pending document(s).`);
            setRejectingId(null);
            setRejectionReason('');
        } catch (approveAllError: unknown) {
            setActionError(
                approveAllError instanceof Error
                    ? approveAllError.message
                    : 'Failed to approve pending documents'
            );
        } finally {
            setApprovingAll(false);
        }
    }

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <FileCheck2 className="h-5 w-5" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold text-foreground">
                            Verification documents
                        </h3>
                        <p className="text-sm text-muted-foreground">
                            Review documents uploaded by the provider, or upload one on their
                            behalf. Approved documents unlock matching service categories.
                        </p>
                    </div>
                </div>
                {canVerifyProviders && pendingDocuments.length > 0 ? (
                    <Button
                        type="button"
                        onClick={() => void handleApproveAll()}
                        disabled={approvingAll || processingId !== null}
                    >
                        {approvingAll ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                            <CheckCircle2 className="mr-2 h-4 w-4" />
                        )}
                        {approvingAll
                            ? 'Approving…'
                            : `Approve all pending (${pendingDocuments.length})`}
                    </Button>
                ) : null}
            </div>

            {actionError ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    {actionError}
                </div>
            ) : null}
            {actionMessage ? (
                <div className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary">
                    {actionMessage}
                </div>
            ) : null}

            {canWriteProviders ? (
                <div className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                    <div>
                        <h4 className="text-sm font-semibold text-foreground">
                            Upload a verification document
                        </h4>
                        <p className="text-xs text-muted-foreground">
                            Uploads start as pending until reviewed.
                        </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                        <div className="grid gap-1.5">
                            <Label htmlFor="verify-doc-type">Document type</Label>
                            <AdminDropdownSelect
                                id="verify-doc-type"
                                value={documentId}
                                options={documentOptions.map((doc) => ({
                                    value: doc.id,
                                    label: doc.name || 'Document',
                                    description: doc.description || undefined,
                                }))}
                                onChange={setDocumentId}
                                placeholder="No documents configured"
                                disabled={uploading || catalogLoading || documentOptions.length === 0}
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="verify-doc-file">File</Label>
                            <input
                                id="verify-doc-file"
                                type="file"
                                accept="image/*,.pdf,.heic,.heif"
                                disabled={uploading}
                                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                                className="block w-full text-sm text-text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground"
                            />
                        </div>
                        <Button
                            type="button"
                            onClick={() => void handleUpload()}
                            disabled={uploading || !documentId || !file}
                            className="h-10"
                        >
                            {uploading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Uploading…
                                </>
                            ) : (
                                <>
                                    <Upload className="mr-2 h-4 w-4" />
                                    Upload
                                </>
                            )}
                        </Button>
                    </div>
                    {file ? (
                        <p className="text-xs text-text-secondary">Selected: {file.name}</p>
                    ) : null}
                    {error ? <p className="text-sm text-destructive">{error}</p> : null}
                    {message ? <p className="text-sm text-primary">{message}</p> : null}
                </div>
            ) : null}

            {providerDocuments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
                    No verification documents uploaded yet.
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {providerDocuments.map((doc) => {
                        const imageUrl = getDisplayImageUrl(doc.documentImage);
                        const status =
                            doc.isVerify === true
                                ? {
                                      label: 'Approved',
                                      className: 'bg-primary/10 text-primary',
                                  }
                                : doc.isVerify === false
                                  ? {
                                        label: 'Rejected',
                                        className: 'bg-destructive/10 text-destructive',
                                    }
                                  : {
                                        label: 'Pending',
                                        className: 'bg-amber-100 text-amber-800',
                                    };
                        const busy = processingId === doc.id || approvingAll;
                        const isRejecting = rejectingId === doc.id;

                        return (
                            <div
                                key={doc.id}
                                className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
                            >
                                <div className="mb-2 flex items-start justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <FileText className="h-5 w-5 shrink-0 text-primary" />
                                        <span className="truncate font-semibold text-text-primary">
                                            {doc.documentName || 'Document'}
                                        </span>
                                    </div>
                                    <span
                                        className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${status.className}`}
                                    >
                                        {status.label}
                                    </span>
                                </div>
                                {imageUrl ? (
                                    <DocumentMediaPreview
                                        src={imageUrl}
                                        alt={doc.documentName || 'Document'}
                                        imgClassName="max-h-56"
                                        onOpen={() => onPreview?.(imageUrl)}
                                    />
                                ) : (
                                    <p className="mt-3 text-sm text-text-secondary">
                                        No image uploaded.
                                    </p>
                                )}
                                <p className="mt-2 text-xs text-muted-foreground">
                                    Uploaded {formatDateTime(doc.createdAt)}
                                </p>

                                {canVerifyProviders ? (
                                    <div className="mt-3 border-t border-border pt-3">
                                        {isRejecting ? (
                                            <div className="space-y-2">
                                                <textarea
                                                    value={rejectionReason}
                                                    onChange={(event) =>
                                                        setRejectionReason(event.target.value)
                                                    }
                                                    rows={3}
                                                    disabled={busy}
                                                    placeholder="Explain why the document was rejected"
                                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                                />
                                                <p className="text-xs text-muted-foreground">
                                                    The provider receives this reason by push.
                                                </p>
                                                <div className="flex gap-2">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="bg-red-600 text-white hover:bg-red-700"
                                                        disabled={busy}
                                                        onClick={() => void handleReject(doc)}
                                                    >
                                                        {busy ? (
                                                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                                        ) : (
                                                            <XCircle className="mr-1.5 h-3.5 w-3.5" />
                                                        )}
                                                        Confirm reject
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={busy}
                                                        onClick={() => {
                                                            setRejectingId(null);
                                                            setRejectionReason('');
                                                            setActionError(null);
                                                        }}
                                                    >
                                                        Cancel
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="flex flex-wrap gap-2">
                                                {doc.isVerify !== true ? (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        disabled={busy}
                                                        onClick={() => void handleApprove(doc)}
                                                    >
                                                        {busy ? (
                                                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                                        ) : doc.isVerify === false ? (
                                                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                                        ) : (
                                                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                                                        )}
                                                        {doc.isVerify === false ? 'Re-approve' : 'Approve'}
                                                    </Button>
                                                ) : null}
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="border-red-200 text-red-700 hover:bg-red-50"
                                                    disabled={busy}
                                                    onClick={() => {
                                                        setRejectingId(doc.id);
                                                        setRejectionReason('');
                                                        setActionError(null);
                                                    }}
                                                >
                                                    <XCircle className="mr-1.5 h-3.5 w-3.5" />
                                                    {doc.isVerify === true ? 'Revoke & reject' : 'Reject'}
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
