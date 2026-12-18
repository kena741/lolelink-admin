import { baseApi } from '@/store/baseApi';
import { filterValidBookStatuses } from '@/lib/booking-statuses';

/** FastAPI admin booking list/detail item (camelCase). */
export interface BookingDetailResponseItem {
	id: string;
	providerId: string;
	customerId?: string | null;
	serviceId?: string | null;
	serviceName?: string | null;
	customerName?: string;
	customerPhone?: string;
	customerEmail?: string | null;
	providerName?: string;
	providerPhone?: string | null;
	providerEmail?: string | null;
	price?: number;
	totalAmount?: number;
	quantity?: string | number;
	bookingDate?: string;
	paymentCompleted?: boolean;
	paymentStatus?: string | null;
	paymentType?: string | null;
	status?: string | null;
	description?: string | null;
	bookingAddress?: unknown;
	adminCommission?: string | number | null;
	adminNote?: string | null;
	hireStage?: string | null;
	testingStartedAt?: string | null;
	testingEndsAt?: string | null;
	hireCancelledFrom?: string | null;
	needsDiscussion?: boolean | null;
	isArchived?: boolean | null;
	createdAt?: string;
}

interface BookingListResponse {
	data: BookingDetailResponseItem[];
}

interface BookingSingleResponse {
	data: BookingDetailResponseItem;
}

export interface ListBookingsArgs {
	statuses?: string[];
	includeArchived?: boolean;
	offset?: number;
	limit?: number;
}

export const bookingsApi = baseApi.injectEndpoints({
	endpoints: (build) => ({
		health: build.query<{ status: string; service?: string; environment?: string }, void>({
			query: () => '/health',
		}),
		listBookings: build.query<BookingDetailResponseItem[], ListBookingsArgs | void>({
			query: (args) => {
				const params: Record<string, string | number | boolean> = {
					// ponytail: FastAPI max 100; page more if admin list grows past that
					limit: args?.limit ?? 100,
					offset: args?.offset ?? 0,
					includeArchived: args?.includeArchived ?? false,
				};
				const search = new URLSearchParams();
				for (const [k, v] of Object.entries(params)) {
					search.set(k, String(v));
				}
				const validStatuses = filterValidBookStatuses(args?.statuses ?? []);
				for (const status of validStatuses) {
					search.append('statuses', status);
				}
				return `/admin/bookings?${search.toString()}`;
			},
			transformResponse: (response: BookingListResponse) => response.data ?? [],
			providesTags: (result) =>
				result
					? [
							...result.map(({ id }) => ({ type: 'Booking' as const, id })),
							{ type: 'BookingList' as const, id: 'LIST' },
						]
					: [{ type: 'BookingList' as const, id: 'LIST' }],
		}),
		getBookingById: build.query<BookingDetailResponseItem, string>({
			query: (id) => `/admin/bookings/${id}`,
			transformResponse: (response: BookingSingleResponse) => response.data,
			providesTags: (_result, _error, id) => [{ type: 'Booking', id }],
		}),
	}),
});

export const {
	useHealthQuery,
	useListBookingsQuery,
	useGetBookingByIdQuery,
	useLazyListBookingsQuery,
	useLazyGetBookingByIdQuery,
} = bookingsApi;
