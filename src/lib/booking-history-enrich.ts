import type { SupabaseClient } from '@supabase/supabase-js';
import {
    buildClearanceMeta,
    isEreftCompanyName,
    loadCommissionTiers,
    parseClearanceMeta,
    platformFeeFromSalary,
    suggestRecurringClearance,
    type ClearanceMeta,
    type CommissionTiersConfig,
    type PaymentPlan,
} from '@/lib/booking-admin-commission';
import {
    BOOKING_DOC_TYPES,
    documentsMissing,
    type BookingDocumentSummary,
} from '@/lib/booking-document-types';
import { parseBookingAmount } from '@/lib/booking-display';

/** Core history columns without clearanceMeta (older DBs may lack that migration). */
export const HISTORY_BOOKING_SELECT_CORE =
    'id, serviceName, status, payment_status, paymentCompleted, totalAmount, subTotal, price, createdAt, bookingDate, customer_id, provider_id, service_id, firstName, lastName, description, admin_note, handyman_id, providerMySelf, adminCommission, prePaymentExtraChargePayment, currentPeriodStart, currentPeriodEnd, nextCycleDue, cycleReminderLog';

export const HISTORY_BOOKING_SELECT = `${HISTORY_BOOKING_SELECT_CORE}, clearanceMeta`;

export function isMissingClearanceMetaColumn(message: string | undefined | null): boolean {
    return typeof message === 'string' && message.includes('clearanceMeta');
}

export const CLEARANCE_META_MIGRATION_HINT =
    'Missing booked_service.clearanceMeta — run: alter table public.booked_service add column if not exists "clearanceMeta" jsonb;';

export interface HistoryFinanceFields {
    adminCommission: number | null;
    suggestedCommission: number;
    prePayment: boolean;
    prePaymentPercent: number | null;
    prePaymentExtraChargePayment: boolean;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    nextCycleDue: boolean;
    cycleReminderLog: Record<string, unknown> | null;
    bookingDocuments: BookingDocumentSummary[];
    documentsPresent: string[];
    documentsMissing: string[];
    fromEreft: boolean;
    companyName: string | null;
    clearanceMeta: ClearanceMeta | null;
    clearanceSuggestion: ReturnType<typeof suggestRecurringClearance> | null;
}

export async function loadHistoryTiers(admin: SupabaseClient): Promise<CommissionTiersConfig> {
    return loadCommissionTiers(admin);
}

export async function loadBookingDocumentsByBookingIds(
    admin: SupabaseClient,
    bookingIds: string[]
): Promise<Record<string, BookingDocumentSummary[]>> {
    const out: Record<string, BookingDocumentSummary[]> = {};
    if (bookingIds.length === 0) return out;
    const { data, error } = await admin
        .from('booking_document')
        .select('id, booking_id, doc_type, storage_url, file_name, created_at')
        .in('booking_id', bookingIds);
    if (error) {
        if (error.message.includes('booking_document')) return out;
        throw error;
    }
    for (const row of (data ?? []) as Record<string, unknown>[]) {
        const bookingId = typeof row.booking_id === 'string' ? row.booking_id : '';
        if (!bookingId) continue;
        const summary: BookingDocumentSummary = {
            id: String(row.id ?? ''),
            type: String(row.doc_type ?? ''),
            url: String(row.storage_url ?? ''),
            fileName: typeof row.file_name === 'string' ? row.file_name : null,
            uploadedAt: typeof row.created_at === 'string' ? row.created_at : null,
        };
        (out[bookingId] ??= []).push(summary);
    }
    return out;
}

export async function loadServicePrepayByIds(
    admin: SupabaseClient,
    serviceIds: string[]
): Promise<Record<string, { prePayment: boolean; prePaymentPercent: number | null }>> {
    const out: Record<string, { prePayment: boolean; prePaymentPercent: number | null }> = {};
    if (serviceIds.length === 0) return out;
    const { data } = await admin
        .from('service')
        .select('id, prePayment, prePaymentPercent')
        .in('id', serviceIds);
    for (const row of (data ?? []) as Record<string, unknown>[]) {
        const id = typeof row.id === 'string' ? row.id : '';
        if (!id) continue;
        const percent = Number(row.prePaymentPercent);
        out[id] = {
            prePayment: row.prePayment === true,
            prePaymentPercent: Number.isFinite(percent) ? percent : null,
        };
    }
    return out;
}

