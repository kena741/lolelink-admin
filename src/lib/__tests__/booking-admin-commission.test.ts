import { describe, expect, it } from 'vitest';
import {
    buildPaymentDueSchedule,
    computeAdminCommissionFee,
    isEreftCompanyName,
    parseAdminCommissionConfig,
    parseCommissionTiers,
    platformFeeFromSalary,
    resolveBookingAdminCommissionAmount,
    suggestBookingCommission,
    suggestRecurringClearance,
    DEFAULT_COMMISSION_TIERS,
} from '@/lib/booking-admin-commission';

describe('booking-admin-commission', () => {
    it('computes percent and fixed fees', () => {
        expect(computeAdminCommissionFee(100, { value: 10, isFix: false, active: true })).toBe(10);
        expect(computeAdminCommissionFee(100, { value: 15, isFix: true, active: true })).toBe(15);
    });

    it('parses app_settings shape', () => {
        expect(parseAdminCommissionConfig({ value: '10', isFix: false, active: true })).toEqual({
            value: 10,
            isFix: false,
            active: true,
        });
    });

    it('detects ereft company names', () => {
        expect(isEreftCompanyName('Ereft Staffing')).toBe(true);
        expect(isEreftCompanyName('Zemen')).toBe(false);
    });

    it('uses recurring fixed platform fees', () => {
        expect(platformFeeFromSalary(10000)).toBe(1000);
        expect(platformFeeFromSalary(19999.99)).toBe(1000);
        expect(platformFeeFromSalary(20000)).toBe(2000);
        expect(parseCommissionTiers(DEFAULT_COMMISSION_TIERS).recurring.feeUnder).toBe(1000);
    });

    it('suggests fixed recurring vs 10% one-time commissions', () => {
        expect(suggestBookingCommission({ isRecurring: true, baseAmount: 16000 })).toEqual({
            mode: 'fixed',
            fee: 1000,
            percent: 6.25,
        });
        expect(suggestBookingCommission({ isRecurring: true, baseAmount: 25000 })).toEqual({
            mode: 'fixed',
            fee: 2000,
            percent: 8,
        });
        expect(suggestBookingCommission({ isRecurring: false, baseAmount: 16000 })).toEqual({
            mode: 'percent',
            fee: 1600,
            percent: 10,
        });
        expect(
            suggestBookingCommission({
                isRecurring: true,
                baseAmount: 16000,
                storedCommission: 1000,
            }).fee
        ).toBe(1000);
    });

    it('suggests ereft first-month clearance for 10k salary', () => {
        const clearance = suggestRecurringClearance({
            providerSalary: 10000,
            fromEreft: true,
            isFirstMonth: true,
            paymentPlan: 'half',
        });
        expect(clearance.platformFee).toBe(1000);
        expect(clearance.customerMonthly).toBe(11000);
        expect(clearance.agreementFee).toBe(3000);
        expect(clearance.firstMonthTotal).toBe(14000);
        expect(clearance.firstDayDue).toBe(8500);
        expect(clearance.biweeklyDue).toBe(5500);
    });

    it('suggests non-ereft first-month 15%', () => {
        const clearance = suggestRecurringClearance({
            providerSalary: 10000,
            fromEreft: false,
            isFirstMonth: true,
            paymentPlan: 'full',
        });
        expect(clearance.agreementFee).toBe(1500);
        expect(clearance.firstDayDue).toBe(12500);
        expect(clearance.firstMonthTotal).toBe(12500);
    });

    it('builds half and full payment schedules', () => {
        const half = buildPaymentDueSchedule({
            providerSalary: 10000,
            fromEreft: true,
            paymentPlan: 'half',
            periodStart: '2026-01-01T12:00:00.000Z',
            horizonDays: 45,
        });
        expect(half[0]?.amount).toBe(8500);
        expect(half[0]?.includesAgreementFee).toBe(true);
        expect(half[1]?.amount).toBe(5500);
        expect(half.length).toBeGreaterThanOrEqual(3);

        const full = buildPaymentDueSchedule({
            providerSalary: 10000,
            fromEreft: true,
            paymentPlan: 'full',
            periodStart: '2026-01-01T12:00:00.000Z',
            horizonDays: 70,
        });
        expect(full[0]?.amount).toBe(14000);
        expect(full[1]?.amount).toBe(11000);
        expect(full[1]?.includesAgreementFee).toBe(false);
    });

    it('prefers stored booking commission over suggestion', () => {
        expect(
            resolveBookingAdminCommissionAmount(
                { totalAmount: 100, adminCommission: 10 },
                null,
                DEFAULT_COMMISSION_TIERS
            )
        ).toBe(10);
        expect(
            resolveBookingAdminCommissionAmount(
                { totalAmount: 15000, adminCommission: null },
                null,
                DEFAULT_COMMISSION_TIERS
            )
        ).toBe(1000);
    });
});
