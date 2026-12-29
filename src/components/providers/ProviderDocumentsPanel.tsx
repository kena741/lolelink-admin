'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
    CheckCircle2,
    ClipboardList,
    Eye,
    FileText,
    Loader2,
    RotateCcw,
    Send,
    Upload,
    X,
    XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogBody,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { AdminDropdownSelect, type AdminDropdownOption } from '@/components/admin/AdminDropdownSelect';
import {
    UnifiedDocumentsList,
    type DocumentFilter,
    type UnifiedDocumentItem,
} from '@/components/documents/UnifiedDocumentsList';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import type { Document as AdminDocumentType } from '@/features/document/documentSlice';
import {
    approveAllDocuments,
    fetchVerifyDocuments,
    rejectDocument,
    verifyDocument,
    type VerifyDocument,
} from '@/features/verifyDocuments/verifyDocumentsSlice';
import { adminFetch } from '@/lib/admin-api';
import {
    ADMIN_DOCUMENT_CATEGORY_LABELS,
    type AdminDocument,
    type DocumentDelivery,
    normalizeAdminDocument,
    normalizeDocumentDelivery,
} from '@/lib/admin-documents/types';
import { getDisplayImageUrl } from '@/lib/media-url';
import { uploadFilesToSupabase } from '@/lib/upload';