export async function loadProviderCompanyByProviderIds(
    admin: SupabaseClient,
    providerIds: string[],
    tiers: CommissionTiersConfig
): Promise<Record<string, { companyName: string | null; fromEreft: boolean }>> {
    const out: Record<string, { companyName: string | null; fromEreft: boolean }> = {};
    for (const id of providerIds) out[id] = { companyName: null, fromEreft: false };
    if (providerIds.length === 0) return out;

    const { data, error } = await admin
        .from('companies')
        .select('provider_id, name, company_name')
        .in('provider_id', providerIds);
    if (error) {
        if (error.message.includes('companies')) return out;
        throw error;
    }

    for (const row of (data ?? []) as Record<string, unknown>[]) {
        const providerId = typeof row.provider_id === 'string' ? row.provider_id : '';
        if (!providerId) continue;
        const name =
            (typeof row.company_name === 'string' && row.company_name.trim()) ||
            (typeof row.name === 'string' && row.name.trim()) ||
            null;
        out[providerId] = {
            companyName: name,
            fromEreft: isEreftCompanyName(name, tiers.ereftCompanyMatch),
        };
    }
    return out;
}

export function buildHistoryFinanceFields(
    row: Record<string, unknown>,
    tiers: CommissionTiersConfig,
    docs: BookingDocumentSummary[],
    serviceMeta?: { prePayment: boolean; prePaymentPercent: number | null },
    companyMeta?: { companyName: string | null; fromEreft: boolean }
): HistoryFinanceFields {
    const amount =
        parseBookingAmount(
            (row.totalAmount as string | number | null | undefined) ??
                (row.price as string | number | null | undefined)
        ) ?? 0;
    const storedRaw = row.adminCommission;
    const stored =
        storedRaw === null || storedRaw === undefined || storedRaw === ''
            ? null
            : Number(storedRaw);
    const present = docs.map((d) => d.type).filter(Boolean);
    const log = row.cycleReminderLog;
    const clearanceMeta = parseClearanceMeta(row.clearanceMeta);
    const fromEreft = clearanceMeta?.fromEreft ?? companyMeta?.fromEreft === true;
    const salary = clearanceMeta?.providerSalary ?? amount;
    const plan: PaymentPlan = clearanceMeta?.paymentPlan ?? 'half';
    const suggestion = salary > 0
        ? suggestRecurringClearance({
              providerSalary: salary,
              fromEreft,
              isFirstMonth: true,
              paymentPlan: plan,
              tiers,
          })
        : null;

    return {
        adminCommission: Number.isFinite(stored as number) ? (stored as number) : null,
        suggestedCommission:
            suggestion?.platformFee ?? platformFeeFromSalary(amount || salary, tiers),
        prePayment: serviceMeta?.prePayment === true,
        prePaymentPercent: serviceMeta?.prePaymentPercent ?? null,
        prePaymentExtraChargePayment: row.prePaymentExtraChargePayment === true,
        currentPeriodStart:
            typeof row.currentPeriodStart === 'string' ? row.currentPeriodStart : null,
        currentPeriodEnd: typeof row.currentPeriodEnd === 'string' ? row.currentPeriodEnd : null,
        nextCycleDue: row.nextCycleDue === true,
        cycleReminderLog:
            log && typeof log === 'object' && !Array.isArray(log)
                ? (log as Record<string, unknown>)
                : null,
        bookingDocuments: docs,
        documentsPresent: present,
        documentsMissing: documentsMissing(present),
        fromEreft,
        companyName: companyMeta?.companyName ?? null,
        clearanceMeta,
        clearanceSuggestion: suggestion,
    };
}

export function normalizeClearanceMetaPatch(
    body: unknown,
    fromEreft: boolean,
    tiers: CommissionTiersConfig,
    existing?: ClearanceMeta | null
): ClearanceMeta | null {
    if (!body || typeof body !== 'object') return null;
    const row = body as Record<string, unknown>;
    const salary = Number(row.providerSalary);
    if (!Number.isFinite(salary) || salary < 0) return null;
    const paymentPlan: PaymentPlan = row.paymentPlan === 'full' ? 'full' : 'half';
    return buildClearanceMeta({
        providerSalary: salary,
        paymentPlan,
        fromEreft: typeof row.fromEreft === 'boolean' ? row.fromEreft : fromEreft,
        tiers,
        reminderLog: existing?.reminderLog,
    });
}

/** History create: salary + plan → clearance + booking total (= customer monthly). */
export function resolveCreateClearance(
    body: { providerSalary?: unknown; paymentPlan?: unknown },
    fromEreft: boolean,
    tiers: CommissionTiersConfig
): { clearance: ClearanceMeta; customerMonthly: number; adminCommission: number } | null {
    const salary = Number(body.providerSalary);
    if (!Number.isFinite(salary) || salary < 0) return null;
    const paymentPlan: PaymentPlan = body.paymentPlan === 'full' ? 'full' : 'half';
    const clearance = buildClearanceMeta({
        providerSalary: salary,
        paymentPlan,
        fromEreft,
        tiers,
    });
    return {
        clearance,
        customerMonthly: clearance.customerMonthly,
        adminCommission: clearance.platformFee,
    };
}

export { BOOKING_DOC_TYPES, buildClearanceMeta, parseClearanceMeta };
