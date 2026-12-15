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