interface ProviderDocumentsPanelProps {
    providerId: string;
    providerUserId?: string | null;
    onPreview?: (url: string) => void;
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

type ModalKind = 'upload' | 'request' | 'share' | null;

function documentSortRank(name: string): number {
    const lower = name.toLowerCase();
    if (lower.includes('front')) return 0;
    if (lower.includes('back')) return 1;
    return 2;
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

export function ProviderDocumentsPanel({
    providerId,
    providerUserId,
    onPreview,
}: ProviderDocumentsPanelProps) {
    const dispatch = useAppDispatch();
    const { can, canWriteProviders, canVerifyProviders } = useAdminPermissions();
    const canView = can('providers:read');
    const canReadLibrary = can('documents:read');
    const {
        documents: verifyDocs,
        loading: verifyLoading,
    } = useAppSelector((s) => s.verifyDocuments);

    const [filter, setFilter] = useState<DocumentFilter>('all');
    const [requests, setRequests] = useState<DocumentRequestRow[]>([]);
    const [deliveries, setDeliveries] = useState<DocumentDelivery[]>([]);
    const [documentTypes, setDocumentTypes] = useState<AdminDocumentType[]>([]);
    const [internalDocuments, setInternalDocuments] = useState<AdminDocument[]>([]);
    const [listsLoading, setListsLoading] = useState(true);
    const [listsError, setListsError] = useState<string | null>(null);

    const [modal, setModal] = useState<ModalKind>(null);
    const [modalError, setModalError] = useState<string | null>(null);
    const [modalBusy, setModalBusy] = useState(false);

    const [uploadDocumentId, setUploadDocumentId] = useState('');
    const [uploadFile, setUploadFile] = useState<File | null>(null);
    const [requestDocumentId, setRequestDocumentId] = useState('');
    const [requestNote, setRequestNote] = useState('');
    const [shareDocumentId, setShareDocumentId] = useState('');
    const [shareDeliveryType, setShareDeliveryType] = useState('');
    const [shareNote, setShareNote] = useState('');

    const [processingId, setProcessingId] = useState<string | null>(null);
    const [approvingAll, setApprovingAll] = useState(false);
    const [rejectingId, setRejectingId] = useState<string | null>(null);
    const [rejectionReason, setRejectionReason] = useState('');
    const [deliveryProcessingId, setDeliveryProcessingId] = useState<string | null>(null);
    const [rejectingDeliveryId, setRejectingDeliveryId] = useState<string | null>(null);
    const [deliveryRejectionReason, setDeliveryRejectionReason] = useState('');
    const [actionError, setActionError] = useState<string | null>(null);
    const [actionMessage, setActionMessage] = useState<string | null>(null);

    useEffect(() => {
        void dispatch(fetchVerifyDocuments());
    }, [dispatch]);

    const loadLists = useCallback(async () => {
        setListsLoading(true);
        setListsError(null);
        try {
            const calls: Promise<Response>[] = [
                adminFetch(
                    `/api/admin/providers/${encodeURIComponent(providerId)}/document-requests`
                ),
                adminFetch(
                    `/api/admin/providers/${encodeURIComponent(providerId)}/document-deliveries`
                ),
            ];
            if (canReadLibrary) {
                calls.push(adminFetch('/api/admin/documents'));
                calls.push(adminFetch('/api/admin/internal-documents'));
            }
            const [requestsRes, deliveriesRes, typesRes, internalRes] = await Promise.all(calls);

            const requestsPayload = (await requestsRes.json().catch(() => ({}))) as {
                error?: string;
                requests?: DocumentRequestRow[];
            };
            if (!requestsRes.ok) {
                throw new Error(requestsPayload.error ?? 'Failed to load document requests');
            }
            const deliveriesPayload = (await deliveriesRes.json().catch(() => ({}))) as {
                error?: string;
                deliveries?: Record<string, unknown>[];
            };
            if (!deliveriesRes.ok) {
                throw new Error(deliveriesPayload.error ?? 'Failed to load shared documents');
            }

            setRequests(requestsPayload.requests ?? []);
            setDeliveries(
                (deliveriesPayload.deliveries ?? []).map(normalizeDocumentDelivery)
            );

            if (typesRes) {
                const typesPayload = (await typesRes.json().catch(() => ({}))) as {
                    error?: string;
                    data?: AdminDocumentType[];
                };
                if (!typesRes.ok) {
                    throw new Error(typesPayload.error ?? 'Failed to load document types');
                }
                setDocumentTypes((typesPayload.data ?? []).filter((type) => type.active));
            } else {
                setDocumentTypes([]);
            }

            if (internalRes) {
                const internalPayload = (await internalRes.json().catch(() => ({}))) as {
                    error?: string;
                    documents?: Record<string, unknown>[];
                };
                if (!internalRes.ok) {
                    throw new Error(internalPayload.error ?? 'Failed to load internal documents');
                }
                setInternalDocuments(
                    (internalPayload.documents ?? []).map(normalizeAdminDocument)
                );
            } else {
                setInternalDocuments([]);
            }
        } catch (err) {
            setListsError(err instanceof Error ? err.message : 'Failed to load documents');
        } finally {
            setListsLoading(false);
        }
    }, [providerId, canReadLibrary]);

    useEffect(() => {
        void loadLists();
    }, [loadLists]);

    const providerDocuments = useMemo(
        () => verifyDocs.filter((doc) => doc.providerId === providerId),
        [verifyDocs, providerId]
    );
    const pendingDocuments = useMemo(
        () => providerDocuments.filter((doc) => doc.isVerify === null),
        [providerDocuments]
    );

    const activeDocumentTypes = useMemo(
        () =>
            documentTypes
                .filter((doc) => doc.id && doc.name)
                .slice()
                .sort((a, b) => {
                    const rank = documentSortRank(a.name || '') - documentSortRank(b.name || '');
                    return rank !== 0 ? rank : (a.name || '').localeCompare(b.name || '');
                }),
        [documentTypes]
    );

    const uploadOptions = useMemo<AdminDropdownOption[]>(
        () =>
            activeDocumentTypes.map((doc) => ({
                value: doc.id,
                label: doc.name || 'Document',
                description: doc.description || undefined,
            })),
        [activeDocumentTypes]
    );

    const shareOptions = useMemo<AdminDropdownOption[]>(
        () =>
            internalDocuments.map((doc) => ({
                value: doc.id,
                label: doc.title,
                description: `${ADMIN_DOCUMENT_CATEGORY_LABELS[doc.category]} · ${doc.file_name}`,
            })),
        [internalDocuments]
    );

    const selectedShareDocument = internalDocuments.find((doc) => doc.id === shareDocumentId);
    const effectiveShareDeliveryType =
        shareDeliveryType ||
        (selectedShareDocument?.category === 'agreement' ? 'signature_required' : 'keep_digital');

    useEffect(() => {
        if (modal === 'upload' && !uploadDocumentId && uploadOptions[0]?.value) {
            setUploadDocumentId(uploadOptions[0].value);
        }
        if (modal === 'request' && !requestDocumentId && uploadOptions[0]?.value) {
            setRequestDocumentId(uploadOptions[0].value);
        }
        if (modal === 'share' && !shareDocumentId && shareOptions[0]?.value) {
            setShareDocumentId(shareOptions[0].value);
        }
    }, [
        modal,
        uploadDocumentId,
        uploadOptions,
        requestDocumentId,
        shareDocumentId,
        shareOptions,
    ]);

    function openModal(kind: Exclude<ModalKind, null>) {
        setModal(kind);
        setModalError(null);
        setUploadFile(null);
        if (kind === 'upload') {
            setUploadDocumentId(uploadOptions[0]?.value ?? '');
        }
        if (kind === 'request') {
            setRequestDocumentId(uploadOptions[0]?.value ?? '');
            setRequestNote('');
        }
        if (kind === 'share') {
            setShareDocumentId(shareOptions[0]?.value ?? '');
            setShareDeliveryType('');
            setShareNote('');
        }
    }

    function closeModal() {
        if (modalBusy) return;
        setModal(null);
        setModalError(null);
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

    async function handleDeliveryReview(
        delivery: DocumentDelivery,
        action: 'approve' | 'reject'
    ) {
        if (!canVerifyProviders) return;
        const trimmedReason = deliveryRejectionReason.trim();
        if (action === 'reject' && !trimmedReason) {
            setActionError('Enter a rejection reason.');
            return;
        }
        setDeliveryProcessingId(delivery.id);
        setActionError(null);
        setActionMessage(null);
        try {
            const response = await adminFetch(
                `/api/admin/providers/${encodeURIComponent(providerId)}/document-deliveries/${encodeURIComponent(delivery.id)}/${action}`,
                {
                    method: 'POST',
                    headers:
                        action === 'reject'
                            ? { 'Content-Type': 'application/json' }
                            : undefined,
                    body:
                        action === 'reject'
                            ? JSON.stringify({ rejectionReason: trimmedReason })
                            : undefined,
                }
            );
            const payload = (await response.json().catch(() => ({}))) as {
                error?: string;
                delivery?: Record<string, unknown>;
                push?: { sent?: boolean; error?: string; skipped?: string };
            };
            if (!response.ok) {
                throw new Error(
                    payload.error ??
                        `Failed to ${action} signed document`
                );
            }
            if (payload.delivery) {
                const updated = normalizeDocumentDelivery(payload.delivery);
                setDeliveries((current) =>
                    current.map((item) => (item.id === updated.id ? updated : item))
                );
            } else {
                await loadLists();
            }
            const label = delivery.document_title || 'document';
            let message =
                action === 'approve'
                    ? `Approved signed copy of ${label}.`
                    : `Rejected signed copy of ${label}.`;
            if (payload.push?.error) {
                message += ` Push failed: ${payload.push.error}`;
            } else if (payload.push?.skipped) {
                message += ` Push not sent: ${payload.push.skipped}`;
            }
            setActionMessage(message);
            setRejectingDeliveryId(null);
            setDeliveryRejectionReason('');
        } catch (err: unknown) {
            setActionError(
                err instanceof Error
                    ? err.message
                    : `Failed to ${action} signed document`
            );
        } finally {
            setDeliveryProcessingId(null);
        }
    }

    async function handleUpload(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!uploadDocumentId || !uploadFile) {
            setModalError('Choose a document type and file to upload.');
            return;
        }
        setModalBusy(true);
        setModalError(null);
        try {
            const storageUserId = (providerUserId || providerId).trim();
            const [url] = await uploadFilesToSupabase(
                [uploadFile],
                `documentImage/${uploadDocumentId}/${storageUserId}`
            );
            const response = await adminFetch(
                `/api/admin/providers/${encodeURIComponent(providerId)}/verify-documents`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ documentId: uploadDocumentId, documentImage: url }),
                }
            );
            const payload = (await response.json().catch(() => ({}))) as { error?: string };
            if (!response.ok) throw new Error(payload.error || 'Failed to save document');
            await dispatch(fetchVerifyDocuments());
            setModal(null);
            setActionError(null);
            setActionMessage('Verification document uploaded and queued for review.');
        } catch (uploadError: unknown) {
            setModalError(
                uploadError instanceof Error ? uploadError.message : 'Upload failed'
            );
        } finally {
            setModalBusy(false);
        }
    }

    async function handleRequest(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!requestDocumentId) {
            setModalError('Select a document type to request.');
            return;
        }
        setModalBusy(true);
        setModalError(null);
        try {
            const res = await adminFetch(
                `/api/admin/providers/${encodeURIComponent(providerId)}/document-requests`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        documentId: requestDocumentId,
                        note: requestNote.trim() || undefined,
                    }),
                }
            );
            const payload = (await res.json().catch(() => ({}))) as {
                error?: string;
                push?: { sent?: boolean; error?: string; skipped?: string };
            };
            if (!res.ok) throw new Error(payload.error ?? 'Request failed');

            await loadLists();
            setModal(null);
            setActionError(null);
            if (payload.push?.error) {
                setActionMessage(`Request created, but push failed: ${payload.push.error}`);
            } else if (payload.push?.skipped) {
                setActionMessage(`Request created. Push not sent: ${payload.push.skipped}`);
            } else if (payload.push?.sent === false) {
                setActionMessage('Request created, but the provider notification was not sent.');
            } else {
                setActionMessage('Document requested and provider notified.');
            }
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Request failed');
        } finally {
            setModalBusy(false);
        }
    }

    async function handleShare(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!shareDocumentId) {
            setModalError('Select a document to send.');
            return;
        }
        setModalBusy(true);
        setModalError(null);
        try {
            const res = await adminFetch(
                `/api/admin/providers/${encodeURIComponent(providerId)}/document-deliveries`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        documentId: shareDocumentId,
                        deliveryType: effectiveShareDeliveryType,
                        note: shareNote.trim() || undefined,
                    }),
                }
            );
            const payload = (await res.json().catch(() => ({}))) as {
                error?: string;
                push?: { sent?: boolean; skipped?: string; error?: string };
            };
            if (!res.ok) throw new Error(payload.error ?? 'Send failed');

            await loadLists();
            setModal(null);
            setActionError(null);
            if (payload.push?.skipped) {
                setActionMessage(`Document recorded. Push not sent: ${payload.push.skipped}`);
            } else if (payload.push?.error) {
                setActionMessage(`Document sent, but push failed: ${payload.push.error}`);
            } else if (payload.push?.sent === false) {
                setActionMessage('Document recorded, but the provider notification was not sent.');
            } else {
                setActionMessage('Document sent and provider notified.');
            }
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Send failed');
        } finally {
            setModalBusy(false);
        }
    }

    const items = useMemo<UnifiedDocumentItem[]>(() => {
        const list: UnifiedDocumentItem[] = [];

        providerDocuments.forEach((doc) => {
            const imageUrl = getDisplayImageUrl(doc.documentImage);
            const busy = processingId === doc.id || approvingAll;
            const isRejecting = rejectingId === doc.id;
            const tone =
                doc.isVerify === true ? 'primary' : doc.isVerify === false ? 'red' : 'amber';
            const label =
                doc.isVerify === true ? 'Approved' : doc.isVerify === false ? 'Rejected' : 'Pending';

            const actions = (
                <>
                    {imageUrl ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                                onPreview ? onPreview(imageUrl) : window.open(imageUrl, '_blank')
                            }
                        >
                            <Eye className="mr-1.5 h-3.5 w-3.5" />
                            Preview
                        </Button>
                    ) : null}
                    {canVerifyProviders && doc.isVerify !== true ? (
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
                    {canVerifyProviders ? (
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
                    ) : null}
                </>
            );

            list.push({
                id: doc.id,
                kind: 'verification',
                title: doc.documentName || 'Verification document',
                sortDate: doc.createdAt,
                dateLabel: `Uploaded ${formatDateTime(doc.createdAt)}`,
                statusLabel: label,
                statusTone: tone,
                detail:
                    [
                        doc.subCategoryName
                            ? `Unlocks bookings for ${doc.subCategoryName}`
                            : null,
                        imageUrl ? null : 'No image uploaded',
                    ]
                        .filter(Boolean)
                        .join(' · ') || null,
                actions,
                extra: isRejecting ? (
                    <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/40 p-3">
                        <textarea
                            value={rejectionReason}
                            onChange={(event) => setRejectionReason(event.target.value)}
                            rows={3}
                            disabled={busy}
                            placeholder="Explain why the document was rejected"
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        />
                        <p className="text-xs text-muted-foreground">
                            The provider receives this reason by push notification.
                        </p>
                        <div className="flex flex-wrap gap-2">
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
                ) : undefined,
            });
        });

        requests.forEach((request) => {
            const submitted = request.status === 'submitted';
            list.push({
                id: request.id,
                kind: 'request',
                title: request.documentName || 'Document request',
                sortDate: request.createdAt,
                dateLabel: `Requested ${formatDateTime(request.createdAt)}`,
                statusLabel: submitted ? 'Submitted' : request.status === 'pending' ? 'Awaiting upload' : request.status,
                statusTone: submitted ? 'primary' : 'amber',
                detail: request.documentDescription || null,
                note: request.note ? `Note: ${request.note}` : null,
                actions: submitted ? (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setFilter('verification')}
                    >
                        Review upload
                    </Button>
                ) : undefined,
            });
        });

        deliveries.forEach((delivery) => {
            const hasSignedCopy = Boolean(delivery.signed_document_url);
            const isRejected = delivery.status === 'rejected';
            const isApproved = delivery.status === 'approved';
            const isAwaitingReview =
                delivery.status === 'signed_uploaded' ||
                (hasSignedCopy && !isRejected && !isApproved);
            const isAcknowledged =
                delivery.status === 'acknowledged' ||
                (!hasSignedCopy && Boolean(delivery.acknowledged_at));
            const statusLabel = isRejected
                ? 'Rejected'
                : isApproved
                  ? 'Approved'
                  : isAwaitingReview
                    ? 'Signed copy submitted'
                    : isAcknowledged
                      ? 'Acknowledged'
                      : delivery.delivery_type === 'signature_required'
                        ? 'Awaiting signed copy'
                        : 'Awaiting acknowledgement';
            const statusTone = isRejected
                ? 'red'
                : isApproved || isAcknowledged
                  ? 'primary'
                  : 'amber';
            const actionLabel =
                delivery.delivery_type === 'signature_required'
                    ? 'Sign & return'
                    : 'Download & acknowledge';
            const canReviewSigned =
                canVerifyProviders &&
                delivery.delivery_type === 'signature_required' &&
                hasSignedCopy;
            const busy = deliveryProcessingId === delivery.id;
            const isRejecting = rejectingDeliveryId === delivery.id;
            const actions = canReviewSigned ? (
                <>
                    {!isApproved ? (
                        <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleDeliveryReview(delivery, 'approve')}
                        >
                            {busy ? (
                                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : isRejected ? (
                                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            ) : (
                                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            {isRejected ? 'Re-approve' : 'Approve'}
                        </Button>
                    ) : null}
                    {!isRejected ? (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-red-200 text-red-700 hover:bg-red-50"
                            disabled={busy}
                            onClick={() => {
                                setRejectingDeliveryId(delivery.id);
                                setDeliveryRejectionReason('');
                                setActionError(null);
                            }}
                        >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" />
                            {isApproved ? 'Revoke & reject' : 'Reject'}
                        </Button>
                    ) : null}
                </>
            ) : undefined;
            list.push({
                id: delivery.id,
                kind: 'shared',
                title: delivery.document_title ?? 'Document',
                sortDate: delivery.sent_at,
                dateLabel: `Sent ${formatDateTime(delivery.sent_at)}`,
                statusLabel,
                statusTone,
                detail: [delivery.file_name, actionLabel].filter(Boolean).join(' · '),
                note:
                    isRejected && delivery.rejection_reason
                        ? `Reason: ${delivery.rejection_reason}`
                        : null,
                link: delivery.signed_document_url
                    ? { href: delivery.signed_document_url, label: 'View signed copy' }
                    : null,
                actions,
                extra: isRejecting ? (
                    <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/40 p-3">
                        <textarea
                            value={deliveryRejectionReason}
                            onChange={(event) =>
                                setDeliveryRejectionReason(event.target.value)
                            }
                            rows={3}
                            disabled={busy}
                            placeholder="Explain why the signed copy was rejected"
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        />
                        <p className="text-xs text-muted-foreground">
                            The provider receives this reason by push notification.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            <Button
                                type="button"
                                size="sm"
                                className="bg-red-600 text-white hover:bg-red-700"
                                disabled={busy}
                                onClick={() =>
                                    void handleDeliveryReview(delivery, 'reject')
                                }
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
                                    setRejectingDeliveryId(null);
                                    setDeliveryRejectionReason('');
                                    setActionError(null);
                                }}
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                ) : undefined,
            });
        });

        return list.sort(
            (a, b) =>
                new Date(b.sortDate || 0).getTime() - new Date(a.sortDate || 0).getTime()
        );
    }, [
        providerDocuments,
        requests,
        deliveries,
        processingId,
        approvingAll,
        rejectingId,
        rejectionReason,
        deliveryProcessingId,
        rejectingDeliveryId,
        deliveryRejectionReason,
        canVerifyProviders,
        onPreview,
    ]);

    const counts = useMemo(
        () => ({
            all: items.length,
            verification: providerDocuments.length,
            request: requests.length,
            shared: deliveries.length,
        }),
        [items.length, providerDocuments.length, requests.length, deliveries.length]
    );

    if (!canView) return null;

    const canManage = canWriteProviders && canReadLibrary;

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <FileText className="h-5 w-5" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold text-foreground">Documents</h3>
                        <p className="text-sm text-muted-foreground">
                            Verification documents, submission requests, and shared documents in
                            one timeline. Booking compliance documents stay attached to each
                            booking.
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {canManage ? (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openModal('upload')}
                            >
                                <Upload className="mr-1.5 h-3.5 w-3.5" />
                                Upload verification
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openModal('request')}
                            >
                                <ClipboardList className="mr-1.5 h-3.5 w-3.5" />
                                Request document
                            </Button>
                            <Button type="button" size="sm" onClick={() => openModal('share')}>
                                <Send className="mr-1.5 h-3.5 w-3.5" />
                                Send document
                            </Button>
                        </>
                    ) : null}
                </div>
            </div>

            {canWriteProviders && !canReadLibrary ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    Document library access is required to upload, request, or send documents.
                </div>
            ) : null}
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

            <UnifiedDocumentsList
                items={items}
                filter={filter}
                onFilterChange={setFilter}
                counts={counts}
                loading={listsLoading || verifyLoading}
                error={listsError}
                emptyMessage={
                    filter === 'all'
                        ? 'No documents yet for this provider.'
                        : `No ${filter} documents yet.`
                }
                toolbar={
                    canVerifyProviders && pendingDocuments.length > 0 ? (
                        <Button
                            type="button"
                            size="sm"
                            disabled={approvingAll || processingId !== null}
                            onClick={() => void handleApproveAll()}
                        >
                            {approvingAll ? (
                                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            {approvingAll
                                ? 'Approving…'
                                : `Approve all pending (${pendingDocuments.length})`}
                        </Button>
                    ) : undefined
                }
            />

            <Dialog
                open={modal !== null}
                onClose={closeModal}
                className="max-w-lg"
                scrollable={false}
            >
                <DialogHeader className="items-start gap-3">
                    <div>
                        <DialogTitle>
                            {modal === 'upload'
                                ? 'Upload verification document'
                                : modal === 'request'
                                  ? 'Request a document'
                                  : 'Send a shared document'}
                        </DialogTitle>
                        <DialogDescription className="mt-1">
                            {modal === 'upload'
                                ? 'Upload on behalf of the provider. It starts as pending until approved.'
                                : modal === 'request'
                                  ? 'The provider gets a push and can upload it from the app.'
                                  : 'The provider can download, acknowledge, or sign and return it.'}
                        </DialogDescription>
                    </div>
                    <button
                        type="button"
                        onClick={closeModal}
                        aria-label="Close"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </DialogHeader>

                <DialogBody>
                    {modalError ? (
                        <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                            {modalError}
                        </div>
                    ) : null}

                    {modal === 'upload' ? (
                        <form onSubmit={(event) => void handleUpload(event)} className="mt-4 space-y-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor="provider-doc-upload-type">Document type</Label>
                                <AdminDropdownSelect
                                    id="provider-doc-upload-type"
                                    value={uploadDocumentId}
                                    options={uploadOptions}
                                    onChange={setUploadDocumentId}
                                    placeholder="Select document type"
                                    disabled={modalBusy || uploadOptions.length === 0}
                                />
                                {uploadOptions.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">
                                        No active document types configured.
                                    </p>
                                ) : null}
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="provider-doc-upload-file">File</Label>
                                <input
                                    id="provider-doc-upload-file"
                                    type="file"
                                    accept="image/*,.pdf,.heic,.heif"
                                    disabled={modalBusy}
                                    onChange={(event) =>
                                        setUploadFile(event.target.files?.[0] ?? null)
                                    }
                                    className="block w-full text-sm text-text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground"
                                />
                                {uploadFile ? (
                                    <p className="text-xs text-muted-foreground">
                                        Selected: {uploadFile.name}
                                    </p>
                                ) : null}
                            </div>
                            <DialogFooter className="pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={closeModal}
                                    disabled={modalBusy}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={
                                        modalBusy || !uploadDocumentId || !uploadFile
                                    }
                                >
                                    {modalBusy ? (
                                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Upload className="mr-1.5 h-4 w-4" />
                                    )}
                                    {modalBusy ? 'Uploading…' : 'Upload'}
                                </Button>
                            </DialogFooter>
                        </form>
                    ) : null}

                    {modal === 'request' ? (
                        <form
                            onSubmit={(event) => void handleRequest(event)}
                            className="mt-4 space-y-4"
                        >
                            <div className="grid gap-1.5">
                                <Label htmlFor="provider-doc-request-type">Document type</Label>
                                <AdminDropdownSelect
                                    id="provider-doc-request-type"
                                    value={requestDocumentId}
                                    options={uploadOptions}
                                    onChange={setRequestDocumentId}
                                    placeholder="Select document type"
                                    disabled={modalBusy || uploadOptions.length === 0}
                                />
                                {uploadOptions.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">
                                        No active document types configured.
                                    </p>
                                ) : null}
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="provider-doc-request-note">Note (optional)</Label>
                                <textarea
                                    id="provider-doc-request-note"
                                    value={requestNote}
                                    onChange={(event) => setRequestNote(event.target.value)}
                                    rows={3}
                                    disabled={modalBusy}
                                    placeholder="Upload a renewed trade licence valid for 2026."
                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                />
                            </div>
                            <DialogFooter className="pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={closeModal}
                                    disabled={modalBusy}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={modalBusy || !requestDocumentId}
                                >
                                    {modalBusy ? (
                                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Send className="mr-1.5 h-4 w-4" />
                                    )}
                                    {modalBusy ? 'Requesting…' : 'Request document'}
                                </Button>
                            </DialogFooter>
                        </form>
                    ) : null}

                    {modal === 'share' ? (
                        <form
                            onSubmit={(event) => void handleShare(event)}
                            className="mt-4 space-y-4"
                        >
                            <div className="grid gap-1.5">
                                <Label htmlFor="provider-doc-share-doc">Document</Label>
                                <AdminDropdownSelect
                                    id="provider-doc-share-doc"
                                    value={shareDocumentId}
                                    options={shareOptions}
                                    onChange={(value) => {
                                        setShareDocumentId(value);
                                        setShareDeliveryType('');
                                    }}
                                    placeholder="Select a document"
                                    disabled={modalBusy || shareOptions.length === 0}
                                />
                                {shareOptions.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">
                                        No internal documents available. Upload a PDF in the
                                        document library first.
                                    </p>
                                ) : null}
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="provider-doc-share-action">
                                    Provider action
                                </Label>
                                <AdminDropdownSelect
                                    id="provider-doc-share-action"
                                    value={effectiveShareDeliveryType}
                                    options={[
                                        {
                                            value: 'keep_digital',
                                            label: 'Download and acknowledge',
                                            description: 'Provider confirms receipt',
                                        },
                                        {
                                            value: 'signature_required',
                                            label: 'Sign and return',
                                            description: 'Provider uploads a signed copy',
                                        },
                                    ]}
                                    onChange={setShareDeliveryType}
                                    disabled={modalBusy}
                                />
                                <p className="text-xs text-muted-foreground">
                                    Agreements default to “Sign and return”; you can change this per
                                    delivery.
                                </p>
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="provider-doc-share-note">
                                    Push message (optional)
                                </Label>
                                <textarea
                                    id="provider-doc-share-note"
                                    value={shareNote}
                                    onChange={(event) => setShareNote(event.target.value)}
                                    rows={3}
                                    disabled={modalBusy}
                                    placeholder="Please review and acknowledge the provider agreement."
                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                />
                            </div>
                            <DialogFooter className="pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={closeModal}
                                    disabled={modalBusy}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={modalBusy || !shareDocumentId}
                                >
                                    {modalBusy ? (
                                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Send className="mr-1.5 h-4 w-4" />
                                    )}
                                    {modalBusy ? 'Sending…' : 'Send document'}
                                </Button>
                            </DialogFooter>
                        </form>
                    ) : null}
                </DialogBody>
            </Dialog>
        </div>
    );
}
