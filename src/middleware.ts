import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_ACCESS_COOKIE } from '@/lib/auth/adminTokenStore';

export async function middleware(request: NextRequest) {
	const adminToken = request.cookies.get(ADMIN_ACCESS_COOKIE)?.value;
	if (adminToken) return NextResponse.next();

	const loginUrl = request.nextUrl.clone();
	loginUrl.pathname = '/login';
	loginUrl.searchParams.set('error', 'auth');
	loginUrl.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
	return NextResponse.redirect(loginUrl);
}

export const config = {
	matcher: ['/admin/:path*'],
};
