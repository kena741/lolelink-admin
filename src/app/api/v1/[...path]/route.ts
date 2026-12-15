import { getApiBaseUrl } from '@/lib/env';

export const runtime = 'nodejs';

/** Same-origin proxy — Cloud Run CORS rejects local Origins (OPTIONS 400). */
async function proxy(
	request: Request,
	context: { params: Promise<{ path: string[] }> },
) {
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
		const responseHeaders = new Headers();
		const resContentType = res.headers.get('Content-Type');
		if (resContentType) {
			responseHeaders.set('Content-Type', resContentType);
		} else if (res.status !== 204 && res.status !== 304) {
			responseHeaders.set('Content-Type', 'application/json');
		}
		const contentDisposition = res.headers.get('Content-Disposition');
		if (contentDisposition) {
			responseHeaders.set('Content-Disposition', contentDisposition);
		}
		const cacheControl = res.headers.get('Cache-Control');
		if (cacheControl) {
			responseHeaders.set('Cache-Control', cacheControl);
		}
		if (res.status === 204 || res.status === 205 || res.status === 304) {
			return new Response(null, { status: res.status, headers: responseHeaders });
		}
		return new Response(res.body, {
			status: res.status,
			headers: responseHeaders,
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
