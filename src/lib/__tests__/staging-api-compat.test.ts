import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { GET, DELETE } from '@/app/api/v1/[...path]/route';
import activityLogReducer, { fetchActivityLogs } from '@/features/admin/activityLogSlice';
import bookedServiceReducer, { updateBookingStatus } from '@/features/bookedService/bookedServiceSlice';

describe('staging API compatibility fixes', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('proxy preserves Content-Disposition header and handles 204 responses without body', async () => {
		const csvBody = 'id,amount\n1,100\n';
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(csvBody, {
					status: 200,
					headers: {
						'Content-Type': 'text/csv; charset=utf-8',
						'Content-Disposition': 'attachment; filename="payout-audit.csv"',
					},
				}),
			)
			.mockResolvedValueOnce(new Response(null, { status: 204 }));

		vi.stubGlobal('fetch', fetchMock);

		const csvRes = await GET(
			new Request('http://localhost:3000/api/v1/admin/finance/export-audit'),
			{ params: Promise.resolve({ path: ['admin', 'finance', 'export-audit'] }) },
		);
		expect(csvRes.status).toBe(200);
		expect(csvRes.headers.get('Content-Type')).toContain('text/csv');
		expect(csvRes.headers.get('Content-Disposition')).toBe(
			'attachment; filename="payout-audit.csv"',
		);
		expect(await csvRes.text()).toBe(csvBody);

		const delRes = await DELETE(
			new Request('http://localhost:3000/api/v1/admin/handymen/abc', { method: 'DELETE' }),
			{ params: Promise.resolve({ path: ['admin', 'handymen', 'abc'] }) },
		);
		expect(delRes.status).toBe(204);
	});

	it('fetchActivityLogs reads FastAPI count field as total', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				Response.json({
					data: [
						{
							id: 'log-1',
							createdAt: '2026-12-15T10:00:00Z',
							action: 'update',
							resourceType: 'booking',
							summary: 'Updated booking',
							metadata: {},
							env: 'staging',
						},
					],
					count: 42,
				}),
			),
		);

		const store = configureStore({ reducer: { activityLog: activityLogReducer } });
		await store.dispatch(fetchActivityLogs({ limit: 10, offset: 0 }));

		const state = store.getState().activityLog;
		expect(state.total).toBe(42);
		expect(state.logs).toHaveLength(1);
	});

	it('updateBookingStatus reads camelCase BookingTransitionResponse fields', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				Response.json({
					ok: true,
					status: 'completed',
					unchanged: false,
					providerPayout: 900,
					providerClawback: null,
					customerRefund: null,
				}),
			),
		);

		const store = configureStore({ reducer: { bookedService: bookedServiceReducer } });
		const action = await store.dispatch(
			updateBookingStatus({ bookingId: 'bkg-1', status: 'completed' }),
		);

		expect(action.type).toBe('bookedService/updateBookingStatus/fulfilled');
		expect(action.payload).toMatchObject({
			bookingId: 'bkg-1',
			status: 'completed',
			provider_payout: { skipped: false, amount: 900, walletAmount: 0 },
			provider_clawback: null,
			customer_refund: null,
		});
	});
});
