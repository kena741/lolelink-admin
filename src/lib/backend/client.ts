import { getAdminAccessToken, getAdminRefreshToken, refreshAdminSession } from '@/lib/auth/adminTokenStore';
import { getApiBaseUrl } from '@/lib/env';
import { ApiError, formatApiDetail } from '@/lib/backend/errors';

export interface ApiFetchOptions {
	method?: string;
	body?: unknown;
	formData?: FormData;
	auth?: boolean;
	headers?: Record<string, string>;
	query?: Record<string, string | number | boolean | undefined | null>;
}

function buildUrl(path: string, query?: ApiFetchOptions['query']): string {
	const normalized = path.startsWith('/api/v1')
		? path
		: `/api/v1${path.startsWith('/') ? path : `/${path}`}`;
	// Browser → same-origin /api/v1 proxy (Cloud Run CORS blocks local Origins)
	const base =
		typeof window !== 'undefined' ? window.location.origin : getApiBaseUrl();
	const url = new URL(`${base}${normalized}`);
	if (query) {
		for (const [k, v] of Object.entries(query)) {
			if (v === undefined || v === null || v === '') continue;
			url.searchParams.set(k, String(v));
		}
	}
	return url.toString();
}

async function getBearerToken(): Promise<string | null> {
	return getAdminAccessToken();
}

export async function apiFetch<T = unknown>(
	path: string,
	options: ApiFetchOptions = {},
): Promise<T> {
	const headers: Record<string, string> = {
		Accept: 'application/json',
		...options.headers,
	};

	if (options.auth) {
		const token = await getBearerToken();
		if (!token) throw new ApiError(401, null, 'Not signed in');
		headers.Authorization = `Bearer ${token}`;
	}

	let body: BodyInit | undefined;
	if (options.formData) {
		body = options.formData;
	} else if (options.body !== undefined) {
		headers['Content-Type'] = 'application/json';
		body = JSON.stringify(options.body);
	}

	const url = buildUrl(path, options.query);
	const send = () =>
		fetch(url, {
			method: options.method ?? (options.body || options.formData ? 'POST' : 'GET'),
			headers,
			body,
		});

	let res = await send();

	// Expired access token: refresh once (shared mutex) and replay the request.
	if (res.status === 401 && options.auth && getAdminRefreshToken()) {
		const refreshed = await refreshAdminSession();
		if (refreshed) {
			const nextToken = getAdminAccessToken();
			if (nextToken) headers.Authorization = `Bearer ${nextToken}`;
			res = await send();
		}
	}

	if (res.status === 204) return undefined as T;

	const text = await res.text();
	let parsed: unknown = null;
	if (text) {
		try {
			parsed = JSON.parse(text);
		} catch {
			parsed = text;
		}
	}

	if (!res.ok) {
		const row =
			parsed && typeof parsed === 'object' && parsed !== null
				? (parsed as { detail?: unknown; message?: unknown })
				: null;
		const detail =
			row && 'detail' in row && row.detail != null ? row.detail : parsed;
		const message = formatApiDetail(detail);
		if (typeof window !== 'undefined') {
			const { reportGcpApiError } = await import('@/lib/gcp-api-error');
			reportGcpApiError(message);
		}
		throw new ApiError(res.status, detail, message);
	}

	return parsed as T;
}
