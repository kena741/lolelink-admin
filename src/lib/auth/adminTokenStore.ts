const ACCESS_KEY = 'admin_access_token';
const REFRESH_KEY = 'admin_refresh_token';
export const ADMIN_ACCESS_COOKIE = 'admin_access_token';
export const ADMIN_REFRESH_COOKIE = 'admin_refresh_token';

const REFRESH_PATH = '/api/v1/admin/auth/refresh';

function canUseStorage(): boolean {
	return typeof window !== 'undefined' && !!window.localStorage;
}

export function getAdminAccessToken(): string | null {
	if (!canUseStorage()) return null;
	return window.localStorage.getItem(ACCESS_KEY);
}

export function getAdminRefreshToken(): string | null {
	if (!canUseStorage()) return null;
	return window.localStorage.getItem(REFRESH_KEY);
}

export function hasAdminSession(): boolean {
	return Boolean(getAdminAccessToken());
}

export function setAdminTokens(accessToken: string, refreshToken: string, maxAgeSec = 60 * 60 * 8): void {
	if (!canUseStorage()) return;
	window.localStorage.setItem(ACCESS_KEY, accessToken);
	window.localStorage.setItem(REFRESH_KEY, refreshToken);
	// Middleware can't read localStorage — mirror tokens in cookies.
	document.cookie = `${ADMIN_ACCESS_COOKIE}=${encodeURIComponent(accessToken)}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
	document.cookie = `${ADMIN_REFRESH_COOKIE}=${encodeURIComponent(refreshToken)}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
}

export function clearAdminTokens(): void {
	if (!canUseStorage()) return;
	window.localStorage.removeItem(ACCESS_KEY);
	window.localStorage.removeItem(REFRESH_KEY);
	document.cookie = `${ADMIN_ACCESS_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
	document.cookie = `${ADMIN_REFRESH_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}

/** Send the user back to /login after the refresh token is rejected. */
export function redirectToAdminLogin(reason = 'auth'): void {
	if (typeof window === 'undefined') return;
	if (window.location.pathname === '/login') return;
	const next = window.location.pathname + window.location.search;
	window.location.assign(`/login?error=${reason}&next=${encodeURIComponent(next)}`);
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Rotate the access token using the stored refresh token.
 * Concurrent callers share one request (mutex) so the single-use refresh
 * token is never burned twice. Returns true when new tokens were stored.
 */
export function refreshAdminSession(): Promise<boolean> {
	if (refreshInFlight) return refreshInFlight;
	refreshInFlight = performRefresh().finally(() => {
		refreshInFlight = null;
	});
	return refreshInFlight;
}

async function performRefresh(): Promise<boolean> {
	const refreshToken = getAdminRefreshToken();
	if (!refreshToken) return false;

	let response: Response;
	try {
		response = await fetch(REFRESH_PATH, {
			method: 'POST',
			headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
			body: JSON.stringify({ refresh_token: refreshToken }),
			cache: 'no-store',
		});
	} catch {
		// Network failure: keep the session, the caller reports the 401.
		return false;
	}

	if (response.status === 401 || response.status === 403 || response.status === 400) {
		clearAdminTokens();
		redirectToAdminLogin();
		return false;
	}
	if (!response.ok) return false;

	const payload = (await response.json().catch(() => null)) as {
		data?: { session?: { access_token?: string; refresh_token?: string } };
	} | null;
	const accessToken = payload?.data?.session?.access_token;
	if (!accessToken) {
		clearAdminTokens();
		redirectToAdminLogin();
		return false;
	}
	setAdminTokens(accessToken, payload?.data?.session?.refresh_token || refreshToken);
	return true;
}
