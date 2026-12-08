import type { SupabaseClient } from '@supabase/supabase-js';

export interface AdminCommissionConfig {
    value: number;
    isFix: boolean;
    active: boolean;
}

export interface CommissionTierBand {
    maxGross: number | null;
    fee: number;
}

export type PaymentPlan = 'half' | 'full';

export interface CommissionTiersConfig {
    currency: string;
    ereftCompanyMatch: string;
    recurring: {
        under: number;
        feeUnder: number;
        feeAtOrAbove: number;
    };
    firstMonthAgreementPercent: {
        ereft: number;
        other: number;
    };
    /** Legacy shape kept for readers that still expect bands. */
    bands: CommissionTierBand[];
}

export interface ClearanceMeta {
    providerSalary: number;
    paymentPlan: PaymentPlan;
    fromEreft: boolean;
    customerMonthly: number;
    platformFee: number;
    agreementFeeFirstMonth: number;
    reminderLog?: Record<string, { sentAt: string; channel: string; adminId?: string | null }>;
}

export interface RecurringClearanceSuggestion {
    platformFee: number;
    customerMonthly: number;
    agreementFee: number;
    agreementRate: number;
    firstDayDue: number;
    biweeklyDue: number;
    monthStartDue: number;
    firstMonthTotal: number;
}

export interface PaymentDueItem {
    dueAt: string;
    kind: 'payment_due';
    amount: number;
    label: string;
    includesAgreementFee: boolean;
}

export const DEFAULT_COMMISSION_TIERS: CommissionTiersConfig = {
    currency: 'ETB',
    ereftCompanyMatch: 'ereft',
    recurring: { under: 20000, feeUnder: 1000, feeAtOrAbove: 2000 },
    firstMonthAgreementPercent: { ereft: 30, other: 15 },
    bands: [
        { maxGross: 19999.99, fee: 1000 },
        { maxGross: null, fee: 2000 },
    ],
};

function parseAmount(value: string | number | null | undefined): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

function parseObjectValue(value: unknown): Record<string, unknown> {
    if (!value) return {};
    if (typeof value === 'string') {
        try {
            return (JSON.parse(value) as Record<string, unknown>) ?? {};
        } catch {
            return {};
        }
    }
    if (typeof value === 'object') return value as Record<string, unknown>;
    return {};
}

export function parseAdminCommissionConfig(data: unknown): AdminCommissionConfig {
    const row = parseObjectValue(data);
    const rawValue = row.value;
    let value = 0;
    if (typeof rawValue === 'number' && Number.isFinite(rawValue)) value = rawValue;
    else if (typeof rawValue === 'string') {
        const parsed = parseFloat(rawValue);
        if (Number.isFinite(parsed)) value = parsed;
    }

    return {
        value,
        isFix: row.isFix === true,
        active: row.active !== false,
    };
}

function bandsFromRecurring(recurring: CommissionTiersConfig['recurring']): CommissionTierBand[] {
    return [
        { maxGross: recurring.under - 0.01, fee: recurring.feeUnder },
        { maxGross: null, fee: recurring.feeAtOrAbove },
    ];
}

