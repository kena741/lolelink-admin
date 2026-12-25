import { describe, expect, it } from 'vitest';
import {
    normalizeTelebirrSettings,
    normalizeTelebirrSettingsForStorage,
} from '@/lib/telebirr-settings';

describe('telebirr-settings', () => {
    it('normalizes stored telebirr settings and defaults enable/name', () => {
        expect(normalizeTelebirrSettings(null)).toBeUndefined();
        expect(normalizeTelebirrSettings('{}')).toBeUndefined();

        expect(
            normalizeTelebirrSettings(
                JSON.stringify({
                    enable: 'false',
                    name: '  Telebirr  ',
                    fabricAppId: ' fabric ',
                    merchantCode: 12345,
                    privateKey: ' key\n',
                })
            )
        ).toEqual({
            enable: false,
            name: 'Telebirr',
            fabricAppId: 'fabric',
            merchantCode: 12345,
            privateKey: 'key',
        });

        expect(normalizeTelebirrSettings({})).toBeUndefined();
        expect(normalizeTelebirrSettings({ fabricAppId: 'fabric' })).toMatchObject({
            enable: true,
            name: 'Telebirr',
            fabricAppId: 'fabric',
        });
    });

    it('saves structured fields and accepts missing keys', () => {
        expect(
            normalizeTelebirrSettingsForStorage({
                enable: 'on',
                environment: ' test ',
                appSecret: ' secret ',
                privateKey: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
                baseUrl: ' https://example.test/gateway ',
                webBaseUrl: '',
                annld: ' legacy-value ',
            })
        ).toEqual({
            annld: 'legacy-value',
            enable: true,
            name: 'Telebirr',
            environment: 'test',
            appSecret: 'secret',
            privateKey: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
            baseUrl: 'https://example.test/gateway',
            webBaseUrl: '',
        });

        expect(normalizeTelebirrSettingsForStorage({ enable: false })).toEqual({
            enable: false,
            name: 'Telebirr',
        });
    });
});
