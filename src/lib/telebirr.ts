import { constants as cryptoConstants, createPrivateKey, randomInt, sign as cryptoSign } from 'crypto';
import * as https from 'https';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseObjectValue } from '@/lib/chapa-config';

const BASE_URL_TEST = 'https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway';
const BASE_URL_PRODUCTION =
    'https://superapp.ethiomobilemoney.et:38443/apiaccess/payment/gateway';

const EXCLUDED_SIGN_FIELDS = new Set([
    'sign',
    'sign_type',
    'header',
    'refund_info',
    'openType',
    'raw_request',
    'biz_content',
]);

const NONCE_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface TelebirrConfig {
    enable?: boolean;
    name?: string;
    fabricAppId?: string;
    appSecret?: string;
    merchantAppId?: string;
    merchantCode?: string;
    privateKey?: string;
    environment?: string;
    baseUrl?: string;
    webBaseUrl?: string;
}

export interface ResolvedTelebirrConfig {
    fabricAppId: string;
    appSecret: string;
    merchantAppId: string;
    merchantCode: string;
    privateKey: string;
    baseUrl: string;
    verifySsl: boolean;
}

export interface TelebirrRefundResult {
    ok: boolean;
    status: string;
    refundOrderId: string | null;
    error: string | null;
}

type SignableRequest = Record<string, unknown> & {
    biz_content?: Record<string, unknown>;
};

function env(name: string): string {
    return (process.env[name] ?? '').trim();
}

function resolveBaseUrl(environment: string): string {
    const envName = environment.toLowerCase();
    if (['production', 'prod', 'live'].includes(envName)) return BASE_URL_PRODUCTION;
    return BASE_URL_TEST;
}

/** Ethio Telecom often issues bare base64 DER — normalize to PEM. */
export function normalizePrivateKey(key: string): string {
    const trimmed = key.trim();
    if (!trimmed) return trimmed;
    if (trimmed.includes('-----BEGIN')) {
        return trimmed.replace(/\\n/g, '\n');
    }
    const body = trimmed.replace(/\\n/g, '').replace(/\s+/g, '');
    const wrapped = body.match(/.{1,64}/g)?.join('\n') ?? body;
    const candidates = ['PRIVATE KEY', 'RSA PRIVATE KEY'].map(
        (label) => `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----\n`
    );
    for (const pem of candidates) {
        try {
            createPrivateKey(pem);
            return pem;
        } catch {
            /* try next */
        }
    }
    return candidates[0]!;
}

export function resolveTelebirrSettings(settingsData: unknown): TelebirrConfig {
    const root = parseObjectValue(settingsData);
    const maybe = root.telebirr;
    if (!maybe || typeof maybe !== 'object') return {};
    return maybe as TelebirrConfig;
}

export async function loadTelebirrConfig(
    admin: SupabaseClient
): Promise<ResolvedTelebirrConfig | null> {
    let fromDb: TelebirrConfig = {};
    const { data } = await admin
        .from('app_settings')
        .select('data')
        .eq('id', 'payment')
        .maybeSingle();
    fromDb = resolveTelebirrSettings((data as { data?: unknown } | null)?.data);

    const environment = env('TELEBIRR_ENVIRONMENT') || fromDb.environment || 'production';
    const baseUrl = env('TELEBIRR_BASE_URL') || fromDb.baseUrl || resolveBaseUrl(environment);

    const fabricAppId = env('TELEBIRR_FABRIC_APP_ID') || String(fromDb.fabricAppId ?? '').trim();
    const appSecret = env('TELEBIRR_APP_SECRET') || String(fromDb.appSecret ?? '').trim();
    const merchantAppId =
        env('TELEBIRR_MERCHANT_APP_ID') || String(fromDb.merchantAppId ?? '').trim();
    const merchantCode =
        env('TELEBIRR_MERCHANT_CODE') ||
        env('TELEBIRR_SHORT_CODE') ||
        String(fromDb.merchantCode ?? '').trim();
    const privateKeyRaw = env('TELEBIRR_PRIVATE_KEY') || String(fromDb.privateKey ?? '').trim();

    if (!fabricAppId || !appSecret || !merchantAppId || !merchantCode || !privateKeyRaw) {
        return null;
    }

    const verifySslEnv = env('TELEBIRR_VERIFY_SSL').toLowerCase();
    const verifySsl =
        verifySslEnv === 'false' || verifySslEnv === '0'
            ? false
            : verifySslEnv === 'true' || verifySslEnv === '1'
              ? true
              : environment !== 'test' && environment !== 'development';

    return {
        fabricAppId,
        appSecret,
        merchantAppId,
        merchantCode,
        privateKey: normalizePrivateKey(privateKeyRaw),
        baseUrl: baseUrl.replace(/\/$/, ''),
        verifySsl,
    };
}

