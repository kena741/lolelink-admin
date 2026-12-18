'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchProviderById, initiateActivationPayment } from '@/features/provider/providerSlice';
import { adminFetch } from '@/lib/admin-api';
import {
    DEFAULT_SERVICE_POSTING_TIERS,
    formatServicePostingTierLabel,
    parseServicePostingTiers,
} from '@/lib/service-posting-tiers';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';

interface ActivationPaymentModalProps {
    open: boolean;
    onClose: () => void;
    providerId: string;
    providerName: string;
}

type ModalView = 'main' | 'verify' | 'manual' | 'reconcile';

interface DebugLog {
    time: string;
    action: string;
    response: unknown;
}

interface ReconcilePreview {
    email_matches?: boolean;
    tier_amount?: number;
    service_tier_max?: number;
    wallet_credit?: string;
    payment?: {
        tx_ref?: string;
        reference?: string | null;
        trans_id?: string | null;
        amount?: number;
        charge?: number;
        email?: string | null;
        status?: string;
        created_at?: string | null;
        source?: string;
    };
}

export function ActivationPaymentModal({ open, onClose, providerId, providerName }: ActivationPaymentModalProps) {
    const dispatch = useAppDispatch();
    const { canWriteFinance, canWriteProviders } = useAdminPermissions();
    const canMarkPaidManually = canWriteFinance || canWriteProviders;
    const tiersFromSettings = useAppSelector((s) => s.settings.settings?.constants?.service_posting_tiers);
    const tiers = useMemo(
        () => (tiersFromSettings?.length ? parseServicePostingTiers(tiersFromSettings) : DEFAULT_SERVICE_POSTING_TIERS),
        [tiersFromSettings]
    );
    const defaultPrice = useMemo(
        () => (tiers.find((tier) => tier.total_price === 499) ?? tiers[0]).total_price,
        [tiers]
    );
    const [selectedPrice, setSelectedPrice] = useState(defaultPrice);

    const [view, setView] = useState<ModalView>('main');
    const [txRef, setTxRef] = useState('');
    const [note, setNote] = useState('');
    const [receiptRef, setReceiptRef] = useState('');
    const [reconcilePreview, setReconcilePreview] = useState<ReconcilePreview | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [debugLogs, setDebugLogs] = useState<DebugLog[]>([]);
    const [showDebug, setShowDebug] = useState(true);

    useEffect(() => {
        if (!open) return;
        setSelectedPrice(defaultPrice);
    }, [open, defaultPrice]);

    const addDebugLog = (action: string, response: unknown) => {
        setDebugLogs((prev) => [
            { time: new Date().toLocaleTimeString(), action, response },
            ...prev,
        ]);
    };

    const handlePayViaChapa = async () => {
        setLoading(true);
        setError(null);
        addDebugLog('initiateActivationPayment', { providerId, feeAmount: selectedPrice, status: 'calling...' });
        try {
            const result = await dispatch(
                initiateActivationPayment({ providerId, feeAmount: selectedPrice })
            ).unwrap();
            addDebugLog('initiateActivationPayment SUCCESS', result);
            window.open(result.checkout_url, '_blank');
            setView('verify');
        } catch (err: unknown) {
            addDebugLog('initiateActivationPayment ERROR', err);
            const message = typeof err === 'string' ? err : 'Failed to initialize payment';
            setError(message);
        } finally {
            setLoading(false);
        }
    };

    const handleVerify = async () => {
        setLoading(true);
        setError(null);
        setSuccessMessage(null);
        addDebugLog('verifyActivationPayment', { providerId, status: 'calling...' });

        try {
            const rawResponse = await adminFetch('/api/provider/activate-payment/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ providerId }),
            });
            const rawData = await rawResponse.json();
            addDebugLog(`verify API (${rawResponse.status})`, rawData);

            if (!rawResponse.ok) {
                setError(rawData.error || `API returned ${rawResponse.status}`);
                setLoading(false);
                return;
            }

            if (rawData.status === 'pending') {
                setError(rawData.message || 'Payment not yet confirmed');
                setLoading(false);
                return;
            }

            if (rawData.wallet_error) {
                setError(`Provider activated but wallet_transaction insert failed: ${rawData.wallet_error}`);
                addDebugLog('wallet_transaction INSERT FAILED', rawData);
                setLoading(false);
                return;
            }

            if (rawData.wallet_skipped) {
                addDebugLog('wallet_transaction SKIPPED', rawData);
            }

            await dispatch(fetchProviderById(providerId)).unwrap();
            addDebugLog('provider reloaded after verify', { providerId });
            setSuccessMessage(
                rawData.wallet_skipped
                    ? 'Payment verified. Existing customer wallet top-up was used — no duplicate wallet credit was created.'
                    : 'Payment verified successfully! Provider account is now active.'
            );
            setTimeout(() => resetAndClose(), 2000);
        } catch (err: unknown) {
            addDebugLog('verifyActivationPayment ERROR', err);
            const message = typeof err === 'string' ? err : 'Verification failed';
            setError(message);
        } finally {
            setLoading(false);
        }
    };

    const handleManualMark = async () => {
        setLoading(true);
        setError(null);
        addDebugLog('markActivationPaid (manual)', {
            providerId,
            feeAmount: selectedPrice,
            txRef,
            note,
            status: 'calling...',
        });

        try {
            const rawResponse = await adminFetch('/api/provider/activate-payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    providerId,
                    mode: 'manual',
                    feeAmount: selectedPrice,
                    txRef: txRef.trim() || undefined,
                    note: note.trim() || undefined,
                }),
            });
            const rawData = await rawResponse.json();
            addDebugLog(`manual API (${rawResponse.status})`, rawData);

            if (!rawResponse.ok) {
                setError(rawData.error || `API returned ${rawResponse.status}`);
                setLoading(false);
                return;
            }

            if (rawData.wallet_error) {
                setError(`Provider activated but wallet_transaction insert failed: ${rawData.wallet_error}`);
                setLoading(false);
                return;
            }

            if (rawData.wallet_skipped) {
                addDebugLog('wallet_transaction SKIPPED', rawData);
            }

            await dispatch(fetchProviderById(providerId)).unwrap();
            addDebugLog('markActivationPaid SUCCESS', { providerId });
            if (rawData.wallet_skipped) {
                setSuccessMessage('Activation confirmed using existing customer wallet top-up. No duplicate wallet credit was created.');
                setTimeout(() => resetAndClose(), 2000);
                return;
            }
            resetAndClose();
        } catch (err: unknown) {
            addDebugLog('markActivationPaid ERROR', err);
            const message = typeof err === 'string' ? err : 'Failed to mark activation as paid';
            setError(message);
        } finally {
            setLoading(false);
        }
    };

    const handleReconcileLookup = async () => {
        const ref = receiptRef.trim();
        if (!ref) {
            setError('Paste a Telebirr / Chapa receipt or transaction reference first');
            return;
        }
        setLoading(true);
        setError(null);
        setSuccessMessage(null);
        setReconcilePreview(null);
        addDebugLog('reconcile lookup', { providerId, receiptRef: ref, status: 'calling...' });
        try {
            const rawResponse = await adminFetch('/api/provider/activate-payment/reconcile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ providerId, txRef: ref, feeAmount: selectedPrice }),
            });
            const rawData = (await rawResponse.json()) as ReconcilePreview & { error?: string; status?: string };
            addDebugLog(`reconcile lookup (${rawResponse.status})`, rawData);
            if (!rawResponse.ok) {
                setError(rawData.error || `API returned ${rawResponse.status}`);
                return;
            }
            setReconcilePreview(rawData);
            if (rawData.email_matches === false) {
                setError('Chapa payer email does not match this provider. Confirm you have the right receipt.');
            }
        } catch (err: unknown) {
            addDebugLog('reconcile lookup ERROR', err);
            setError(typeof err === 'string' ? err : 'Lookup failed');
        } finally {
            setLoading(false);
        }
    };

    const handleReconcileConfirm = async () => {
        const ref = receiptRef.trim();
        if (!ref || !reconcilePreview) return;
        setLoading(true);
        setError(null);
        addDebugLog('reconcile confirm', { providerId, receiptRef: ref, status: 'calling...' });
        try {
            const rawResponse = await adminFetch('/api/provider/activate-payment/reconcile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ providerId, txRef: ref, feeAmount: selectedPrice }),
            });
            const rawData = (await rawResponse.json()) as ReconcilePreview & {
                error?: string;
                wallet_error?: string;
                status?: string;
            };
            addDebugLog(`reconcile confirm (${rawResponse.status})`, rawData);
            if (!rawResponse.ok) {
                setError(rawData.error || `API returned ${rawResponse.status}`);
                return;
            }
            if (rawData.wallet_error) {
                setError(`Provider activated but wallet insert failed: ${rawData.wallet_error}`);
                await dispatch(fetchProviderById(providerId)).unwrap();
                return;
            }
            await dispatch(fetchProviderById(providerId)).unwrap();
            setSuccessMessage('Activation reconciled from Chapa receipt. Provider is now active.');
            setTimeout(() => resetAndClose(), 1500);
        } catch (err: unknown) {
            addDebugLog('reconcile confirm ERROR', err);
            setError(typeof err === 'string' ? err : 'Confirm failed');
        } finally {
            setLoading(false);
        }
    };

    const resetAndClose = () => {
        setView('main');
        setTxRef('');
        setNote('');
        setReceiptRef('');
        setReconcilePreview(null);
        setError(null);
        setSuccessMessage(null);
        setSelectedPrice(defaultPrice);
        onClose();
    };

    const handleClose = () => {
        if (loading) return;
        resetAndClose();
    };

    return (
        <Dialog open={open} onClose={handleClose}>
            <DialogHeader>
                <DialogTitle>
                    {view === 'main' && 'Pay Activation Fee'}
                    {view === 'verify' && 'Verify Chapa Payment'}
                    {view === 'manual' && 'Mark Activation as Paid'}
                    {view === 'reconcile' && 'Reconcile from Receipt'}
                </DialogTitle>
            </DialogHeader>
            <DialogDescription>
                {view === 'main' && (
                    <>Pay the activation fee for <span className="font-semibold text-card-foreground">{providerName}</span> via Chapa checkout.</>
                )}
                {view === 'verify' && (
                    <>Complete the payment in the Chapa tab, then click verify to confirm.</>
                )}
                {view === 'manual' && (
                    <>Manually confirm that <span className="font-semibold text-card-foreground">{providerName}</span> has paid the activation fee.</>
                )}
                {view === 'reconcile' && (
                    <>Paste Telebirr / Chapa receipt ref (e.g. <span className="font-mono">DJR2CU06OA</span>) to look up and activate <span className="font-semibold text-card-foreground">{providerName}</span>.</>
                )}
            </DialogDescription>

            <div className="mt-4 rounded-md border border-border bg-muted/50 p-3 space-y-2">
                <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Provider ID</span>
                    <span className="font-mono text-xs text-card-foreground">{providerId}</span>
                </div>
                {(view === 'main' || view === 'manual') && (
                    <div className="space-y-2 pt-1">
                        <span className="text-sm text-muted-foreground">Activation plan</span>
                        <div className="grid gap-2">
                            {tiers.map((tier) => {
                                const selected = Math.abs(tier.total_price - selectedPrice) < 0.01;
                                return (
                                    <label
                                        key={tier.total_price}
                                        className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors ${
                                            selected
                                                ? 'border-primary bg-background'
                                                : 'border-border bg-background/60 hover:bg-background'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="activation-tier"
                                            className="h-4 w-4"
                                            checked={selected}
                                            disabled={loading}
                                            onChange={() => setSelectedPrice(tier.total_price)}
                                        />
                                        <span className="font-medium text-card-foreground">
                                            {formatServicePostingTierLabel(tier)}
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                )}
                {view === 'verify' && (
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Selected Fee</span>
                        <span className="font-semibold text-card-foreground">ETB {selectedPrice}</span>
                    </div>
                )}
            </div>

            {view === 'main' && (
                <div className="mt-4 flex flex-col gap-3">
                    <Button onClick={handlePayViaChapa} disabled={loading} className="w-full">
                        {loading ? 'Initializing...' : `Pay ETB ${selectedPrice} via Chapa`}
                    </Button>
                    {canMarkPaidManually && (
                        <>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setError(null);
                                    setReconcilePreview(null);
                                    setView('reconcile');
                                }}
                                disabled={loading}
                                className="w-full"
                            >
                                Reconcile from Receipt
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => { setError(null); setView('manual'); }}
                                disabled={loading}
                                className="w-full"
                            >
                                Mark as Paid Manually
                            </Button>
                        </>
                    )}
                </div>
            )}

            {view === 'verify' && (
                <div className="mt-4 flex flex-col gap-3">
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        A Chapa checkout tab has been opened. Complete the payment there, then come back and click &quot;Verify Payment&quot;.
                    </div>
                    <Button onClick={handleVerify} disabled={loading} className="w-full">
                        {loading ? 'Verifying...' : 'Verify Payment'}
                    </Button>
                    <Button
                        variant="outline"
                        onClick={handlePayViaChapa}
                        disabled={loading}
                        className="w-full"
                    >
                        Reopen Chapa Checkout
                    </Button>
                </div>
            )}

            {view === 'manual' && (
                <div className="mt-4 grid gap-3">
                    <div className="grid gap-1.5">
                        <Label htmlFor="activation-tx-ref">Transaction Reference (optional)</Label>
                        <Input
                            id="activation-tx-ref"
                            value={txRef}
                            onChange={(e) => setTxRef(e.target.value)}
                            placeholder="e.g. bank receipt number"
                            disabled={loading}
                        />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="activation-note">Admin Note (optional)</Label>
                        <Input
                            id="activation-note"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="e.g. paid via CBE transfer"
                            disabled={loading}
                        />
                    </div>
                </div>
            )}

            {view === 'reconcile' && (
                <div className="mt-4 grid gap-3">
                    <div className="grid gap-1.5">
                        <Label htmlFor="activation-receipt-ref">Receipt / Chapa reference</Label>
                        <Input
                            id="activation-receipt-ref"
                            value={receiptRef}
                            onChange={(e) => {
                                setReceiptRef(e.target.value);
                                setReconcilePreview(null);
                            }}
                            placeholder="DJR2CU06OA or APhKG6Zij8GM or activation_…"
                            disabled={loading}
                        />
                    </div>
                    {reconcilePreview?.payment && (
                        <div className="rounded-md border border-border bg-muted/40 p-3 text-sm space-y-1.5">
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">Amount</span>
                                <span className="font-medium">
                                    ETB {reconcilePreview.payment.amount}
                                    {typeof reconcilePreview.payment.charge === 'number'
                                        ? ` (fee ${reconcilePreview.payment.charge})`
                                        : ''}
                                </span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">Wallet credit</span>
                                <span className="font-medium">ETB {reconcilePreview.wallet_credit}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">Tier</span>
                                <span className="font-medium">
                                    ETB {reconcilePreview.tier_amount} · max {reconcilePreview.service_tier_max}
                                </span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">Payer email</span>
                                <span className="font-medium break-all">{reconcilePreview.payment.email || '—'}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">tx_ref</span>
                                <span className="font-mono text-xs break-all">{reconcilePreview.payment.tx_ref}</span>
                            </div>
                            {(reconcilePreview.payment.trans_id || reconcilePreview.payment.reference) && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-muted-foreground">Refs</span>
                                    <span className="font-mono text-xs break-all text-right">
                                        {[reconcilePreview.payment.trans_id, reconcilePreview.payment.reference]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">Email match</span>
                                <span
                                    className={
                                        reconcilePreview.email_matches
                                            ? 'font-semibold text-emerald-700'
                                            : 'font-semibold text-red-700'
                                    }
                                >
                                    {reconcilePreview.email_matches ? 'Yes' : 'No'}
                                </span>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {successMessage && (
                <div className="mt-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-700">
                    {successMessage}
                </div>
            )}

            {error && (
                <div className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-600">
                    {error}
                </div>
            )}

            <div className="mt-3 border-t border-border pt-3">
                <button
                    onClick={() => setShowDebug((v) => !v)}
                    className="text-xs font-mono text-muted-foreground hover:text-card-foreground transition-colors"
                >
                    {showDebug ? '▼' : '▶'} Debug Logs ({debugLogs.length})
                </button>
                {showDebug && (
                    <div className="mt-2 max-h-50 overflow-y-auto rounded-md border border-border bg-gray-950 p-2 space-y-2">
                        {debugLogs.length === 0 && (
                            <p className="text-xs font-mono text-gray-500">No logs yet. Click an action to see responses.</p>
                        )}
                        {debugLogs.map((log, i) => (
                            <div key={i} className="text-xs font-mono">
                                <div className="text-gray-400">[{log.time}] <span className="text-cyan-400">{log.action}</span></div>
                                <pre className="text-green-400 whitespace-pre-wrap break-all mt-0.5">
                                    {typeof log.response === 'string' ? log.response : JSON.stringify(log.response, null, 2)}
                                </pre>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {view === 'manual' && (
                <DialogFooter>
                    <Button
                        variant="ghost"
                        onClick={() => { setError(null); setView('main'); }}
                        disabled={loading}
                    >
                        Back
                    </Button>
                    <Button onClick={handleManualMark} disabled={loading}>
                        {loading ? 'Processing...' : `Confirm ETB ${selectedPrice}`}
                    </Button>
                </DialogFooter>
            )}

            {view === 'reconcile' && (
                <DialogFooter>
                    <Button
                        variant="ghost"
                        onClick={() => {
                            setError(null);
                            setReconcilePreview(null);
                            setView('main');
                        }}
                        disabled={loading}
                    >
                        Back
                    </Button>
                    {!reconcilePreview ? (
                        <Button onClick={() => void handleReconcileLookup()} disabled={loading || !receiptRef.trim()}>
                            {loading ? 'Looking up…' : 'Look up in Chapa'}
                        </Button>
                    ) : (
                        <Button
                            onClick={() => void handleReconcileConfirm()}
                            disabled={loading || reconcilePreview.email_matches === false}
                        >
                            {loading ? 'Activating…' : 'Confirm & activate'}
                        </Button>
                    )}
                </DialogFooter>
            )}

            {view === 'verify' && (
                <DialogFooter>
                    <Button variant="ghost" onClick={handleClose} disabled={loading}>
                        Close
                    </Button>
                </DialogFooter>
            )}

            {view === 'main' && (
                <DialogFooter>
                    <Button variant="ghost" onClick={handleClose} disabled={loading}>
                        Cancel
                    </Button>
                </DialogFooter>
            )}
        </Dialog>
    );
}
