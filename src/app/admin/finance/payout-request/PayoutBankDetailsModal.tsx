'use client';

import { useEffect, useState } from 'react';
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { adminFetch } from '@/lib/admin-api';
import { cn } from '@/lib/utils';
import type { PayoutRequest } from '@/features/payout/payoutSlice';

interface PayoutBankDetailsModalProps {
    open: boolean;
    request: PayoutRequest | null;
    onClose: () => void;
    onSaved: () => void;
}

const EMPTY_FORM = {
    bankName: '',
    accountNumber: '',
    holderName: '',
    swiftCode: '',
    branchCity: '',
    methodCode: 'cbe',
};

export function PayoutBankDetailsModal({ open, request, onClose, onSaved }: PayoutBankDetailsModalProps) {
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setError(null);
        setSaving(false);
        setForm({
            ...EMPTY_FORM,
            bankName: request?.bankDetails?.bankName ?? '',
            accountNumber: request?.bankDetails?.accountNumber ?? '',
            holderName: request?.bankDetails?.holderName ?? '',
            swiftCode: request?.bankDetails?.swiftCode ?? '',
            branchCity: request?.bankDetails?.branchCity ?? '',
        });
    }, [open, request]);

    const canSubmit =
        Boolean(request?.providerId) &&
        form.bankName.trim().length > 0 &&
        form.accountNumber.trim().length > 0 &&
        !saving;

    async function handleSubmit() {
        if (!canSubmit || !request) return;
        setSaving(true);
        setError(null);
        try {
            const response = await adminFetch('/api/payout/provider-payment-methods-upsert', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    providerId: request.providerId,
                    bankName: form.bankName.trim(),
                    accountNumber: form.accountNumber.trim(),
                    holderName: form.holderName.trim() || null,
                    swiftCode: form.swiftCode.trim() || null,
                    branchCity: form.branchCity.trim() || null,
                    methodCode: form.methodCode.trim() || 'cbe',
                    isDefault: true,
                }),
            });
            const payload = (await response.json().catch(() => null)) as { error?: string } | null;
            if (!response.ok) throw new Error(payload?.error || 'Failed to save bank details');
            setSaving(false);
            onSaved();
            onClose();
        } catch (saveError: unknown) {
            setSaving(false);
            setError(saveError instanceof Error ? saveError.message : 'Failed to save bank details');
        }
    }

    function field(
        id: keyof typeof EMPTY_FORM,
        label: string,
        placeholder: string,
        required = false
    ) {
        return (
            <div>
                <label className="mb-1 block text-sm font-medium text-gray-900" htmlFor={id}>
                    {label}
                    {required ? ' *' : ''}
                </label>
                <input
                    id={id}
                    value={form[id]}
                    onChange={(event) => setForm((current) => ({ ...current, [id]: event.target.value }))}
                    placeholder={placeholder}
                    disabled={saving}
                    className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
            </div>
        );
    }

    return (
        <Dialog open={open} onClose={onClose} className="max-w-lg p-0" scrollable>
            <DialogHeader className="border-b border-gray-100 px-5 py-4">
                <DialogTitle>Add provider bank details</DialogTitle>
                <p className="mt-1 text-sm text-gray-600">
                    {request?.provider_name || 'Provider'} · default bank account for payouts
                </p>
            </DialogHeader>

            <DialogBody className="space-y-3 px-5 py-4">
                {error ? (
                    <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                        {error}
                    </p>
                ) : null}
                {field('bankName', 'Bank name', 'Commercial Bank of Ethiopia', true)}
                {field('accountNumber', 'Account number', '1000123456789', true)}
                {field('holderName', 'Account holder name', 'Full name on the account')}
                {field('methodCode', 'Bank code', 'cbe')}
                {field('swiftCode', 'SWIFT code', 'CBETETAA')}
                {field('branchCity', 'Branch city', 'Addis Ababa')}
            </DialogBody>

            <DialogFooter className="border-t border-gray-100 px-5 py-3">
                <button
                    type="button"
                    onClick={onClose}
                    disabled={saving}
                    className={cn(secondaryButtonClassName, saving && 'opacity-50')}
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    disabled={!canSubmit}
                    className={cn(primaryButtonClassName, !canSubmit && 'cursor-not-allowed opacity-50')}
                >
                    {saving ? 'Saving…' : 'Save bank details'}
                </button>
            </DialogFooter>
        </Dialog>
    );
}

const primaryButtonClassName =
    'inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

const secondaryButtonClassName =
    'inline-flex h-9 items-center rounded-md border border-border bg-card px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
