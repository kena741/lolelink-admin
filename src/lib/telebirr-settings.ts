export type TelebirrSettingValue = string | boolean | number | undefined;

export interface TelebirrSettings {
    name?: string;
    enable?: boolean;
    fabricAppId?: string;
    appSecret?: string;
    merchantAppId?: string;
    merchantCode?: string;
    privateKey?: string;
    environment?: string;
    baseUrl?: string;
    webBaseUrl?: string;
    annld?: string;
    [key: string]: TelebirrSettingValue;
}

const TELEBIRR_STRING_KEYS = [
    'name',
    'fabricAppId',
    'appSecret',
    'merchantAppId',
    'merchantCode',
    'privateKey',
    'environment',
    'baseUrl',
    'webBaseUrl',
    'annld',
] as const;

function parseObjectValue(value: unknown): Record<string, unknown> {
    if (!value) return {};
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value) as Record<string, unknown>;
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch {
            return {};
        }
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
    return {};
}

function parseBooleanSetting(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
        if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    }
    return fallback;
}

function buildTelebirrSettings(raw: Record<string, unknown>): TelebirrSettings {
    const settings: TelebirrSettings = {};
    for (const [key, value] of Object.entries(raw)) {
        if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') {
            settings[key] = typeof value === 'string' ? value.trim() : value;
        }
    }
    settings.name = (typeof raw.name === 'string' ? raw.name.trim() : '') || 'Telebirr';
    // Matches zemen-web: Telebirr is enabled unless explicitly disabled.
    settings.enable = parseBooleanSetting(raw.enable, true);
    for (const key of TELEBIRR_STRING_KEYS) {
        const value = raw[key];
        if (typeof value === 'string') {
            settings[key] = value.trim();
        } else if (key === 'name') {
            settings.name = 'Telebirr';
        }
    }
    return settings;
}

/** Parse the stored `payment.telebirr` object for display. */
export function normalizeTelebirrSettings(value: unknown): TelebirrSettings | undefined {
    const raw = parseObjectValue(value);
    if (Object.keys(raw).length === 0) return undefined;
    return buildTelebirrSettings(raw);
}

/** Normalize a submitted Telebirr settings object before storing it. */
export function normalizeTelebirrSettingsForStorage(value: unknown): TelebirrSettings {
    return buildTelebirrSettings(parseObjectValue(value));
}
