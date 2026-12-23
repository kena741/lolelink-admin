import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProviderAddressPicker } from '@/components/ProviderAddressPicker';
import { loadGoogleMapsPlaces } from '@/lib/google-maps-loader';
import type { ProviderAddressValue } from '@/lib/provider-location';

vi.mock('@/lib/google-maps-loader', () => ({
    ADDIS_ABABA_CENTER: { lat: 9.032, lng: 38.7469 },
    ADDIS_ABABA_BOUNDS: { south: 8.83, west: 38.65, north: 9.12, east: 38.92 },
    loadGoogleMapsPlaces: vi.fn(() => Promise.resolve()),
}));

let placeListener: (() => void) | null = null;
let currentPlace: {
    formatted_address?: string;
    name?: string;
    geometry?: { location?: { lat: () => number; lng: () => number } };
} = {};

class FakeAutocomplete {
    opts: unknown;
    constructor(_input: HTMLInputElement, opts?: unknown) {
        this.opts = opts;
    }
    addListener(event: string, handler: () => void) {
        if (event === 'place_changed') placeListener = handler;
    }
    getPlace() {
        return currentPlace;
    }
}

function Harness({
    initialValue = {
        address: '',
        latitude: null,
        longitude: null,
    },
}: {
    initialValue?: ProviderAddressValue;
}) {
    const [value, setValue] = useState<ProviderAddressValue>(initialValue);
    return (
        <>
            <ProviderAddressPicker id="test-address" value={value} onChange={setValue} required />
            <output data-testid="address-value">{JSON.stringify(value)}</output>
        </>
    );
}

describe('ProviderAddressPicker', () => {
    beforeEach(() => {
        placeListener = null;
        currentPlace = {};
        window.google = {
            maps: {
                places: { Autocomplete: FakeAutocomplete },
                event: { clearInstanceListeners: vi.fn() },
            },
        } as unknown as typeof window.google;
    });

    afterEach(() => {
        delete window.google;
    });

    it('updates the bound value from a selected address suggestion with coordinates', async () => {
        render(<Harness />);
        const input = screen.getByLabelText(/Address/i) as HTMLInputElement;
        await waitFor(() => expect(input).not.toBeDisabled());

        fireEvent.change(input, { target: { value: 'Bole' } });
        expect(JSON.parse(screen.getByTestId('address-value').textContent ?? '')).toEqual({
            address: 'Bole',
            latitude: null,
            longitude: null,
        });

        currentPlace = {
            formatted_address: 'Bole, Addis Ababa, Ethiopia',
            geometry: { location: { lat: () => 9.01, lng: () => 38.78 } },
        };
        await act(async () => {
            placeListener?.();
        });

        expect(JSON.parse(screen.getByTestId('address-value').textContent ?? '')).toEqual({
            address: 'Bole, Addis Ababa, Ethiopia',
            latitude: 9.01,
            longitude: 38.78,
        });
    });

    it('clears stale coordinates when the address text is edited manually', async () => {
        render(<Harness />);
        const input = screen.getByLabelText(/Address/i) as HTMLInputElement;
        await waitFor(() => expect(input).not.toBeDisabled());

        currentPlace = {
            formatted_address: 'Bole, Addis Ababa, Ethiopia',
            geometry: { location: { lat: () => 9.01, lng: () => 38.78 } },
        };
        await act(async () => {
            placeListener?.();
        });
        expect(JSON.parse(screen.getByTestId('address-value').textContent ?? '')).toMatchObject({
            latitude: 9.01,
            longitude: 38.78,
        });

        fireEvent.change(input, { target: { value: 'Bole, Addis Ababa, Ethiopia (edited)' } });
        expect(JSON.parse(screen.getByTestId('address-value').textContent ?? '')).toEqual({
            address: 'Bole, Addis Ababa, Ethiopia (edited)',
            latitude: null,
            longitude: null,
        });
    });

    it('allows address editing when Google Maps is unavailable', async () => {
        vi.mocked(loadGoogleMapsPlaces).mockRejectedValueOnce(
            new Error('Missing NEXT_PUBLIC_GOOGLE_MAPS_API_KEY')
        );
        render(
            <Harness
                initialValue={{
                    address: 'Existing address',
                    latitude: 9.01,
                    longitude: 38.78,
                }}
            />
        );

        const input = screen.getByLabelText(/Address/i) as HTMLInputElement;
        await waitFor(() => expect(input).not.toBeDisabled());

        fireEvent.change(input, { target: { value: 'Edited address' } });
        expect(JSON.parse(screen.getByTestId('address-value').textContent ?? '')).toEqual({
            address: 'Edited address',
            latitude: 9.01,
            longitude: 38.78,
        });
    });
});
