import { describe, expect, it } from 'vitest';
import { rewriteAdminApiUrl } from '@/lib/admin-api';

describe('rewriteAdminApiUrl', () => {
	it('maps payout FE paths to admin payout aliases', () => {
		expect(rewriteAdminApiUrl('/api/payout/requests?limit=100')).toBe(
			'/api/v1/admin/payout/requests?limit=100'
		);
		expect(rewriteAdminApiUrl('/api/payout/review')).toBe('/api/v1/admin/payout/review');
		expect(rewriteAdminApiUrl('/api/payout/chapa-transfer')).toBe(
			'/api/v1/admin/payout/chapa-transfer'
		);
		expect(rewriteAdminApiUrl('/api/payout/export-audit')).toBe(
			'/api/v1/admin/payout/export-audit'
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
	});
});
