import { getAdminAccessToken, refreshAdminSession } from '@/lib/auth/adminTokenStore';
import { readFetchError, reportGcpApiError } from '@/lib/gcp-api-error';

/** Exact FE path → Cloud Run admin path (under /api/v1). */
const EXACT_REWRITES: Record<string, string> = {
	'/api/admin/chapa/balance': '/api/v1/admin/finance/chapa-balance',
	'/api/admin/customers/admin-booker': '/api/v1/admin/customers/resolve-booker',
	'/api/payout/requests': '/api/v1/admin/finance/payouts',
	'/api/payout/review': '/api/v1/admin/finance/payouts/review',
	'/api/payout/complete': '/api/v1/admin/finance/payouts/complete',
	'/api/payout/chapa-transfer': '/api/v1/admin/finance/payouts/chapa-transfer',
	'/api/payout/chapa-verify-transfer':
		'/api/v1/admin/finance/payouts/chapa-verify-transfer',
	'/api/payout/provider-payment-methods':
		'/api/v1/admin/finance/provider-payment-methods',
	'/api/payout/provider-payment-methods-upsert':
		'/api/v1/admin/finance/provider-payment-methods-upsert',
	'/api/payout/provider-wallet-analysis':
		'/api/v1/admin/finance/provider-wallet-analysis',
	'/api/payout/export-audit': '/api/v1/admin/finance/export-audit',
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

function errorTextFromPayload(payload: Record<string, unknown>): string | null {
	if (typeof payload.error === 'string' && payload.error) return payload.error;
	if (typeof payload.message === 'string' && payload.message) return payload.message;
	if (typeof payload.detail === 'string' && payload.detail) return payload.detail;
	if (Array.isArray(payload.detail)) {
		const parts = payload.detail
			.map((item) => {
				if (typeof item === 'string') return item;
				if (item && typeof item === 'object' && 'msg' in item) {
					return String((item as { msg?: unknown }).msg ?? '');
				}
				return '';
			})
			.filter(Boolean);
		if (parts.length > 0) return parts.join('; ');
	}
	return null;
}

/**
 * Make backend responses safe for callers that do `await res.json()` and read `payload.error`:
 * - empty/204 bodies become `{}` (no "Unexpected end of JSON input" false failures)
 * - error bodies that use `message` / `detail` also expose `error`
 * Non-JSON responses (CSV, files) are returned untouched.
 */
async function normalizeAdminResponse(response: Response): Promise<Response> {
	const jsonHeaders = () => {
		const headers = new Headers(response.headers);
		headers.delete('content-length');
		headers.delete('content-encoding');
		headers.set('content-type', 'application/json');
		return headers;
	};

	if (response.status === 204 || response.status === 205) {
		return new Response('{}', { status: 200, statusText: 'OK', headers: jsonHeaders() });
	}

	const contentType = response.headers.get('content-type') ?? '';
	const looksJson = contentType.includes('json');
	if (!looksJson && response.ok && contentType !== '') return response;

	let text: string;
	try {
		text = await response.clone().text();
	} catch {
		return response;
	}

	if (!text.trim()) {
		return new Response('{}', {
			status: response.status,
			statusText: response.statusText,
			headers: jsonHeaders(),
		});
	}

	if (response.ok || !looksJson) return response;

	try {
		const parsed = JSON.parse(text) as unknown;
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return response;
		const record = parsed as Record<string, unknown>;
		if (typeof record.error === 'string' && record.error) return response;
		const message = errorTextFromPayload(record);
		if (!message) return response;
		return new Response(JSON.stringify({ ...record, error: message }), {
			status: response.status,
			statusText: response.statusText,
			headers: jsonHeaders(),
		});
	} catch {
		return response;
	}
}

export interface AdminFetchInit extends RequestInit {
	/** Disable the 401 → refresh → retry cycle (auth endpoints). */
	skipAuthRefresh?: boolean;
	/** Caller renders its own error; don't show the global API error banner. */
	skipErrorBanner?: boolean;
}

/** Same-origin fetch to Cloud Run via /api/v1 proxy, with admin Bearer. */
export async function adminFetch(input: string, init?: AdminFetchInit): Promise<Response> {
	const { skipAuthRefresh, skipErrorBanner, ...rest } = init ?? {};
	const url = rewriteAdminApiUrl(input);
	const headers = new Headers(rest.headers);
	if (!headers.has('Accept')) headers.set('Accept', 'application/json');
	const token = getAdminAccessToken();
	if (token && !headers.has('Authorization')) {
		headers.set('Authorization', `Bearer ${token}`);
	}
	let response = await fetch(url, { ...rest, headers });

	if (response.status === 401 && !skipAuthRefresh) {
		const refreshed = await refreshAdminSession();
		if (refreshed) {
			const retryHeaders = new Headers(headers);
			const nextToken = getAdminAccessToken();
			if (nextToken) retryHeaders.set('Authorization', `Bearer ${nextToken}`);
			response = await fetch(url, { ...rest, headers: retryHeaders });
		}
	}

	response = await normalizeAdminResponse(response);

	if (!response.ok && !skipErrorBanner) {
		const message = await readFetchError(response.clone());
		reportGcpApiError(message);
	}
	return response;
}
