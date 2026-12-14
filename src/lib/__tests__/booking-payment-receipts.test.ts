import { describe, expect, it } from 'vitest';
import {
    allocationTotal,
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
});
