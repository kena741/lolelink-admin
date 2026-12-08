import { IS_GCP_BRANCH, GCP_NO_SUPABASE } from '@/lib/gcp-branch';
import { getApiBaseUrl } from '@/lib/env';

export const runtime = 'nodejs';

/** GCP FastAPI proxy — disabled on main (Supabase BFF). */
async function proxy(
	request: Request,
	context: { params: Promise<{ path: string[] }> },
) {
	if (!IS_GCP_BRANCH) {
		return Response.json({ error: GCP_NO_SUPABASE }, { status: 501 });
	}

	const base = getApiBaseUrl();
	if (!base) {
		return Response.json({ error: 'API_BASE_URL not configured' }, { status: 500 });
	}

	const { path } = await context.params;
	const incoming = new URL(request.url);
	const target = `${base}/api/v1/${path.join('/')}${incoming.search}`;

	const headers: Record<string, string> = {
		Accept: request.headers.get('Accept') || 'application/json',
	};
	const auth = request.headers.get('Authorization');
	if (auth) headers.Authorization = auth;
	const contentType = request.headers.get('Content-Type');
	if (contentType) headers['Content-Type'] = contentType;

	const method = request.method.toUpperCase();
	const body =
		method === 'GET' || method === 'HEAD'
			? undefined
			: await request.arrayBuffer();

	try {
		const res = await fetch(target, { method, headers, body });
		const text = await res.text();
		return new Response(text, {
			status: res.status,
			headers: {
				'Content-Type': res.headers.get('Content-Type') || 'application/json',
			},
		});
	} catch {
		return Response.json({ error: 'Upstream unreachable' }, { status: 502 });
	}
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