export function parseCommissionTiers(data: unknown): CommissionTiersConfig {
    const row = parseObjectValue(data);
    const match =
        typeof row.ereftCompanyMatch === 'string' && row.ereftCompanyMatch.trim()
            ? row.ereftCompanyMatch.trim()
            : 'ereft';

    const recurringRaw = parseObjectValue(row.recurring);
    let under = Number(recurringRaw.under);
    let feeUnder = Number(recurringRaw.feeUnder);
    let feeAtOrAbove = Number(recurringRaw.feeAtOrAbove);

    // Backward compat: old bands → approximate recurring fees
    if (!Number.isFinite(under) || !Number.isFinite(feeUnder) || !Number.isFinite(feeAtOrAbove)) {
        const rawBands = Array.isArray(row.bands) ? row.bands : [];
        under = 20000;
        feeUnder = 1000;
        feeAtOrAbove = 2000;
        for (const item of rawBands) {
            if (!item || typeof item !== 'object') continue;
            const band = item as Record<string, unknown>;
            const fee = Number(band.fee);
            const maxGross = band.maxGross ?? band.max_gross;
            if (!Number.isFinite(fee)) continue;
            if (maxGross === null || maxGross === undefined) feeAtOrAbove = fee;
            else if (Number(maxGross) >= 20000) feeUnder = fee;
        }
    }

    const agreementRaw = parseObjectValue(row.firstMonthAgreementPercent);
    const ereftPct = Number(agreementRaw.ereft);
    const otherPct = Number(agreementRaw.other);

    const recurring = {
        under: Number.isFinite(under) ? under : 20000,
        feeUnder: Number.isFinite(feeUnder) ? feeUnder : 1000,
        feeAtOrAbove: Number.isFinite(feeAtOrAbove) ? feeAtOrAbove : 2000,
    };

    return {
        currency: typeof row.currency === 'string' && row.currency ? row.currency : 'ETB',
        ereftCompanyMatch: match,
        recurring,
        firstMonthAgreementPercent: {
            ereft: Number.isFinite(ereftPct) ? ereftPct : 30,
            other: Number.isFinite(otherPct) ? otherPct : 15,
        },
        bands: bandsFromRecurring(recurring),
    };
}

export function isEreftCompanyName(
    name: string | null | undefined,
    match = DEFAULT_COMMISSION_TIERS.ereftCompanyMatch
): boolean {
    const hay = (name ?? '').trim().toLowerCase();
    const needle = match.trim().toLowerCase();
    if (!hay || !needle) return false;
    return hay.includes(needle);
}

export function platformFeeFromSalary(
    salary: number,
    tiers: CommissionTiersConfig = DEFAULT_COMMISSION_TIERS
): number {
    const amount = Number.isFinite(salary) ? salary : 0;
    if (amount < tiers.recurring.under) return roundMoney(tiers.recurring.feeUnder);
    return roundMoney(tiers.recurring.feeAtOrAbove);
}

/** @deprecated Prefer platformFeeFromSalary / suggestRecurringClearance. */
export function suggestCommissionFromTiers(
    gross: number,
    tiers: CommissionTiersConfig = DEFAULT_COMMISSION_TIERS
): number {
    return platformFeeFromSalary(gross, tiers);
}

export function suggestRecurringClearance(input: {
    providerSalary: number;
    fromEreft: boolean;
    isFirstMonth: boolean;
    paymentPlan: PaymentPlan;
    tiers?: CommissionTiersConfig;
}): RecurringClearanceSuggestion {
    const tiers = input.tiers ?? DEFAULT_COMMISSION_TIERS;
    const salary = Math.max(0, Number(input.providerSalary) || 0);
    const platformFee = platformFeeFromSalary(salary, tiers);
    const customerMonthly = roundMoney(salary + platformFee);
    const agreementRate =
        (input.fromEreft
            ? tiers.firstMonthAgreementPercent.ereft
            : tiers.firstMonthAgreementPercent.other) / 100;
    const agreementFee = input.isFirstMonth ? roundMoney(agreementRate * salary) : 0;
    const firstMonthTotal = roundMoney(customerMonthly + agreementFee);
    const halfMonthly = roundMoney(customerMonthly * 0.5);
    const firstDayDue =
        input.paymentPlan === 'half'
            ? roundMoney(halfMonthly + agreementFee)
            : roundMoney(customerMonthly + agreementFee);

    return {
        platformFee,
        customerMonthly,
        agreementFee,
        agreementRate,
        firstDayDue,
        biweeklyDue: halfMonthly,
        monthStartDue: customerMonthly,
        firstMonthTotal,
    };
}

