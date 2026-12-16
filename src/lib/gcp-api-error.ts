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
	if (Array.isArray(payload?.detail)) {
		const messages = payload.detail
			.map((item) => {
				if (typeof item === 'string') return item;
				if (item && typeof item === 'object' && 'msg' in item) {
					return String((item as { msg?: unknown }).msg ?? '');
				}
				return '';
			})
			.map((message) => message.trim())
			.filter(Boolean);
		if (messages.length > 0) return messages.join('; ');
	}
	if (response.status === 501) return GCP_API_NOT_READY;
	if (response.status === 404) return GCP_API_NOT_READY;
	return `Request failed (${response.status})`;
}

/** Leftover /api/admin/* (and remapped) calls — always Bearer + /api/v1. */
export async function legacyAdminFetch(input: string, init?: RequestInit): Promise<Response> {
	const { adminFetch } = await import('@/lib/admin-api');
	return adminFetch(input, init);
}

export function supabaseDisabledMessage(): string {
	return GCP_NO_SUPABASE;
}
