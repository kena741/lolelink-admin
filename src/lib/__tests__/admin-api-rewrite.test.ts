import { describe, expect, it } from 'vitest';
import { rewriteAdminApiUrl } from '@/lib/admin-api';

describe('rewriteAdminApiUrl', () => {
	it('maps payout FE paths to live admin finance routes', () => {
		expect(rewriteAdminApiUrl('/api/payout/requests?limit=100')).toBe(
			'/api/v1/admin/finance/payouts?limit=100'
		);
		expect(rewriteAdminApiUrl('/api/payout/review')).toBe(
			'/api/v1/admin/finance/payouts/review'
		);
		expect(rewriteAdminApiUrl('/api/payout/chapa-transfer')).toBe(
			'/api/v1/admin/finance/payouts/chapa-transfer'
		);
		expect(rewriteAdminApiUrl('/api/payout/export-audit')).toBe(
			'/api/v1/admin/finance/export-audit'
		);
		expect(rewriteAdminApiUrl('/api/payout/provider-payment-methods')).toBe(
			'/api/v1/admin/finance/provider-payment-methods'
		);
		expect(rewriteAdminApiUrl('/api/payout/provider-payment-methods-upsert')).toBe(
			'/api/v1/admin/finance/provider-payment-methods-upsert'
		);
		expect(rewriteAdminApiUrl('/api/payout/provider-wallet-analysis')).toBe(
			'/api/v1/admin/finance/provider-wallet-analysis'
		);
	});

	it('maps admin prefix and exact finance aliases', () => {
		expect(rewriteAdminApiUrl('/api/admin/push/notify')).toBe('/api/v1/admin/push/notify');
		expect(rewriteAdminApiUrl('/api/admin/chapa/balance')).toBe(
			'/api/v1/admin/finance/chapa-balance'
		);
		expect(rewriteAdminApiUrl('/api/wallet-transactions')).toBe(
			'/api/v1/admin/finance/wallet-transactions'
		);
		expect(rewriteAdminApiUrl('/api/admin/settings/payment')).toBe('/api/v1/admin/settings/payment');
	});
});
