import {
    normalizeServiceHistoryStats,
    type ServiceHistoryStats,
} from '@/lib/provider-service-history';
import type {
    ClearanceMeta,
    RecurringClearanceSuggestion,
} from '@/lib/booking-admin-commission';
import type { BookingDocumentSummary } from '@/lib/booking-document-types';

/** Row shape of `GET /admin/customers/{id}/bookings` after normalizing. */
export interface CustomerHistoryItem {
    id: string;
    serviceName: string;
    status: string;
    paymentStatus: string;
    paymentCompleted: boolean;
    totalAmount?: string | number | null;
    subTotal?: string | number | null;
    price?: string | number | null;
    amount: string;
    createdAt: string;
    bookingDate: string;
    providerId: string;
    providerName: string;
    hireStage?: string | null;
    handymanId?: string | null;
    handymanName?: string | null;
    providerMySelf?: boolean;
    hiredBefore: boolean;
    priorCompletedCount: number;
    isPastHire?: boolean;
    note?: string;
    followUp?: string;
    adminCommission?: number | null;
    suggestedCommission?: number;
    prePayment?: boolean;
    prePaymentPercent?: number | null;
    prePaymentExtraChargePayment?: boolean;
    bookingDocuments?: BookingDocumentSummary[];
    documentsPresent?: string[];
    documentsMissing?: string[];
    fromEreft?: boolean;
    companyName?: string | null;
    clearanceMeta?: ClearanceMeta | null;
    clearanceSuggestion?: RecurringClearanceSuggestion | null;
}

export interface CustomerHistoryRepeatProvider {
    providerId: string;
    providerName: string;
    completedCount: number;
    bookingCount: number;
    totalSpent: number;
    firstBookingAt: string;
    lastBookingAt: string;
}

export interface NormalizedCustomerServiceHistory {
    items: CustomerHistoryItem[];
    stats: ServiceHistoryStats | null;
    repeatProviders: CustomerHistoryRepeatProvider[];
}

const INACTIVE = new Set(['completed', 'rejected', 'cancelled', 'declined']);

function str(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeItem(raw: unknown): CustomerHistoryItem | null {
    if (!raw || typeof raw !== 'object') return null;
    const row = raw as Record<string, unknown>;
    const id = str(row.id);
    if (!id) return null;
    return {
        id,
        serviceName: str(row.serviceName ?? row.service_name),
        status: str(row.status),
        paymentStatus: str(row.paymentStatus ?? row.payment_status),
        paymentCompleted: row.paymentCompleted === true || row.payment_completed === true,
        totalAmount: (row.totalAmount ?? row.total_amount ?? null) as string | number | null,
        subTotal: (row.subTotal ?? row.sub_total ?? null) as string | number | null,
        price: (row.price ?? null) as string | number | null,
        amount: String(num(row.amount, 0)),
        createdAt: str(row.createdAt ?? row.created_at),
        bookingDate: str(row.bookingDate ?? row.booking_date),
        providerId: str(row.providerId ?? row.provider_id),
        providerName: str(row.providerName ?? row.provider_name),
        hireStage: (row.hireStage ?? row.hire_stage ?? null) as string | null,
        handymanId: (row.handymanId ?? row.handyman_id ?? null) as string | null,
        handymanName: (row.handymanName ?? row.handyman_name ?? null) as string | null,
        providerMySelf: row.providerMySelf !== false && row.provider_my_self !== false,
        hiredBefore: row.hiredBefore === true || row.hired_before === true,
        priorCompletedCount: num(row.priorCompletedCount ?? row.prior_completed_count),
        isPastHire: row.isPastHire === true || row.is_past_hire === true,
        note: str(row.note),
        followUp: str(row.followUp ?? row.follow_up),
        adminCommission:
            row.adminCommission != null || row.admin_commission != null
                ? num(row.adminCommission ?? row.admin_commission)
                : null,
        suggestedCommission:
            row.suggestedCommission != null || row.suggested_commission != null
                ? num(row.suggestedCommission ?? row.suggested_commission)
                : undefined,
        prePayment: row.prePayment === true || row.pre_payment === true,
        prePaymentPercent: (row.prePaymentPercent ?? row.pre_payment_percent ?? null) as number | null,
        prePaymentExtraChargePayment:
            row.prePaymentExtraChargePayment === true ||
            row.pre_payment_extra_charge_payment === true,
        bookingDocuments: row.bookingDocuments as BookingDocumentSummary[] | undefined,
        documentsPresent: row.documentsPresent as string[] | undefined,
        documentsMissing: row.documentsMissing as string[] | undefined,
        fromEreft: row.fromEreft === true || row.from_ereft === true,
        companyName: (row.companyName ?? row.company_name ?? null) as string | null,
        clearanceMeta: (row.clearanceMeta ?? row.clearance_meta ?? null) as ClearanceMeta | null,
        clearanceSuggestion: (row.clearanceSuggestion ?? row.clearance_suggestion ?? null) as
            | RecurringClearanceSuggestion
            | null,
    };
}

function deriveStats(items: CustomerHistoryItem[]): ServiceHistoryStats {
    let completedCount = 0;
    let rejectedCount = 0;
    let activeCount = 0;
    let completedRevenue = 0;
    for (const item of items) {
        if (item.status === 'completed') {
            completedCount += 1;
            completedRevenue += num(item.amount);
        } else if (item.status === 'rejected') {
            rejectedCount += 1;
        } else if (!INACTIVE.has(item.status)) {
            activeCount += 1;
        }
    }
    return {
        bookingCount: items.length,
        completedCount,
        rejectedCount,
        activeCount,
        uniqueCustomers: 0,
        hiredBeforeCustomers: 0,
        hiredBeforeBookings: 0,
        completedRevenue: Math.round(completedRevenue * 100) / 100,
        firstBookingAt: null,
        lastBookingAt: null,
    };
}

/** Accepts the staging bare array and the legacy `{data, stats, repeatProviders}` wrapper. */
export function normalizeCustomerServiceHistory(raw: unknown): NormalizedCustomerServiceHistory {
    if (Array.isArray(raw)) {
        const items = raw
            .map(normalizeItem)
            .filter((item): item is CustomerHistoryItem => item !== null);
        return { items, stats: deriveStats(items), repeatProviders: [] };
    }
    if (raw && typeof raw === 'object') {
        const body = raw as Record<string, unknown>;
        const items = Array.isArray(body.data)
            ? body.data
                  .map(normalizeItem)
                  .filter((item): item is CustomerHistoryItem => item !== null)
            : [];
        return {
            items,
            stats:
                normalizeServiceHistoryStats(body.stats as Record<string, unknown> | null) ??
                deriveStats(items),
            repeatProviders: Array.isArray(body.repeatProviders)
                ? (body.repeatProviders as CustomerHistoryRepeatProvider[])
                : [],
        };
    }
    return { items: [], stats: null, repeatProviders: [] };
}
