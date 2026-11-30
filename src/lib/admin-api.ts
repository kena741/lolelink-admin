import { getAdminAccessToken } from '@/lib/auth/adminTokenStore';
import { readFetchError, reportGcpApiError } from '@/lib/gcp-api-error';

/** Exact FE path → Cloud Run admin path (under /api/v1). */
const EXACT_REWRITES: Record<string, string> = {
	'/api/admin/chapa/balance': '/api/v1/admin/finance/chapa-balance',
	'/api/admin/customers/admin-booker': '/api/v1/admin/customers/resolve-booker',
	'/api/contact-messages': '/api/v1/admin/contact-messages',
	'/api/sms/send': '/api/v1/admin/sms/send',
	'/api/wallet-transactions': '/api/v1/admin/finance/wallet-transactions',
	'/api/blog-posts': '/api/v1/admin/blog-posts',
	'/api/banners': '/api/v1/admin/banners',
	'/api/job-requests': '/api/v1/admin/job-requests',
};

/** Longest-prefix first. */
const PREFIX_REWRITES: Array<[string, string]> = [
	['/api/provider/activate-payment', '/api/v1/admin/activate-payment'],
	['/api/payout/', '/api/v1/admin/payout/'],
	['/api/admin/', '/api/v1/admin/'],
	['/api/blog-posts/', '/api/v1/admin/blog-posts/'],
	['/api/banners/', '/api/v1/admin/banners/'],
	['/api/job-requests/', '/api/v1/admin/job-requests/'],
	['/api/contact-messages/', '/api/v1/admin/contact-messages/'],
];

export function rewriteAdminApiUrl(input: string): string {
	if (input.startsWith('/api/v1/')) return input;

	const q = input.indexOf('?');
	const pathname = q >= 0 ? input.slice(0, q) : input;
	const search = q >= 0 ? input.slice(q) : '';

	const exact = EXACT_REWRITES[pathname];
	if (exact) return exact + search;

	for (const [from, to] of PREFIX_REWRITES) {
		if (pathname.startsWith(from)) {
			return to + pathname.slice(from.length) + search;
		}
	}

	return input;
}

/** Same-origin fetch to Cloud Run via /api/v1 proxy, with admin Bearer. */
export async function adminFetch(input: string, init?: RequestInit): Promise<Response> {
	const url = rewriteAdminApiUrl(input);
	const headers = new Headers(init?.headers);
	if (!headers.has('Accept')) headers.set('Accept', 'application/json');
	const token = getAdminAccessToken();
	if (token && !headers.has('Authorization')) {
		headers.set('Authorization', `Bearer ${token}`);
	}
	const response = await fetch(url, { ...init, headers });
	if (!response.ok) {
		const message = await readFetchError(response.clone());
		reportGcpApiError(message);
	}
	return response;
}
