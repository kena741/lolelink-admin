'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminFetch } from '@/lib/admin-api';
import { readFetchError } from '@/lib/gcp-api-error';

type UserKind = 'customer' | 'provider';

interface CreateAppUserModalProps {
    open: boolean;
    kind: UserKind;
    onClose: () => void;
    onCreated: (result: { id: string; temporaryPassword?: string }) => void;
}

interface FormState {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    password: string;
    admin_note: string;
}

const emptyForm: FormState = {
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    password: '',
    admin_note: '',
};

/** Ethiopia-only marketplace — dialing code is fixed. */
const ETHIOPIA_COUNTRY_CODE = '+251';

function clientTempPassword(length = 10): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function CreateAppUserModal({ open, kind, onClose, onCreated }: CreateAppUserModalProps) {
    const [form, setForm] = useState<FormState>(emptyForm);
    const [createAuth, setCreateAuth] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [createdPassword, setCreatedPassword] = useState<string | null>(null);
    const [createdId, setCreatedId] = useState<string | null>(null);
    const [smsNote, setSmsNote] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    const label = kind === 'customer' ? 'Customer' : 'Provider';
    const endpoint = kind === 'customer' ? '/api/admin/customers' : '/api/admin/providers';
    const allowLead = kind === 'provider';
    const isLead = allowLead && !createAuth;

    useEffect(() => {
        if (!open) return;
        setForm({ ...emptyForm, password: clientTempPassword() });
        setCreateAuth(true);
        setError(null);
        setCreatedPassword(null);
        setCreatedId(null);
        setSmsNote(null);
        setCopied(false);
    }, [open, kind]);

    function close() {
        if (saving) return;
        onClose();
    }

    async function handleSubmit(event: React.FormEvent) {
        event.preventDefault();
        if (createdId) {
            onCreated(
                createdPassword
                    ? { id: createdId, temporaryPassword: createdPassword }
                    : { id: createdId }
            );
            onClose();
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const response = await adminFetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                    kind === 'customer'
                        ? {
                              firstName: form.first_name.trim(),
                              lastName: form.last_name.trim(),
                              email: form.email.trim() || undefined,
                              phone: form.phone.trim() || undefined,
                              countryCode: ETHIOPIA_COUNTRY_CODE,
                              password: isLead ? undefined : form.password.trim() || undefined,
                          }
                        : {
                              firstName: form.first_name.trim(),
                              lastName: form.last_name.trim(),
                              email: form.email.trim() || undefined,
                              phoneNumber: form.phone.trim() || undefined,
                              countryCode: ETHIOPIA_COUNTRY_CODE,
                              password: isLead ? undefined : form.password.trim() || undefined,
                          }
                ),
            });
            if (!response.ok) throw new Error(await readFetchError(response.clone()));
            const payload = (await response.json().catch(() => ({}))) as {
                data?: { id?: string };
                id?: string;
                temporaryPassword?: string;
                temporary_password?: string;
                error?: string;
                sms?: { sent?: boolean; error?: string; recipient?: string | null };
            };
            const id = payload.data?.id ?? payload.id ?? '';
            payload.temporaryPassword = payload.temporaryPassword ?? payload.temporary_password;

            if (isLead && !payload.temporaryPassword) {
                setCreatedId(id);
                setCreatedPassword(null);
                setSmsNote('Lead saved — no login until you create Auth later.');
                return;
            }

            // 2xx means the account exists; fall back to the password we generated and sent.
            const temporaryPassword = payload.temporaryPassword || form.password.trim();
            setCreatedId(id || 'created');
            setCreatedPassword(temporaryPassword || null);
            if (payload.sms?.sent) {
                setSmsNote(`Login SMS sent to ${payload.sms.recipient || 'phone'}.`);
            } else {
                setSmsNote(
                    payload.sms?.error
                        ? `Account created, but SMS failed: ${payload.sms.error}`
                        : 'Account created, but SMS was not sent.'
                );
            }
        } catch (submitError: unknown) {
            setError(submitError instanceof Error ? submitError.message : 'Create failed');
        } finally {
            setSaving(false);
        }
    }

    async function copyPassword() {
        if (!createdPassword) return;
        try {
            await navigator.clipboard.writeText(createdPassword);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        } catch {
            setError('Could not copy password');
        }
    }

    const done = Boolean(createdId);

    return (
        <Dialog open={open} onClose={close}>
            <DialogHeader>
                <DialogTitle>
                    {done
                        ? createdPassword
                            ? `${label} created`
                            : `${label} lead saved`
                        : `Add ${label}`}
                </DialogTitle>
            </DialogHeader>
            <DialogDescription>
                {done
                    ? createdPassword
                        ? 'Copy the temporary password now — it will not be shown again.'
                        : 'No Auth login was created for this lead.'
                    : isLead
                      ? 'Saves a provider profile without Auth. They cannot sign in until registered.'
                      : `Creates a login for this ${label.toLowerCase()} with a temporary password. Email is optional — phone is used for login.`}
            </DialogDescription>

            <form onSubmit={(event) => void handleSubmit(event)} className="mt-4 space-y-3">
                {!done ? (
                    <>
                        {allowLead ? (
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => setCreateAuth(true)}
                                    disabled={saving}
                                    className={
                                        createAuth
                                            ? 'inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground'
                                            : 'inline-flex h-8 items-center rounded-md border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted'
                                    }
                                >
                                    With login
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCreateAuth(false)}
                                    disabled={saving}
                                    className={
                                        !createAuth
                                            ? 'inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground'
                                            : 'inline-flex h-8 items-center rounded-md border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted'
                                    }
                                >
                                    Lead (no Auth)
                                </button>
                            </div>
                        ) : null}
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="grid gap-1.5">
                                <Label htmlFor="create-user-first">First name</Label>
                                <Input
                                    id="create-user-first"
                                    value={form.first_name}
                                    onChange={(e) => setForm((prev) => ({ ...prev, first_name: e.target.value }))}
                                    required
                                    disabled={saving}
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="create-user-last">Last name</Label>
                                <Input
                                    id="create-user-last"
                                    value={form.last_name}
                                    onChange={(e) => setForm((prev) => ({ ...prev, last_name: e.target.value }))}
                                    disabled={saving}
                                />
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="create-user-email">Email (optional)</Label>
                            <Input
                                id="create-user-email"
                                type="email"
                                value={form.email}
                                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                                disabled={saving}
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="create-user-phone">Phone</Label>
                            <Input
                                id="create-user-phone"
                                value={form.phone}
                                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                                placeholder="9xxxxxxxx"
                                required
                                disabled={saving}
                            />
                        </div>
                        {allowLead ? (
                            <div className="grid gap-1.5">
                                <Label htmlFor="create-user-note">Admin note (optional)</Label>
                                <textarea
                                    id="create-user-note"
                                    value={form.admin_note}
                                    onChange={(e) => setForm((prev) => ({ ...prev, admin_note: e.target.value }))}
                                    disabled={saving}
                                    rows={3}
                                    placeholder="e.g. housemaid, Bole, referred by…"
                                    className="flex min-h-[72px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                />
                            </div>
                        ) : null}
                        {!isLead ? (
                            <div className="grid gap-1.5">
                                <Label htmlFor="create-user-password">Temporary password</Label>
                                <div className="flex gap-2">
                                    <Input
                                        id="create-user-password"
                                        value={form.password}
                                        onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                                        required
                                        minLength={6}
                                        disabled={saving}
                                        className="font-mono"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={saving}
                                        onClick={() => setForm((prev) => ({ ...prev, password: clientTempPassword() }))}
                                        aria-label="Regenerate password"
                                    >
                                        <RefreshCw className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        ) : null}
                    </>
                ) : createdPassword ? (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
                        <p className="text-sm text-emerald-900">
                            Share this password with the {label.toLowerCase()} so they can sign in.
                        </p>
                        <div className="flex items-center gap-2">
                            <code className="flex-1 rounded-md border border-emerald-100 bg-white px-3 py-2 font-mono text-sm">
                                {createdPassword}
                            </code>
                            <Button type="button" variant="outline" onClick={() => void copyPassword()}>
                                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                            </Button>
                        </div>
                        {smsNote ? (
                            <p className="text-xs text-emerald-900/80">{smsNote}</p>
                        ) : null}
                    </div>
                ) : (
                    <div className="rounded-md border border-border bg-muted/40 p-3">
                        <p className="text-sm text-foreground">{smsNote || 'Lead saved.'}</p>
                    </div>
                )}

                {error && (
                    <div className="rounded-md bg-red-50 p-3 text-sm text-red-600">{error}</div>
                )}

                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={close} disabled={saving}>
                        {done ? 'Close' : 'Cancel'}
                    </Button>
                    <Button type="submit" disabled={saving}>
                        {saving
                            ? 'Creating…'
                            : done
                              ? 'Done'
                              : isLead
                                ? 'Save lead'
                                : `Create ${label.toLowerCase()}`}
                    </Button>
                </DialogFooter>
            </form>
        </Dialog>
    );
}
