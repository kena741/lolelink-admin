import { describe, expect, it } from 'vitest';
import {
    allocationTotal,
    recurringStillOwed,
    suggestBankToAdminAllocation,
} from '@/lib/booking-payment-receipts';

describe('suggestBankToAdminAllocation', () => {
    it('matches Bantu-style first bank bundle', () => {
        // 8500 half salary + 15% of 18k + half of 1000 commission = 11700
        const a = suggestBankToAdminAllocation({
            jobTotal: 18000,
            providerSalary: 17000,
            platformFee: 1000,
            agreementPercent: 15,
            isFirstMonth: true,
        });
        expect(a.halfSalary).toBe(8500);
        expect(a.agreementFee).toBe(2700);
        expect(a.halfCommission).toBe(500);
        expect(allocationTotal(a)).toBe(11700);
    });

    it('skips agreement fee after first month', () => {
        const a = suggestBankToAdminAllocation({
            jobTotal: 18000,
            providerSalary: 17000,
            platformFee: 1000,
            isFirstMonth: false,
        });
        expect(a.agreementFee).toBe(0);
        expect(allocationTotal(a)).toBe(9000);
    });

    it('derives salary as job total minus fee when salary unset (Emmanuel 15k)', () => {
        // half of 14000 + 15% of 15000 + half of 1000 = 7000 + 2250 + 500 = 9750
        const a = suggestBankToAdminAllocation({
            jobTotal: 15000,
            platformFee: 1000,
            agreementPercent: 15,
            isFirstMonth: true,
        });
        expect(a.halfSalary).toBe(7000);
        expect(a.agreementFee).toBe(2250);
        expect(a.halfCommission).toBe(500);
        expect(allocationTotal(a)).toBe(9750);
    });

    it('full plan: 100% salary + fee + 15% of job total (16k → 18400)', () => {
        // full 15000 + full 1000 + 15% of 16000 = 16000 + 2400 = 18400
        const a = suggestBankToAdminAllocation({
            jobTotal: 16000,
            platformFee: 1000,
            agreementPercent: 15,
            isFirstMonth: true,
            paymentPlan: 'full',
        });
        expect(a.halfSalary).toBe(15000);
        expect(a.halfCommission).toBe(1000);
        expect(a.agreementFee).toBe(2400);
        expect(allocationTotal(a)).toBe(18400);
    });
});

describe('recurringStillOwed', () => {
    it('Emmanuel: after 9750 first installment, still owed is other half (7500)', () => {
        const a = suggestBankToAdminAllocation({
            jobTotal: 15000,
            platformFee: 1000,
            agreementPercent: 15,
            isFirstMonth: true,
        });
        // 1200 platform + 8550 bank — agreement fee does not shrink salary+fee remainder
        expect(recurringStillOwed({ jobTotal: 15000, collected: 9750, allocation: a })).toBe(
            7500
        );
    });

    it('nothing collected → full job total', () => {
        const a = suggestBankToAdminAllocation({
            jobTotal: 15000,
            platformFee: 1000,
            agreementPercent: 15,
        });
        expect(recurringStillOwed({ jobTotal: 15000, collected: 0, allocation: a })).toBe(
            15000
        );
    });

    it('full plan after 18400 collected → still owed 0', () => {
        const a = suggestBankToAdminAllocation({
            jobTotal: 16000,
            platformFee: 1000,
            agreementPercent: 15,
            paymentPlan: 'full',
        });
        expect(recurringStillOwed({ jobTotal: 16000, collected: 18400, allocation: a })).toBe(
            0
        );
    });
});
