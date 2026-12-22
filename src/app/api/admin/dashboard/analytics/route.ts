import { NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/admin-auth';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import {
    computeDashboardRevenueBreakdown,
    type DashboardBookingCommissionRow,
    type DashboardJobRequestRow,
    type DashboardWalletRow,
} from '@/lib/dashboard-revenue-metrics';
import {
    isDateInDashboardRange,
    parseDashboardRange,
} from '@/lib/dashboard-range';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';

export async function GET(request: Request) {
    const auth = await requireAdminSession(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const url = new URL(request.url);
    const range = parseDashboardRange(url.searchParams.get('range')) ?? '30d';
    const supabaseAdmin = getSupabaseAdminFromRequest(request);

    const [{ data: walletRows, error: walletError }, { data: bookings, error: bookingsError }, { data: jobRequests, error: jobRequestsError }] =
        await Promise.all([
            fetchAllSupabaseRows<DashboardWalletRow>(() =>
                supabaseAdmin
                    .from('wallet_transaction')
                    .select('*')
                    .order('id', { ascending: true })
            ),
            fetchAllSupabaseRows<DashboardBookingCommissionRow>(() =>
                supabaseAdmin
                    .from('booked_service')
                    .select('*')
                    .or('is_archived.is.null,is_archived.eq.false')
                    .order('id', { ascending: true })
            ),
            fetchAllSupabaseRows<DashboardJobRequestRow>(() =>
                supabaseAdmin
                    .from('job_request')
                    .select('id, createdAt, is_paid, price, title, status')
                    .order('id', { ascending: true })
            ),
        ]);

    const queryError = walletError ?? bookingsError ?? jobRequestsError;
    if (queryError) {
        return NextResponse.json({ error: queryError.message }, { status: 500 });
    }

    const rangedWalletRows = (walletRows ?? []).filter((row) =>
        isDateInDashboardRange(row.createdDate ?? null, range)
    );
    const rangedBookings = (bookings ?? []).filter((row) =>
        isDateInDashboardRange(row.createdAt ?? null, range)
    );
    const rangedJobRequests = (jobRequests ?? []).filter((row) =>
        isDateInDashboardRange(row.createdAt ?? null, range)
    );

    const revenueBreakdown = computeDashboardRevenueBreakdown({
        walletRows: rangedWalletRows,
        bookings: rangedBookings,
        jobRequests: rangedJobRequests,
    });

    return NextResponse.json({
        data: {
            range,
            revenueBreakdown,
            totals: {
                walletRows: rangedWalletRows.length,
                bookings: rangedBookings.length,
                jobRequests: rangedJobRequests.length,
            },
        },
    });
}
