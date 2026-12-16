/**
 * Valid service `type` values accepted by the backend.
 * Keep in sync with app/domain/catalog.py ServiceType (StrEnum) in zemen_backend:
 *   FIXED = "fixed", FLEXIBLE = "flexible" (create default: "fixed").
 *
 * The backend rejects anything else (including "" and legacy "Fixed"/"Hourly"),
 * so always send the normalized value.
 */
export const SERVICE_TYPE_VALUES = ['fixed', 'flexible'] as const;

export type ServiceTypeValue = (typeof SERVICE_TYPE_VALUES)[number];

/**
 * Normalizes any incoming type value to a backend-valid ServiceType.
 * Empty/unknown values fall back to the backend default ("fixed").
 */
export function normalizeServiceType(value: unknown): ServiceTypeValue {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return normalized === 'flexible' ? 'flexible' : 'fixed';
}

/**
 * Valid service `serviceLocationMode` values accepted by the backend:
 *   onsite | remote | hybrid (legacy "offsite" is treated as "hybrid").
 */
export const SERVICE_LOCATION_MODE_VALUES = ['onsite', 'remote', 'hybrid'] as const;

export type ServiceLocationModeValue = (typeof SERVICE_LOCATION_MODE_VALUES)[number];

export function normalizeServiceLocationMode(value: unknown): ServiceLocationModeValue {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (normalized === 'remote' || normalized === 'hybrid') return normalized;
    if (normalized === 'offsite') return 'hybrid';
    return 'onsite';
}
