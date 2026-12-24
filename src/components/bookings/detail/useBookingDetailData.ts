'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-api';
import {
    parseAdminCommissionConfig,
    type AdminCommissionConfig,
    type ClearanceMeta,
    type RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import type { BookingDocumentSummary } from '@/lib/booking-document-types';

export interface WalletLedgerRow {
    id: string;
    amount: string | null;
    isCredit: boolean | null;
    note: string | null;
    type: string | null;
    paymentType: string | null;
    createdDate: string | null;
}

/**
 * Loads the secondary data a booking detail needs: wallet ledger, documents,
 * commission config and clearance metadata. Shared by drawer and full page.
 */
export function useBookingDetailData(
    bookingId: string | null,
    refetchKey: string
) {
    const [walletRows, setWalletRows] = useState<WalletLedgerRow[]>([]);
    const [walletLoading, setWalletLoading] = useState(false);
    const [documents, setDocuments] = useState<BookingDocumentSummary[]>([]);
    const [commissionConfig, setCommissionConfig] = useState<AdminCommissionConfig | null>(null);
    const [clearanceMeta, setClearanceMeta] = useState<ClearanceMeta | null>(null);
    const [clearanceSuggestion, setClearanceSuggestion] =
        useState<RecurringClearanceSuggestion | null>(null);
    const [fromEreft, setFromEreft] = useState(false);
    const [companyName, setCompanyName] = useState<string | null>(null);
    const [clearanceLoading, setClearanceLoading] = useState(false);

    useEffect(() => {
        if (!bookingId) {
            setClearanceMeta(null);
            setClearanceSuggestion(null);
            setFromEreft(false);
            setCompanyName(null);
            return;
        }
        let cancelled = false;
        setClearanceLoading(true);
        void (async () => {
            try {
                const res = await adminFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`);
                const payload = (await res.json().catch(() => null)) as {
                    data?: {
                        clearanceMeta?: ClearanceMeta | null;
                        clearanceSuggestion?: RecurringClearanceSuggestion | null;
                        fromEreft?: boolean;
                        companyName?: string | null;
                    };
                } | null;
                if (cancelled) return;
                if (!res.ok) {
                    setClearanceMeta(null);
                    setClearanceSuggestion(null);
                    setFromEreft(false);
                    setCompanyName(null);
                    return;
                }
                const meta = payload?.data?.clearanceMeta ?? null;
                setClearanceMeta(meta);
                setClearanceSuggestion(payload?.data?.clearanceSuggestion ?? null);
                setFromEreft(meta?.fromEreft === true);
                setCompanyName(payload?.data?.companyName ?? null);
            } catch {
                if (!cancelled) {
                    setClearanceMeta(null);
                    setClearanceSuggestion(null);
                    setFromEreft(false);
                    setCompanyName(null);
                }
            } finally {
                if (!cancelled) setClearanceLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [bookingId]);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            try {
                const res = await adminFetch('/api/admin/bookings/commission-config');
                const payload = (await res.json().catch(() => null)) as {
                    defaultCommissionRate?: number;
                    data?: { value?: number; isFix?: boolean; active?: boolean };
                } | null;
                if (cancelled) return;
                if (!res.ok) {
                    setCommissionConfig(null);
                    return;
                }
                if (payload?.data) {
                    setCommissionConfig(parseAdminCommissionConfig(payload.data));
                } else {
                    const rate = Number(payload?.defaultCommissionRate ?? 10);
                    setCommissionConfig(
                        parseAdminCommissionConfig({ value: rate, isFix: false, active: true })
                    );
                }
            } catch {
                if (!cancelled) setCommissionConfig(null);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!bookingId) {
            setWalletRows([]);
            return;
        }
        let cancelled = false;
        void (async () => {
            setWalletLoading(true);
            try {
                const res = await adminFetch(
                    `/api/admin/bookings/${encodeURIComponent(bookingId)}/wallet-ledger`
                );
                const payload = (await res.json().catch(() => null)) as {
                    data?: WalletLedgerRow[];
                    error?: string;
                } | null;
                if (cancelled) return;
                if (!res.ok) throw new Error(payload?.error || 'Failed to load wallet ledger');
                setWalletRows(payload?.data ?? []);
            } catch {
                if (!cancelled) setWalletRows([]);
            } finally {
                if (!cancelled) setWalletLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [bookingId, refetchKey]);

    useEffect(() => {
        if (!bookingId) {
            setDocuments([]);
            return;
        }
        let cancelled = false;
        void (async () => {
            try {
                const res = await adminFetch(
                    `/api/admin/bookings/${encodeURIComponent(bookingId)}/documents`
                );
                const payload = (await res.json().catch(() => null)) as {
                    data?: BookingDocumentSummary[];
                } | null;
                if (cancelled) return;
                setDocuments(res.ok ? (payload?.data ?? []) : []);
            } catch {
                if (!cancelled) setDocuments([]);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [bookingId]);

    return {
        walletRows,
        walletLoading,
        documents,
        setDocuments,
        commissionConfig,
        clearanceMeta,
        setClearanceMeta,
        clearanceSuggestion,
        fromEreft,
        setFromEreft,
        companyName,
        clearanceLoading,
    };
}
