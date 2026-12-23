/** feat/gcp-api-staging: no Supabase data path — Cloud Run FastAPI only. */
export const IS_GCP_BRANCH = true;

export const GCP_NO_SUPABASE =
	'Supabase is disabled on this branch. Use the GCP backend (/api/v1).';

export const GCP_API_NOT_READY =
	'This action is not available on the GCP backend yet.';

/** Staging admin schema has no booking relation fields for provider/customer/handyman changes. */
export const SUPPORTS_BOOKING_REASSIGNMENT = false;
