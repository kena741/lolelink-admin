import { GCP_API_NOT_READY, GCP_NO_SUPABASE } from '@/lib/gcp-branch';

export const GCP_API_ERROR_EVENT = 'gcp-api-error';

export function reportGcpApiError(message: string): void {
	if (typeof window === 'undefined') return;
	window.dispatchEvent(new CustomEvent(GCP_API_ERROR_EVENT, { detail: { message } }));
}

export async function readFetchError(response: Response): Promise<string> {
	const payload = (await response.json().catch(() => null)) as {
		error?: string;
		detail?: unknown;
		message?: string;
	} | null;
	if (typeof payload?.error === 'string' && payload.error) return payload.error;
	if (typeof payload?.message === 'string' && payload.message) return payload.message;
	if (typeof payload?.detail === 'string' && payload.detail) return payload.detail;
	if (response.status === 501) return GCP_API_NOT_READY;
	if (response.status === 404) return GCP_API_NOT_READY;
	return `Request failed (${response.status})`;
}

/** Same-origin admin fetch (Supabase BFF on main; GCP rewrite only if IS_GCP_BRANCH). */
export async function legacyAdminFetch(input: string, init?: RequestInit): Promise<Response> {
	const { adminFetch } = await import('@/lib/admin-api');
	return adminFetch(input, init);
}

export function supabaseDisabledMessage(): string {
	return GCP_NO_SUPABASE;
}