export function buildPaymentDueSchedule(input: {
    providerSalary: number;
    fromEreft: boolean;
    paymentPlan: PaymentPlan;
    periodStart: string;
    periodEnd?: string | null;
    horizonDays?: number;
    tiers?: CommissionTiersConfig;
}): PaymentDueItem[] {
    const startMs = Date.parse(input.periodStart);
    if (!Number.isFinite(startMs)) return [];

    const horizonDays = input.horizonDays ?? 90;
    const endCap = startMs + horizonDays * 86_400_000;
    const periodEndMs = input.periodEnd ? Date.parse(input.periodEnd) : NaN;
    const until = Number.isFinite(periodEndMs) ? Math.max(periodEndMs, endCap) : endCap;

    const first = suggestRecurringClearance({
        providerSalary: input.providerSalary,
        fromEreft: input.fromEreft,
        isFirstMonth: true,
        paymentPlan: input.paymentPlan,
        tiers: input.tiers,
    });
    const later = suggestRecurringClearance({
        providerSalary: input.providerSalary,
        fromEreft: input.fromEreft,
        isFirstMonth: false,
        paymentPlan: input.paymentPlan,
        tiers: input.tiers,
    });

    const items: PaymentDueItem[] = [];
    const pushDue = (
        dueMs: number,
        amount: number,
        label: string,
        includesAgreementFee: boolean
    ) => {
        if (dueMs > until + 86_400_000) return;
        items.push({
            dueAt: new Date(dueMs).toISOString(),
            kind: 'payment_due',
            amount,
            label,
            includesAgreementFee,
        });
    };

    if (input.paymentPlan === 'half') {
        pushDue(
            startMs,
            first.firstDayDue,
            'First day · half + agreement',
            first.agreementFee > 0
        );
        let cursor = startMs + 14 * 86_400_000;
        let isFirstRemainder = true;
        while (cursor <= until) {
            pushDue(
                cursor,
                later.biweeklyDue,
                isFirstRemainder ? 'Day 15 · remaining half' : 'Biweekly half',
                false
            );
            isFirstRemainder = false;
            cursor += 14 * 86_400_000;
        }
    } else {
        pushDue(
            startMs,
            first.firstDayDue,
            'Month start · full + agreement',
            first.agreementFee > 0
        );
        let cursor = addMonthsUtc(startMs, 1);
        while (cursor <= until) {
            pushDue(cursor, later.monthStartDue, 'Month start · full', false);
            cursor = addMonthsUtc(cursor, 1);
        }
    }

    return items;
}

function addMonthsUtc(ms: number, months: number): number {
    const d = new Date(ms);
    const day = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + months, 1);
    const maxDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, maxDay));
    return d.getTime();
}

export function buildClearanceMeta(input: {
    providerSalary: number;
    paymentPlan: PaymentPlan;
    fromEreft: boolean;
    tiers?: CommissionTiersConfig;
    reminderLog?: ClearanceMeta['reminderLog'];
}): ClearanceMeta {
    const suggestion = suggestRecurringClearance({
        providerSalary: input.providerSalary,
        fromEreft: input.fromEreft,
        isFirstMonth: true,
        paymentPlan: input.paymentPlan,
        tiers: input.tiers,
    });
    return {
        providerSalary: roundMoney(input.providerSalary),
        paymentPlan: input.paymentPlan,
        fromEreft: input.fromEreft,
        customerMonthly: suggestion.customerMonthly,
        platformFee: suggestion.platformFee,
        agreementFeeFirstMonth: suggestion.agreementFee,
        reminderLog: input.reminderLog,
    };
}

export function parseClearanceMeta(value: unknown): ClearanceMeta | null {
    const row = parseObjectValue(value);
    const salary = Number(row.providerSalary);
    const plan = row.paymentPlan === 'full' ? 'full' : row.paymentPlan === 'half' ? 'half' : null;
    if (!Number.isFinite(salary) || !plan) return null;
    const platformFee = Number(row.platformFee);
    const customerMonthly = Number(row.customerMonthly);
    const agreementFeeFirstMonth = Number(row.agreementFeeFirstMonth);
    return {
        providerSalary: salary,
        paymentPlan: plan,
        fromEreft: row.fromEreft === true,
        customerMonthly: Number.isFinite(customerMonthly) ? customerMonthly : salary,
        platformFee: Number.isFinite(platformFee) ? platformFee : 0,
        agreementFeeFirstMonth: Number.isFinite(agreementFeeFirstMonth)
            ? agreementFeeFirstMonth
            : 0,
        reminderLog:
            row.reminderLog && typeof row.reminderLog === 'object'
                ? (row.reminderLog as ClearanceMeta['reminderLog'])
                : undefined,
    };
}

