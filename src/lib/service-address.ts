import type { ProviderAddressValue } from '@/lib/provider-location';

export interface ServiceAddressPayload {
    address: string;
    location: {
        latitude: number;
        longitude: number;
    };
}

export function validateServiceAddress(value: ProviderAddressValue): string | null {
    if (!(value.address ?? '').trim()) {
        return 'Service address is required';
    }
    const lat = value.latitude;
    const lng = value.longitude;
    if (
        typeof lat !== 'number' ||
        typeof lng !== 'number' ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng)
    ) {
        return 'Select a service address suggestion or pick it on the map so coordinates are set';
    }
    return null;
}

export function buildServiceAddressPayload(
    value: ProviderAddressValue
): ServiceAddressPayload | null {
    if (validateServiceAddress(value)) return null;
    return {
        address: value.address.trim(),
        location: {
            latitude: value.latitude as number,
            longitude: value.longitude as number,
        },
    };
}
