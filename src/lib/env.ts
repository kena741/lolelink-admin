const STAGING_API_BASE =
	'https://zemen-service-backend-staging-558278833956.europe-west4.run.app';

/** FastAPI Cloud Run base (no trailing slash). Defaults to staging when unset. */
export function getApiBaseUrl(): string {
	const raw =
		process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
		process.env.API_BASE_URL?.trim() ||
		STAGING_API_BASE;
	return raw.replace(/\/$/, '');
}
