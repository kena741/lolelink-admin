import { describe, expect, it } from 'vitest';
import { buildServiceAddressPayload, validateServiceAddress } from '../service-address';

describe('service-address', () => {
    it('requires a non-empty address', () => {
        expect(
            validateServiceAddress({ address: '   ', latitude: 9.03, longitude: 38.74 })
        ).toBe('Service address is required');
    });

    it('requires finite selected coordinates', () => {
        expect(validateServiceAddress({ address: 'Bole, Addis Ababa', latitude: null, longitude: null }))
            .toMatch(/coordinates/i);
        expect(
            validateServiceAddress({
                address: 'Bole, Addis Ababa',
                latitude: Number.NaN,
                longitude: 38.74,
            })
        ).toMatch(/coordinates/i);
    });

    it('builds the service payload from a selected address and coordinates', () => {
        const value = { address: '  Bole, Addis Ababa  ', latitude: 9.032, longitude: 38.7469 };
        expect(validateServiceAddress(value)).toBeNull();
        expect(buildServiceAddressPayload(value)).toEqual({
            address: 'Bole, Addis Ababa',
            location: { latitude: 9.032, longitude: 38.7469 },
        });
    });

    it('returns null payload when validation fails', () => {
        expect(
            buildServiceAddressPayload({ address: 'Bole', latitude: null, longitude: null })
        ).toBeNull();
    });
});
