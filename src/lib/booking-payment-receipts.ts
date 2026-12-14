/**
 * Bank-to-admin receipts + allocation helpers.
 * First installment: salary share + agreement% of job total + fee share.
 * Half plan = 50% salary + 50% fee; full plan = 100% salary + 100% fee (+ agreement).
 */

export type PaymentRail = 'platform' | 'bank_to_admin' | 'cash_to_provider';

/** Salary/fee slices of a bank bundle. Field names are historical; values are 50% or 100%. */
export type BankAllocation = {
    halfSalary: number;
    agreementFee: number;
    halfCommission: number;
    other: number;
};

export type BankPaymentPlan = 'half' | 'full';

export type PaymentReceipt = {
    id: string;
    rail: PaymentRail;
    amount: number;
    receivedAt: string;
    reference?: string | null;
    note?: string | null;
    allocation?: BankAllocation | null;
};

function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

export function parsePaymentReceipts(value: unknown): PaymentReceipt[] {
    if (!Array.isArray(value)) return [];
    const out: PaymentReceipt[] = [];
    for (const row of value) {
        if (!row || typeof row !== 'object') continue;
        const r = row as Record<string, unknown>;
        const amount = Number(r.amount);
        const rail = r.rail;
        if (!Number.isFinite(amount) || amount < 0) continue;
        if (rail !== 'platform' && rail !== 'bank_to_admin' && rail !== 'cash_to_provider') {
            continue;
        }
        const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : crypto.randomUUID();
        const receivedAt =
            typeof r.receivedAt === 'string' && r.receivedAt.trim()
                ? r.receivedAt
                : new Date().toISOString();
        let allocation: BankAllocation | null = null;
        if (r.allocation && typeof r.allocation === 'object') {
            const a = r.allocation as Record<string, unknown>;
            allocation = {
                halfSalary: roundMoney(Number(a.halfSalary) || 0),
                agreementFee: roundMoney(Number(a.agreementFee) || 0),
                halfCommission: roundMoney(Number(a.halfCommission) || 0),
                other: roundMoney(Number(a.other) || 0),
            };
        }
        out.push({
            id,
            rail,
            amount: roundMoney(amount),
            receivedAt,
            reference: typeof r.reference === 'string' ? r.reference : null,
            note: typeof r.note === 'string' ? r.note : null,
            allocation,
        });
    }
    return out;
}

/** Suggest first-installment bank split from job total + salary + commission (ops stories). */
export function suggestBankToAdminAllocation(input: {
    jobTotal: number;
    providerSalary?: number | null;
    platformFee?: number | null;
    agreementPercent?: number | null;
    isFirstMonth?: boolean;
    /** Clearance payment plan: half = 50% + 50%; full = 100% monthly + agreement. */
    paymentPlan?: BankPaymentPlan | null;
}): BankAllocation {
    const jobTotal = Math.max(0, Number(input.jobTotal) || 0);
    const feeRaw = Number(input.platformFee);
    // Default recurring fee band when unset (1k under 20k job).
    const platformFee =
        Number.isFinite(feeRaw) && feeRaw >= 0 ? feeRaw : jobTotal > 0 ? 1000 : 0;
    const salaryRaw = Number(input.providerSalary);
    // Salary ≠ job total: customer monthly ≈ salary + platform fee.
    const salary =
        Number.isFinite(salaryRaw) && salaryRaw > 0
            ? salaryRaw
            : Math.max(0, jobTotal - platformFee);
    const pctRaw = Number(input.agreementPercent);
    const agreementPercent =
        Number.isFinite(pctRaw) && pctRaw >= 0 ? pctRaw : 15;
    const isFirstMonth = input.isFirstMonth !== false;
    const fullPlan = input.paymentPlan === 'full';
    const share = fullPlan ? 1 : 0.5;

    // ponytail: keep halfSalary/halfCommission keys; store plan share (50% or 100%)
    const halfSalary = roundMoney(salary * share);
    const halfCommission = roundMoney(platformFee * share);
    // ponytail: ops quote % of job total on bank bundles; clearance schedule still uses salary
    const agreementFee = isFirstMonth
        ? roundMoney((jobTotal * agreementPercent) / 100)
        : 0;
    const other = 0;
    return { halfSalary, agreementFee, halfCommission, other };
}

export function allocationTotal(a: BankAllocation): number {
    return roundMoney(a.halfSalary + a.agreementFee + a.halfCommission + a.other);
}

/**
 * Remaining salary + recurring fee. Initial agreement fee is % of job total in the
 * first installment, but does not reduce what is still owed on salary+fee.
 * Platform + bank are attributed proportionally within the first-installment bundle.
 */
export function recurringStillOwed(input: {
    jobTotal: number;
    collected: number;
    allocation: BankAllocation;
}): number {
    const jobTotal = Math.max(0, Number(input.jobTotal) || 0);
    const collected = Math.max(0, Number(input.collected) || 0);
    const salaryAndFeeInBundle = roundMoney(
        input.allocation.halfSalary + input.allocation.halfCommission
    );
    const bundle = allocationTotal(input.allocation);
    if (jobTotal <= 0) return 0;
    if (bundle <= 0) {
        return Math.max(0, roundMoney(jobTotal - collected));
    }
    const towardBundle = Math.min(collected, bundle);
    const pastBundle = Math.max(0, collected - bundle);
    const salaryFeePaid = roundMoney(
        towardBundle * (salaryAndFeeInBundle / bundle) + pastBundle
    );
    return Math.max(0, roundMoney(jobTotal - salaryFeePaid));
}

export function sumReceiptsByRail(
    receipts: PaymentReceipt[],
    rail: PaymentRail
): number {
    return roundMoney(
        receipts.filter((r) => r.rail === rail).reduce((sum, r) => sum + r.amount, 0)
    );
}

export function createBankToAdminReceipt(input: {
    amount: number;
    receivedAt?: string;
    reference?: string | null;
    note?: string | null;
    allocation?: BankAllocation | null;
}): PaymentReceipt {
    const amount = roundMoney(Number(input.amount) || 0);
    return {
        id: crypto.randomUUID(),
        rail: 'bank_to_admin',
        amount,
        receivedAt: input.receivedAt?.trim() || new Date().toISOString(),
        reference: input.reference?.trim() || null,
        note: input.note?.trim() || null,
        allocation: input.allocation ?? null,
    };
}
