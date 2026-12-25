import { describe, expect, it } from 'vitest';
import { analyzeProviderPayoutWallet } from '@/lib/provider-payout-analysis';

const PROVIDER_ID = '2e59797a-db9b-4485-afa8-69a54c9bd42f';
const CUSTOMER_ID = '8a8f7b79-d371-4a7e-b140-162da35cc5cc';

describe('analyzeProviderPayoutWallet', () => {
    it('flags Fozia-style wallet as high risk for small withdrawal', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: PROVIDER_ID,
            providerName: 'Fozia Kassa',
            providerEmail: 'foziaka&/ssa@gmail.com',
            providerUserId: PROVIDER_ID,
            storedWalletAmount: 822.17,
            requestedWithdrawalAmount: 3,
            walletTransactions: [
                {
                    id: '1',
                    amount: '95.53',
                    isCredit: true,
                    note: 'Service listing plan activation (Chapa, net after fee)',
                    paymentType: 'chapa',
                    transactionId: 'activation-1',
                    createdDate: '2026-06-17T08:52:57Z',
                },
                {
                    id: '2',
                    amount: '237.96',
                    isCredit: true,
                    note: 'Order #40d11a completed (payout after admin commission)',
                    paymentType: 'Wallet',
                    transactionId: '40d11a98-bfc5-4f81-8689-da76f5567438',
                    createdDate: '2026-06-23T12:22:53Z',
                },
                {
                    id: '3',
                    amount: '10',
                    isCredit: false,
                    note: 'Withdrawal payout 8bc2ad5c-0aeb-4812-a315-1829c36aa504',
                    paymentType: 'wallet',
                    transactionId: 'withdrawal:8bc2ad5c',
                    createdDate: '2026-06-22T13:14:18Z',
                },
            ],
            bookings: [
                {
                    id: '40d11a98-bfc5-4f81-8689-da76f5567438',
                    customer_id: CUSTOMER_ID,
                    status: 'completed',
                    totalAmount: -177.92,
                    payment_status: 'payment_completed',
                    paymentCompleted: false,
                },
            ],
            customers: [{ id: CUSTOMER_ID, user_id: CUSTOMER_ID }],
            customerWalletCredits: [],
        });

        expect(analysis.risk).toBe('high');
        expect(analysis.findings.some((item) => item.id === 'erroneous-payouts')).toBe(true);
        expect(analysis.breakdown.erroneousPayouts).toBe(237.96);
    });

    it('treats completed job payout as legitimate when provider assigned self as handyman', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: 'provider-1',
            providerName: 'Solo Provider',
            providerEmail: 'solo@example.com',
            providerUserId: 'provider-1',
            storedWalletAmount: 25.02,
            walletTransactions: [
                {
                    id: '1',
                    amount: '25.02',
                    isCredit: true,
                    note: 'Order #5eeb44 completed (payout after admin commission)',
                    paymentType: 'Wallet',
                    transactionId: '5eeb4469-0000-0000-0000-000000000001',
                    createdDate: '2026-06-18T10:35:20Z',
                },
            ],
            bookings: [
                {
                    id: '5eeb4469-0000-0000-0000-000000000001',
                    customer_id: 'customer-2',
                    status: 'completed',
                    totalAmount: 27.8,
                    payment_status: 'payment_completed',
                    paymentCompleted: true,
                },
            ],
            customers: [{ id: 'customer-2', user_id: 'customer-2' }],
            customerWalletCredits: [],
        });

        expect(analysis.breakdown.legitimateJobPayouts).toBe(25.02);
        expect(analysis.breakdown.suspiciousJobPayouts).toBe(0);
        expect(analysis.findings.some((item) => item.id === 'suspicious-payouts')).toBe(false);
    });

    it('marks clean provider with only activation balance and no suspicious payouts', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: 'provider-1',
            providerName: 'Clean Provider',
            providerEmail: 'clean@example.com',
            providerUserId: 'provider-1',
            storedWalletAmount: 90,
            requestedWithdrawalAmount: 50,
            walletTransactions: [
                {
                    id: '1',
                    amount: '100',
                    isCredit: true,
                    note: 'Service listing plan activation (Chapa, net after fee)',
                    paymentType: 'chapa',
                    transactionId: 'activation-1',
                    createdDate: '2026-06-17T08:52:57Z',
                },
                {
                    id: '2',
                    amount: '10',
                    isCredit: false,
                    note: 'Withdrawal payout abc',
                    paymentType: 'wallet',
                    transactionId: 'withdrawal:abc',
                    createdDate: '2026-06-22T13:14:18Z',
                },
            ],
            bookings: [],
            customers: [],
            customerWalletCredits: [],
        });

        expect(analysis.risk).toBe('clean');
        expect(analysis.defensibleBalance).toBe(90);
        expect(analysis.withdrawalCoversRequest).toBe(true);
    });

    it('does not block completed payouts with historical wallet notes', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: PROVIDER_ID,
            providerName: 'Fozia Kassa',
            providerEmail: 'foziaka&/ssa@gmail.com',
            providerUserId: PROVIDER_ID,
            storedWalletAmount: 319.25,
            requestedWithdrawalAmount: 300,
            withdrawalStatus: 'completed',
            walletTransactions: [
                {
                    id: '1',
                    amount: '237.96',
                    isCredit: true,
                    note: 'Order #40d11a completed (payout after admin commission)',
                    paymentType: 'Wallet',
                    transactionId: '40d11a98-bfc5-4f81-8689-da76f5567438',
                    createdDate: '2026-06-23T12:22:53Z',
                },
                {
                    id: '2',
                    amount: '300',
                    isCredit: false,
                    note: 'Withdrawal payout d1e9a694-a173-4fff-afd9-86af156dfea7',
                    paymentType: 'wallet',
                    transactionId: 'withdrawal:d1e9a694',
                    createdDate: '2026-06-29T13:12:00Z',
                },
            ],
            bookings: [
                {
                    id: '40d11a98-bfc5-4f81-8689-da76f5567438',
                    customer_id: CUSTOMER_ID,
                    status: 'completed',
                    totalAmount: -177.92,
                    payment_status: 'payment_completed',
                    paymentCompleted: false,
                },
            ],
            customers: [{ id: CUSTOMER_ID, user_id: CUSTOMER_ID }],
            customerWalletCredits: [],
        });

        expect(analysis.reviewMode).toBe('historical');
        expect(analysis.findings.some((item) => item.id === 'request-exceeds-defensible')).toBe(false);
        expect(analysis.risk).not.toBe('high');
        expect(analysis.riskLabel).toContain('Historical wallet notes');
    });

    it('nets erroneous payout credits against admin reversal debits', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: PROVIDER_ID,
            providerName: 'Fozia Kassa',
            providerEmail: 'foziaka&/ssa@gmail.com',
            providerUserId: PROVIDER_ID,
            storedWalletAmount: 676.28,
            walletTransactions: [
                {
                    id: '1',
                    amount: '237.96',
                    isCredit: true,
                    note: 'Order #40d11a completed (payout after admin commission)',
                    paymentType: 'Wallet',
                    transactionId: '40d11a98-bfc5-4f81-8689-da76f5567438',
                    createdDate: '2026-06-23T12:22:53Z',
                },
                {
                    id: '2',
                    amount: '237.96',
                    isCredit: false,
                    note: 'Admin reversal: erroneous completion payout for booking 40d11a98-bfc5-4f81-8689-da76f5567438',
                    paymentType: 'Wallet',
                    transactionId: 'rev-40d11a98',
                    createdDate: '2026-06-24T11:53:00Z',
                },
            ],
            bookings: [
                {
                    id: '40d11a98-bfc5-4f81-8689-da76f5567438',
                    customer_id: CUSTOMER_ID,
                    status: 'completed',
                    totalAmount: -177.92,
                    payment_status: 'payment_completed',
                    paymentCompleted: false,
                },
            ],
            customers: [{ id: CUSTOMER_ID, user_id: CUSTOMER_ID }],
            customerWalletCredits: [],
        });

        expect(analysis.breakdown.erroneousPayouts).toBe(0);
        expect(analysis.breakdown.otherDebits).toBe(0);
        expect(analysis.findings.some((item) => item.id === 'erroneous-payouts')).toBe(false);
    });

    it('adds review warning when request drops below plan floor', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: 'provider-1',
            providerName: 'Plan Provider',
            providerEmail: 'plan@example.com',
            providerUserId: 'provider-1',
            storedWalletAmount: 511.28,
            requestedWithdrawalAmount: 15,
            planMinimumRetainedBalance: 499,
            walletTransactions: [
                {
                    id: '1',
                    amount: '511.28',
                    isCredit: true,
                    note: 'Service listing plan activation (Chapa, net after fee)',
                    paymentType: 'chapa',
                    transactionId: 'activation-1',
                    createdDate: '2026-07-01T08:00:00Z',
                },
            ],
            bookings: [],
            customers: [],
            customerWalletCredits: [],
        });

        expect(analysis.postWithdrawalBalance).toBe(496.28);
        expect(analysis.findings.some((item) => item.id === 'request-breaches-plan-floor')).toBe(true);
        expect(analysis.risk).toBe('review');
    });

    it('does not add plan-floor finding when request stays above floor', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: 'provider-1',
            providerName: 'Plan Provider',
            providerEmail: 'plan@example.com',
            providerUserId: 'provider-1',
            storedWalletAmount: 520,
            requestedWithdrawalAmount: 10,
            planMinimumRetainedBalance: 499,
            walletTransactions: [
                {
                    id: '1',
                    amount: '520',
                    isCredit: true,
                    note: 'Service listing plan activation (Chapa, net after fee)',
                    paymentType: 'chapa',
                    transactionId: 'activation-1',
                    createdDate: '2026-07-01T08:00:00Z',
                },
            ],
            bookings: [],
            customers: [],
            customerWalletCredits: [],
        });

        expect(analysis.postWithdrawalBalance).toBe(510);
        expect(analysis.findings.some((item) => item.id === 'request-breaches-plan-floor')).toBe(false);
    });

    it('keeps existing behavior when plan floor is missing', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: 'provider-1',
            providerName: 'No Floor Provider',
            providerEmail: 'nofloor@example.com',
            providerUserId: 'provider-1',
            storedWalletAmount: 511.28,
            requestedWithdrawalAmount: 15,
            walletTransactions: [
                {
                    id: '1',
                    amount: '511.28',
                    isCredit: true,
                    note: 'Service listing plan activation (Chapa, net after fee)',
                    paymentType: 'chapa',
                    transactionId: 'activation-1',
                    createdDate: '2026-07-01T08:00:00Z',
                },
            ],
            bookings: [],
            customers: [],
            customerWalletCredits: [],
        });

        expect(analysis.planMinimumRetainedBalance).toBeNull();
        expect(analysis.findings.some((item) => item.id === 'request-breaches-plan-floor')).toBe(false);
    });

    it('classifies Telebirr payout debits as withdrawals, not other debits', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: 'provider-1',
            providerName: 'Telebirr Provider',
            providerEmail: 'telebirr@example.com',
            providerUserId: 'provider-1',
            storedWalletAmount: 0,
            walletTransactions: [
                {
                    id: '1',
                    amount: '100',
                    isCredit: true,
                    note: 'Service listing plan activation (Chapa, net after fee)',
                    paymentType: 'chapa',
                    transactionId: 'activation-1',
                    createdDate: '2026-07-01T08:00:00Z',
                },
                {
                    id: '2',
                    amount: '100',
                    isCredit: false,
                    note: 'Telebirr payout (6b1f7a1e-3c55-4f09-9a0c-77f8e5a1c222)',
                    paymentType: 'telebirr',
                    transactionId: 'withdrawal:6b1f7a1e-3c55-4f09-9a0c-77f8e5a1c222',
                    createdDate: '2026-07-02T08:00:00Z',
                },
            ],
            bookings: [],
            customers: [],
            customerWalletCredits: [],
        });

        expect(analysis.breakdown.withdrawals).toBe(100);
        expect(analysis.breakdown.otherDebits).toBe(0);
        expect(analysis.transactions.find((tx) => tx.id === '2')?.category).toBe('withdrawal');
    });

    it('treats pending Telebirr payout with unknown result as transfer_pending', () => {
        const analysis = analyzeProviderPayoutWallet({
            providerId: 'provider-1',
            providerName: 'Unknown Telebirr',
            providerEmail: 'unknown@example.com',
            providerUserId: 'provider-1',
            storedWalletAmount: 0,
            requestedWithdrawalAmount: 100,
            withdrawalStatus: 'pending',
            hasTransferStarted: true,
            walletTransactions: [
                {
                    id: '1',
                    amount: '100',
                    isCredit: true,
                    note: 'Service listing plan activation (Chapa, net after fee)',
                    paymentType: 'chapa',
                    transactionId: 'activation-1',
                    createdDate: '2026-07-01T08:00:00Z',
                },
                {
                    id: '2',
                    amount: '100',
                    isCredit: false,
                    note: 'Telebirr payout (6b1f7a1e-3c55-4f09-9a0c-77f8e5a1c222)',
                    paymentType: 'telebirr',
                    transactionId: 'withdrawal:6b1f7a1e-3c55-4f09-9a0c-77f8e5a1c222',
                    createdDate: '2026-07-02T08:00:00Z',
                },
            ],
            bookings: [],
            customers: [],
            customerWalletCredits: [],
        });

        expect(analysis.reviewMode).toBe('transfer_pending');
    });
});
