import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_ACCESS_COOKIE, ADMIN_REFRESH_COOKIE } from '@/lib/auth/adminTokenStore';

export async function middleware(request: NextRequest) {
	const adminToken = request.cookies.get(ADMIN_ACCESS_COOKIE)?.value;
	// Access token may be expired while the refresh token is still valid; the
	// client rotates it on the first 401, so don't bounce the navigation.
	const refreshToken = request.cookies.get(ADMIN_REFRESH_COOKIE)?.value;
	if (adminToken || refreshToken) return NextResponse.next();

	const loginUrl = request.nextUrl.clone();
	loginUrl.pathname = '/login';
	loginUrl.searchParams.set('error', 'auth');
	loginUrl.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
	return NextResponse.redirect(loginUrl);
}

export const config = {
	matcher: ['/admin/:path*'],
};
