import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

/** Kept for RTK Query wiring; main uses Supabase BFF + adminFetch, not /api/v1. */
export const baseApi = createApi({
	reducerPath: 'api',
	baseQuery: fetchBaseQuery({
		baseUrl: '/api',
		credentials: 'include',
	}),
	tagTypes: ['Booking', 'BookingList'],
	endpoints: () => ({}),
});
