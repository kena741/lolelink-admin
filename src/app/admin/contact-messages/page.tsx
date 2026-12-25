'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Pencil, X, Eye } from 'lucide-react';
import AdminPageHeader, { adminHeaderButtonClassName } from '@/components/AdminPageHeader';
import { adminFetch } from '@/lib/admin-api';
import {
    AdminErrorAlert,
    AdminFilterPanel,
    AdminLoadingRow,
    AdminSearchInput,
    AdminShell,
} from '@/components/admin/admin-layout';
import { AdminDataTableEmpty, AdminTableShell } from '@/components/admin/data-table';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';

interface ContactMessageRow {
    id: string;
    name?: string | null;
    email?: string | null;
    subject?: string | null;
    message?: string | null;
    created_at?: string | null;
}

function formatDate(value?: string | null): string {
    if (!value) return 'Unknown date';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return 'Unknown date';
    return parsed.toLocaleString();
}

const ContactMessagesPage = () => {
    const { canWriteContact } = useAdminPermissions();
    const [messages, setMessages] = useState<ContactMessageRow[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editSubject, setEditSubject] = useState('');
    const [editMessage, setEditMessage] = useState('');
    const [savingId, setSavingId] = useState<string | null>(null);
    const [viewingId, setViewingId] = useState<string | null>(null);
    const [viewing, setViewing] = useState<ContactMessageRow | null>(null);
    const [viewLoading, setViewLoading] = useState(false);
    const [viewError, setViewError] = useState<string | null>(null);

    function startEdit(item: ContactMessageRow) {
        setEditingId(item.id);
        setEditSubject(item.subject ?? '');
        setEditMessage(item.message ?? '');
        setError(null);
    }

    function cancelEdit() {
        setEditingId(null);
        setEditSubject('');
        setEditMessage('');
    }

    async function saveEdit(id: string) {
        setSavingId(id);
        setError(null);
        try {
            const response = await adminFetch(
                `/api/contact-messages/${encodeURIComponent(id)}`,
                {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        subject: editSubject.trim() || null,
                        message: editMessage.trim() || null,
                    }),
                }
            );
            const payload = (await response.json().catch(() => null)) as {
                data?: ContactMessageRow;
                error?: string;
            } | null;
            if (!response.ok) throw new Error(payload?.error || 'Failed to update message');

            const updated = payload?.data;
            setMessages((current) =>
                current.map((row) =>
                    row.id === id
                        ? {
                              ...row,
                              subject:
                                  updated?.subject ?? (editSubject.trim() || null),
                              message:
                                  updated?.message ?? (editMessage.trim() || null),
                          }
                        : row
                )
            );
            cancelEdit();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to update message');
        } finally {
            setSavingId(null);
        }
    }

    async function openMessage(item: ContactMessageRow) {
        setViewingId(item.id);
        setViewing(null);
        setViewError(null);
        setViewLoading(true);
        try {
            const response = await adminFetch(`/api/contact-messages/${encodeURIComponent(item.id)}`);
            const payload = (await response.json().catch(() => null)) as {
                data?: ContactMessageRow;
                error?: string;
            } | null;
            if (!response.ok) throw new Error(payload?.error || 'Failed to load message');
            setViewing(payload?.data ?? item);
        } catch (loadError: unknown) {
            setViewError(loadError instanceof Error ? loadError.message : 'Failed to load message');
        } finally {
            setViewLoading(false);
        }
    }

    async function fetchMessages() {
        setLoading(true);
        setError(null);
        try {
            const response = await adminFetch('/api/contact-messages', { method: 'GET' });
            const payload = (await response.json()) as {
                data?: ContactMessageRow[];
                error?: string;
            };
            if (!response.ok)
                throw new Error(payload.error || 'Failed to load messages');
            setMessages(payload.data ?? []);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Failed to load messages';
            setMessages([]);
            setError(message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        fetchMessages();
    }, []);

    const filteredMessages = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();
        if (!normalizedQuery) return messages;
        return messages.filter((item) =>
            (item.name || '').toLowerCase().includes(normalizedQuery)
            || (item.email || '').toLowerCase().includes(normalizedQuery)
            || (item.subject || '').toLowerCase().includes(normalizedQuery)
            || (item.message || '').toLowerCase().includes(normalizedQuery)
        );
    }, [messages, query]);

    return (
        <>
            <AdminShell>
                        <AdminPageHeader
                            title="Contact Messages"
                            breadcrumbs={[
                                { label: 'Dashboard', href: '/admin/dashboard' },
                                { label: 'Contact Messages' },
                            ]}
                            actions={
                                <button
                                    type="button"
                                    onClick={fetchMessages}
                                    className={adminHeaderButtonClassName()}
                                >
                                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                                    Refresh
                                </button>
                            }
                        />

                        <AdminFilterPanel>
                            <AdminSearchInput
                                value={query}
                                onChange={setQuery}
                                placeholder="Search by name, email, subject, message..."
                            />
                        </AdminFilterPanel>

                        {loading ? <AdminLoadingRow label="Loading messages…" /> : null}
                        {error ? <AdminErrorAlert message={error} /> : null}

                        <AdminTableShell>
                            {!loading && filteredMessages.length === 0 ? (
                                <AdminDataTableEmpty
                                    title="No messages found"
                                    description="Contact form submissions will appear here"
                                />
                            ) : !loading ? (
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Name</TableHead>
                                                <TableHead>Email</TableHead>
                                                <TableHead>Subject</TableHead>
                                                <TableHead>Message</TableHead>
                                                <TableHead>Date</TableHead>
                                                <TableHead className="text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {filteredMessages.map((item) => (
                                                <TableRow key={item.id} className="align-top">
                                                    <TableCell className="font-medium">{item.name || 'Unknown'}</TableCell>
                                                    <TableCell>{item.email || 'No email'}</TableCell>
                                                    <TableCell>
                                                        {editingId === item.id ? (
                                                            <Input
                                                                value={editSubject}
                                                                onChange={(e) => setEditSubject(e.target.value)}
                                                                placeholder="Subject"
                                                                className="h-9 min-w-[180px]"
                                                                disabled={savingId === item.id}
                                                            />
                                                        ) : (
                                                            item.subject || 'No subject'
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="max-w-[440px]">
                                                        {editingId === item.id ? (
                                                            <textarea
                                                                value={editMessage}
                                                                onChange={(e) => setEditMessage(e.target.value)}
                                                                rows={4}
                                                                placeholder="Message"
                                                                className="w-full min-w-[260px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                                                                disabled={savingId === item.id}
                                                            />
                                                        ) : (
                                                            <p className="whitespace-pre-wrap">
                                                                {item.message || 'No message'}
                                                            </p>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="whitespace-nowrap">{formatDate(item.created_at)}</TableCell>
                                                    <TableCell className="text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => void openMessage(item)}
                                                                className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-xs font-medium hover:bg-muted"
                                                            >
                                                                <Eye className="h-3.5 w-3.5" />
                                                                View
                                                            </button>
                                                            {canWriteContact ? (
                                                                <>
                                                            {editingId === item.id ? (
                                                                <div className="flex items-center justify-end gap-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => void saveEdit(item.id)}
                                                                        disabled={savingId === item.id}
                                                                        className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-60"
                                                                    >
                                                                        {savingId === item.id ? 'Saving…' : 'Save'}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={cancelEdit}
                                                                        disabled={savingId === item.id}
                                                                        className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-xs font-medium"
                                                                    >
                                                                        <X className="h-3.5 w-3.5" />
                                                                        Cancel
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => startEdit(item)}
                                                                    className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-xs font-medium hover:bg-muted"
                                                                >
                                                                    <Pencil className="h-3.5 w-3.5" />
                                                                    Edit
                                                                </button>
                                                            )}
                                                                </>
                                                            ) : null}
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            ) : null}
                        </AdminTableShell>
                    <Dialog
                        open={viewingId !== null}
                        onClose={() => {
                            setViewingId(null);
                            setViewing(null);
                            setViewError(null);
                        }}
                        className="max-w-lg p-0"
                        scrollable
                    >
                        <DialogHeader className="border-b border-gray-100 px-5 py-4">
                            <DialogTitle>Contact message</DialogTitle>
                        </DialogHeader>
                        <DialogBody className="space-y-3 px-5 py-4">
                            {viewLoading ? <p className="text-sm text-gray-600">Loading…</p> : null}
                            {viewError ? <p className="text-sm text-destructive">{viewError}</p> : null}
                            {viewing ? (
                                <div className="space-y-3 text-sm">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">From</p>
                                        <p className="mt-1 font-medium text-gray-900">{viewing.name || 'Unknown'}</p>
                                        <p className="text-gray-600">{viewing.email || 'No email'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Subject</p>
                                        <p className="mt-1 text-gray-900">{viewing.subject || 'No subject'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Message</p>
                                        <p className="mt-1 whitespace-pre-wrap text-gray-900">{viewing.message || 'No message'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Received</p>
                                        <p className="mt-1 text-gray-900">{formatDate(viewing.created_at)}</p>
                                    </div>
                                </div>
                            ) : null}
                        </DialogBody>
                        <DialogFooter className="border-t border-gray-100 px-5 py-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setViewingId(null);
                                    setViewing(null);
                                    setViewError(null);
                                }}
                                className="inline-flex h-9 items-center rounded-md border border-input px-4 text-sm font-semibold"
                            >
                                Close
                            </button>
                        </DialogFooter>
                    </Dialog>

            </AdminShell>
        </>
    );
};

export default ContactMessagesPage;
