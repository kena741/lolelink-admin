import { computePercentCommissionFee } from '@/lib/booking-admin-commission';

export interface HybridSettlementInput {
    jobTotal: number;
    platformCollected: number;
    cashToProvider?: number;
    commissionPercent?: number;
    commissionAmount?: number;
}

export interface HybridSettlement {
    jobTotal: number;
    platformCollected: number;
    cashToProvider: number;
    commissionFee: number;
    walletCredit: number;
    commissionPercent: number;
}

function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

function asMoney(value: number): number {
    return Number.isFinite(value) ? roundMoney(value) : 0;
}

/** Platform held X, rest paid cash to provider; fee taken from platform slice. */
export function computeHybridSettlement(input: HybridSettlementInput): HybridSettlement | null {
    const jobTotal = asMoney(input.jobTotal);
    const platformCollected = asMoney(input.platformCollected);
    if (!(jobTotal > 0) || platformCollected < 0 || platformCollected > jobTotal + 0.009) {
        return null;
    }

    const cashToProvider =
        input.cashToProvider != null && Number.isFinite(input.cashToProvider)
            ? asMoney(input.cashToProvider)
            : asMoney(jobTotal - platformCollected);

    if (Math.abs(platformCollected + cashToProvider - jobTotal) > 0.02) {
        return null;
    }

    let commissionFee = 0;
    let commissionPercent = 0;
    if (input.commissionAmount != null && Number.isFinite(input.commissionAmount)) {
        commissionFee = Math.max(0, asMoney(input.commissionAmount));
        commissionPercent = jobTotal > 0 ? roundMoney((commissionFee / jobTotal) * 100) : 0;
    } else {
        commissionPercent = Math.max(0, Math.min(100, asMoney(input.commissionPercent ?? 10)));
        commissionFee = computePercentCommissionFee(jobTotal, commissionPercent);
    }

    if (commissionFee > platformCollected + 0.009) return null;

    return {
        jobTotal,
        platformCollected,
        cashToProvider,
        commissionFee,
        walletCredit: asMoney(platformCollected - commissionFee),
        commissionPercent,
    };
}
