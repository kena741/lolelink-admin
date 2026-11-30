import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { getAdminAccessToken } from '@/lib/auth/adminTokenStore';

export const baseApi = createApi({
	reducerPath: 'api',
	baseQuery: fetchBaseQuery({
		baseUrl: '/api/v1',
		prepareHeaders: (headers) => {
			const token = getAdminAccessToken();
			if (token) headers.set('Authorization', `Bearer ${token}`);
			return headers;
		},
	}),
	tagTypes: ['Booking', 'BookingList'],
	endpoints: () => ({}),
});