function createTimestamp(): string {
    return Math.floor(Date.now() / 1000).toString();
}

function createNonceStr(): string {
    let str = '';
    for (let i = 0; i < 32; i++) {
        str += NONCE_CHARS[randomInt(0, NONCE_CHARS.length)];
    }
    return str;
}

function buildCanonicalString(fields: Record<string, unknown>): string {
    const fieldMap = new Map<string, unknown>();
    for (const [key, value] of Object.entries(fields)) {
        if (EXCLUDED_SIGN_FIELDS.has(key)) continue;
        fieldMap.set(key, value);
    }
    const biz = fields.biz_content;
    if (biz && typeof biz === 'object' && !Array.isArray(biz)) {
        for (const [key, value] of Object.entries(biz as Record<string, unknown>)) {
            if (EXCLUDED_SIGN_FIELDS.has(key)) continue;
            fieldMap.set(key, value);
        }
    }
    const sortedKeys = [...fieldMap.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return sortedKeys.map((key) => `${key}=${String(fieldMap.get(key))}`).join('&');
}

function signRequestObject(privateKey: string, requestObject: SignableRequest): string {
    const canonical = buildCanonicalString(requestObject);
    const signature = cryptoSign('sha256', Buffer.from(canonical, 'utf8'), {
        key: privateKey,
        padding: cryptoConstants.RSA_PKCS1_PSS_PADDING,
        saltLength: 32,
    });
    return signature.toString('base64');
}

export function sanitizeMerchOrderId(raw: string): string {
    const base = raw.trim().split('?')[0]?.split('&')[0]?.split('#')[0] ?? '';
    return base.replace(/[^A-Za-z0-9]/g, '').slice(0, 64);
}

function sanitizeTitle(title: string): string {
    return (
        title
            .replace(/[^\w\s\-.,&()]/g, '')
            .trim()
            .slice(0, 128) || 'Zemen refund'
    );
}

function formatAmount(amount: string | number): string {
    const n = typeof amount === 'number' ? amount : Number.parseFloat(amount);
    if (!Number.isFinite(n) || n <= 0) {
        throw new Error('Invalid refund amount');
    }
    return n.toFixed(2);
}

async function postJson(
    url: string,
    headers: Record<string, string>,
    body: unknown,
    verifySsl: boolean
): Promise<{ status: number; json: Record<string, unknown> }> {
    const payload = JSON.stringify(body);

    if (verifySsl) {
        const response = await fetch(url, {
            method: 'POST',
            headers,
            body: payload,
            cache: 'no-store',
        });
        const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
        return { status: response.status, json };
    }

    return new Promise((resolve, reject) => {
        const parsed = new URL(url);
        const req = https.request(
            {
                hostname: parsed.hostname,
                port: parsed.port || 443,
                path: `${parsed.pathname}${parsed.search}`,
                method: 'POST',
                headers: {
                    ...headers,
                    'Content-Length': Buffer.byteLength(payload),
                },
                rejectUnauthorized: false,
            },
            (res) => {
                const chunks: Buffer[] = [];
                res.on('data', (chunk) => chunks.push(chunk));
                res.on('end', () => {
                    const text = Buffer.concat(chunks).toString('utf8');
                    let json: Record<string, unknown> = {};
                    try {
                        json = JSON.parse(text) as Record<string, unknown>;
                    } catch {
                        json = { raw: text };
                    }
                    resolve({ status: res.statusCode ?? 0, json });
                });
            }
        );
        req.on('error', reject);
        req.write(payload);
        req.end();
    });
}

async function applyFabricToken(config: ResolvedTelebirrConfig): Promise<string> {
    const { status, json } = await postJson(
        `${config.baseUrl}/payment/v1/token`,
        {
            'Content-Type': 'application/json',
            'X-APP-Key': config.fabricAppId,
        },
        { appSecret: config.appSecret },
        config.verifySsl
    );

    const token = String(json.token ?? '').trim();
    if (status < 200 || status >= 300 || !token) {
        const detail = json.errorMsg ?? json.message ?? json.error ?? json.errorCode ?? status;
        throw new Error(`Telebirr token failed: ${String(detail)}`);
    }
    return token.startsWith('Bearer ') ? token : `Bearer ${token}`;
}

async function sendSignedRequest(
    config: ResolvedTelebirrConfig,
    path: string,
    reqObject: SignableRequest,
    fabricToken: string
): Promise<Record<string, unknown>> {
    const { status, json } = await postJson(
        `${config.baseUrl}${path}`,
        {
            'Content-Type': 'application/json',
            'X-APP-Key': config.fabricAppId,
            Authorization: fabricToken,
        },
        reqObject,
        config.verifySsl
    );

    if (status < 200 || status >= 300) {
        throw new Error(`Telebirr request failed (${status}): ${JSON.stringify(json)}`);
    }

    const code = json.code != null ? String(json.code) : '';
    if (code && code !== '00000' && code !== '0') {
        throw new Error(
            `Telebirr API error ${code}: ${String(json.msg ?? json.message ?? JSON.stringify(json))}`
        );
    }

    return json;
}

/**
 * Refund a paid Telebirr order back to the customer's Telebirr wallet.
 * Uses the documented payment.refund gateway call.
 */
export async function refundTelebirrOrder(params: {
    config: ResolvedTelebirrConfig;
    merchOrderId: string;
    refundRequestNo: string;
    amount: string | number;
    reason?: string;
}): Promise<TelebirrRefundResult> {
    const merchOrderId = sanitizeMerchOrderId(params.merchOrderId);
    const refundRequestNo = params.refundRequestNo.replace(/[^A-Za-z0-9]/g, '').slice(0, 64);
    if (!merchOrderId || !refundRequestNo) {
        return {
            ok: false,
            status: '',
            refundOrderId: null,
            error: 'Missing Telebirr order or refund reference',
        };
    }

    try {
        const amount = formatAmount(params.amount);
        const fabricToken = await applyFabricToken(params.config);
        const req: SignableRequest = {
            timestamp: createTimestamp(),
            nonce_str: createNonceStr(),
            method: 'payment.refund',
            version: '1.0',
            biz_content: {
                appid: params.config.merchantAppId,
                merch_code: params.config.merchantCode,
                merch_order_id: merchOrderId,
                refund_request_no: refundRequestNo,
                refund_reason: sanitizeTitle(params.reason ?? 'Booking refund'),
                actual_amount: amount,
                trans_currency: 'ETB',
            },
        };
        req.sign = signRequestObject(params.config.privateKey, req);
        req.sign_type = 'SHA256WithRSA';

        const result = await sendSignedRequest(
            params.config,
            '/payment/v1/merchant/refund',
            req,
            fabricToken
        );
        const biz = (result.biz_content ?? {}) as Record<string, unknown>;
        const refundStatus = String(biz.refund_status ?? '')
            .trim()
            .toUpperCase();
        const topResult = String(result.result ?? '')
            .trim()
            .toUpperCase();
        const ok =
            refundStatus === 'REFUND_SUCCESS' ||
            refundStatus === 'REFUNDING' ||
            refundStatus === 'REFUND_DUPLICATED' ||
            (refundStatus === '' && topResult === 'SUCCESS');
        return {
            ok,
            status: refundStatus || topResult,
            refundOrderId: String(biz.refund_order_id ?? '').trim() || null,
            error: ok ? null : String(result.msg ?? 'Telebirr refund failed'),
        };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Telebirr refund failed';
        if (
            message.toUpperCase().includes('REFUND_DUPLICATED') ||
            message.toLowerCase().includes('duplicate')
        ) {
            return {
                ok: true,
                status: 'REFUND_DUPLICATED',
                refundOrderId: null,
                error: null,
            };
        }
        return {
            ok: false,
            status: '',
            refundOrderId: null,
            error: message,
        };
    }
}