/** Platform fee in ETB taken from booking gross (legacy single-rule). */
export function computeAdminCommissionFee(
    gross: number,
    commission: Pick<AdminCommissionConfig, 'value' | 'isFix' | 'active'>
): number {
    if (!(gross > 0) || commission.active === false) return 0;
    if (!(commission.value > 0)) return 0;
    if (commission.isFix) return roundMoney(Math.min(commission.value, gross));
    return roundMoney((gross * commission.value) / 100);
}

export function computePercentCommissionFee(gross: number, percent: number): number {
    if (!(gross > 0) || !(percent > 0)) return 0;
    return roundMoney((gross * percent) / 100);
}

export function clampCommissionPercent(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.min(100, Math.max(0, value));
}

/** One-time jobs: 10%. Recurring: fixed ETB (1k under 20k / 2k at-or-above). */
export const NON_RECURRING_COMMISSION_PERCENT = 10;

export function suggestBookingCommission(input: {
    isRecurring: boolean;
    baseAmount: number;
    storedCommission?: number | null;
    providerSalary?: number | null;
    tiers?: CommissionTiersConfig;
}): {
    mode: 'fixed' | 'percent';
    fee: number;
    percent: number;
} {
    const base = Number.isFinite(input.baseAmount) ? Math.max(0, input.baseAmount) : 0;
    const stored = Number(input.storedCommission);
    if (input.isRecurring) {
        const salaryRaw = Number(input.providerSalary);
        const salary = Number.isFinite(salaryRaw) && salaryRaw > 0 ? salaryRaw : base;
        const fee =
            Number.isFinite(stored) && stored > 0
                ? roundMoney(stored)
                : platformFeeFromSalary(salary, input.tiers);
        const percent = base > 0 ? roundMoney((fee / base) * 100) : 0;
        return { mode: 'fixed', fee, percent };
    }
    const percent = NON_RECURRING_COMMISSION_PERCENT;
    const fee =
        Number.isFinite(stored) && stored > 0
            ? roundMoney(stored)
            : computePercentCommissionFee(base, percent);
    return { mode: 'percent', fee, percent };
}

export async function loadAdminCommissionConfig(
    admin: SupabaseClient
): Promise<AdminCommissionConfig> {
    const { data } = await admin
        .from('app_settings')
        .select('data')
        .eq('id', 'admin_commission')
        .maybeSingle();

    return parseAdminCommissionConfig((data as { data?: unknown } | null)?.data);
}

export async function loadCommissionTiers(
    admin: SupabaseClient
): Promise<CommissionTiersConfig> {
    const { data } = await admin
        .from('app_settings')
        .select('data')
        .eq('id', 'commission_tiers')
        .maybeSingle();

    if (!data) {
        await admin.from('app_settings').upsert({
            id: 'commission_tiers',
            data: DEFAULT_COMMISSION_TIERS,
            updated_at: new Date().toISOString(),
        });
        return { ...DEFAULT_COMMISSION_TIERS, bands: [...DEFAULT_COMMISSION_TIERS.bands] };
    }

    return parseCommissionTiers((data as { data?: unknown }).data);
}

/** Prefer stored booking fee; else suggest platform fee from salary/gross. */
export function resolveBookingAdminCommissionAmount(
    booking: {
        adminCommission?: string | number | null;
        totalAmount?: string | number | null;
        price?: string | number | null;
    },
    commission?: Pick<AdminCommissionConfig, 'value' | 'isFix' | 'active'> | null,
    tiers?: CommissionTiersConfig | null
): number {
    const stored = parseAmount(booking.adminCommission);
    if (stored > 0) return roundMoney(stored);

    const gross = parseAmount(booking.totalAmount);
    const amount = gross > 0 ? gross : parseAmount(booking.price);
    if (tiers) {
        const suggested = platformFeeFromSalary(amount, tiers);
        if (suggested > 0) return suggested;
    }
    if (commission) {
        const computed = computeAdminCommissionFee(amount, commission);
        if (computed > 0) return computed;
    }
    return 0;
}
