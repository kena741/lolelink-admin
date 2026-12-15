import {
	createApi,
	fetchBaseQuery,
	type BaseQueryFn,
	type FetchArgs,
	type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { getAdminAccessToken, refreshAdminSession } from '@/lib/auth/adminTokenStore';

const rawBaseQuery = fetchBaseQuery({
	baseUrl: '/api/v1',
	prepareHeaders: (headers) => {
		const token = getAdminAccessToken();
		if (token) headers.set('Authorization', `Bearer ${token}`);
		return headers;
	},
});

/** Retry a 401 once after rotating the access token. */
const baseQueryWithRefresh: BaseQueryFn<
	string | FetchArgs,
	unknown,
	FetchBaseQueryError
> = async (args, api, extraOptions) => {
	let result = await rawBaseQuery(args, api, extraOptions);
	if (result.error?.status === 401) {
		const refreshed = await refreshAdminSession();
		if (refreshed) result = await rawBaseQuery(args, api, extraOptions);
	}
	return result;
};

export const baseApi = createApi({
	reducerPath: 'api',
	baseQuery: baseQueryWithRefresh,
	tagTypes: ['Booking', 'BookingList'],
	endpoints: () => ({}),
});
