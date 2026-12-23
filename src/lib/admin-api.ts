import { getAdminAccessToken } from '@/lib/auth/adminTokenStore';
import { GCP_NO_SUPABASE, IS_GCP_BRANCH } from '@/lib/gcp-branch';
import { readFetchError, reportGcpApiError } from '@/lib/gcp-api-error';
import { getSupabase } from '@/lib/supabaseClient';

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
	// Main / Supabase: never rewrite onto FastAPI.
	if (!IS_GCP_BRANCH) {
		if (input.startsWith('/api/v1/') || input.startsWith('/api/v1?')) {
			throw new Error(GCP_NO_SUPABASE);
		}
		return input;
	}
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

/** Same-origin admin fetch. GCP: rewrite to /api/v1 + Bearer. Supabase: Next BFF + cookies. */
export async function adminFetch(input: string, init?: RequestInit): Promise<Response> {
	const url = rewriteAdminApiUrl(input);
	const headers = new Headers(init?.headers);
	if (!headers.has('Accept')) headers.set('Accept', 'application/json');
	if (IS_GCP_BRANCH) {
		const token = getAdminAccessToken();
		if (token && !headers.has('Authorization')) {
			headers.set('Authorization', `Bearer ${token}`);
		}
	}
	const request = () => fetch(url, { ...init, headers, credentials: 'include' });
	let response = await request();
	if (response.status === 401 && !IS_GCP_BRANCH) {
		const { error } = await getSupabase().auth.refreshSession();
		if (!error) response = await request();
	}
	if (!response.ok && IS_GCP_BRANCH) {
		const message = await readFetchError(response.clone());
		reportGcpApiError(message);
	}
	return response;
}
