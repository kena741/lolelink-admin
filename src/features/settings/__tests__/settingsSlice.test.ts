import { describe, expect, it } from 'vitest';
import { toTelebirrSettings } from '../settingsSlice';

describe('toTelebirrSettings', () => {
    it('preserves boolean enable and isSandbox flags', () => {
        expect(toTelebirrSettings({
            name: 'Telebirr',
            enable: true,
            isSandbox: true,
            appId: 'app-id',
        })).toEqual({
            name: 'Telebirr',
            enable: true,
            isSandbox: true,
            appId: 'app-id',
        });
    });

    it('coerces legacy string booleans instead of treating "false" as truthy', () => {
        expect(toTelebirrSettings({
            name: 'Telebirr',
            enable: 'false',
            isSandbox: 'true',
        })).toMatchObject({
            enable: false,
            isSandbox: true,
        });
    });

    it('defaults missing flags and name', () => {
        expect(toTelebirrSettings({ appId: 'app-id' })).toMatchObject({
            name: 'Telebirr',
            enable: false,
            isSandbox: false,
            appId: 'app-id',
        });
    });

    it('returns undefined for empty values', () => {
        expect(toTelebirrSettings(null)).toBeUndefined();
        expect(toTelebirrSettings({})).toBeUndefined();
    });
});
