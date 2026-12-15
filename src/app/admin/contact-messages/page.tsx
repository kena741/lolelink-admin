'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Pencil, X } from 'lucide-react';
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
                                                {canWriteContact ? <TableHead className="text-right">Actions</TableHead> : null}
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
                                                    {canWriteContact ? (
                                                        <TableCell className="text-right">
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
                                                        </TableCell>
                                                    ) : null}
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            ) : null}
                        </AdminTableShell>
            </AdminShell>
        </>
    );
};

export default ContactMessagesPage;
