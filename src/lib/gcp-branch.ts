/** When true, admin UI talks to Cloud Run FastAPI only (no Supabase BFF). */
export const IS_GCP_BRANCH = false;

export const GCP_NO_SUPABASE =
	'Supabase is disabled on this branch. Use the GCP backend (/api/v1).';

export const GCP_API_NOT_READY =
	'This action is not available on the GCP backend yet.';

/** Main Supabase-backed admin supports booking provider/customer reassignment. */
export const SUPPORTS_BOOKING_REASSIGNMENT = true;
