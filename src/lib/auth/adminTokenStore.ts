const ACCESS_KEY = 'admin_access_token';
const REFRESH_KEY = 'admin_refresh_token';
export const ADMIN_ACCESS_COOKIE = 'admin_access_token';

function canUseStorage(): boolean {
	return typeof window !== 'undefined' && !!window.localStorage;
}

export function getAdminAccessToken(): string | null {
	if (!canUseStorage()) return null;
	return window.localStorage.getItem(ACCESS_KEY);
}

export function hasAdminSession(): boolean {
	return Boolean(getAdminAccessToken());
}

export function setAdminTokens(accessToken: string, refreshToken: string, maxAgeSec = 60 * 60 * 8): void {
	if (!canUseStorage()) return;
	window.localStorage.setItem(ACCESS_KEY, accessToken);
	window.localStorage.setItem(REFRESH_KEY, refreshToken);
	// Middleware can't read localStorage — mirror access token in a cookie.
	document.cookie = `${ADMIN_ACCESS_COOKIE}=${encodeURIComponent(accessToken)}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
}

export function clearAdminTokens(): void {
	if (!canUseStorage()) return;
	window.localStorage.removeItem(ACCESS_KEY);
	window.localStorage.removeItem(REFRESH_KEY);
	document.cookie = `${ADMIN_ACCESS_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}
