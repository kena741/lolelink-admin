import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin-auth';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { bearerFromAdminRequest, sendSmsUpstream } from '@/lib/broadcast-notify';
import { resolveCustomerLoginEmail } from '@/lib/customer-phone-login';
import { buildRecipient } from '@/lib/sms';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import { generateTempPassword } from '@/lib/temp-password';

export const runtime = 'nodejs';

const USER_ID_NULLABLE_SQL =
    'ALTER TABLE public.provider ALTER COLUMN user_id DROP NOT NULL;';

interface CreateProviderBody {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
    country_code?: string;
    password?: string;
    admin_note?: string | null;
    /** false = lead row, no Auth / no SMS. Default true = create login with password. */
    create_auth?: boolean;
}

function buildSlug(firstName: string, lastName: string, seed: string): string {
    const raw = [firstName, lastName]
        .filter(Boolean)
        .join('-')
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
    return raw || `provider-${seed.slice(0, 8)}`;
}

async function insertProviderRow(
    admin: ReturnType<typeof getSupabaseAdminFromRequest>,
    row: Record<string, unknown>
): Promise<{ data: Record<string, unknown> | null; error: string | null; code?: string }> {
    const baseSlug = buildSlug(
        String(row.firstName ?? ''),
        String(row.lastName ?? ''),
        String(row.id ?? crypto.randomUUID())
    );
    let lastError: string | null = null;
    let lastCode: string | undefined;

    for (let attempt = 0; attempt < 25; attempt += 1) {
        const slug = attempt === 0 ? baseSlug : `${baseSlug}-${attempt + 1}`;
        const { data, error } = await admin
            .from('provider')
            .insert({ ...row, slug })
            .select(
                'id, user_id, firstName, lastName, email, phoneNumber, countryCode, slug, active, activation_paid, service_tier_max, admin_note, createdAt'
            )
            .single();

        if (!error && data) {
            return { data: data as Record<string, unknown>, error: null };
        }

        lastError = error?.message || 'Failed to create provider profile';
        lastCode = error?.code;
        const isSlugConflict =
            error?.code === '23505' &&
            (error.message.toLowerCase().includes('slug') ||
                error.message.toLowerCase().includes('provider_slug'));
        if (!isSlugConflict) break;
    }

    return { data: null, error: lastError, code: lastCode };
}

export async function GET(request: Request) {
    const auth = await requireAdminPermission(request, 'providers:read');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const admin = getSupabaseAdminFromRequest(request);
    try {
        const includeArchived =
            new URL(request.url).searchParams.get('includeArchived') === 'true';

        let query = admin
            .from('provider')
            .select('*')
            .order('createdAt', { ascending: false });

        if (!includeArchived) {
            query = query.is('archived_at', null);
        }

        const { data, error } = await query;
        if (error) {
            if (error.message.includes('referred_by')) {
                return NextResponse.json(
                    {
                        error:
                            'provider.referred_by column missing. Run migration 20261208063025_provider_referred_by.sql',
                    },
                    { status: 500 }
                );
            }
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ data: data ?? [] });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function POST(request: Request) {
    const auth = await requireAdminPermission(request, 'providers:write');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const admin = getSupabaseAdminFromRequest(request);
    try {
        const body = (await request.json()) as CreateProviderBody;
        const firstName = (body.first_name ?? '').trim();
        const lastName = (body.last_name ?? '').trim();
        const providedEmail = (body.email ?? '').trim().toLowerCase();
        const phoneRaw = (body.phone ?? '').trim();
        const countryCode = (body.country_code ?? '+251').trim() || '+251';
        const adminNote =
            typeof body.admin_note === 'string' ? body.admin_note.trim() || null : null;
        const createAuth = body.create_auth !== false;

        if (!firstName) return NextResponse.json({ error: 'first_name is required' }, { status: 400 });
        if (!phoneRaw) {
            return NextResponse.json(
                { error: createAuth ? 'phone is required to send login SMS' : 'phone is required' },
                { status: 400 }
            );
        }

        const resolved = resolveCustomerLoginEmail(providedEmail, phoneRaw);
        if (!resolved) {
            return NextResponse.json({ error: 'Invalid Ethiopian phone number' }, { status: 400 });
        }
        const { localPhone, email } = resolved;
        const recipient = buildRecipient(localPhone, countryCode);
        if (!recipient) {
            return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
        }

        const { data: existingByEmail } = await admin
            .from('provider')
            .select('id')
            .ilike('email', email)
            .maybeSingle();
        if (existingByEmail) {
            return NextResponse.json({ error: 'A provider with this email already exists' }, { status: 409 });
        }

        const { data: existingByPhone } = await admin
            .from('provider')
            .select('id')
            .or(`phoneNumber.eq.${localPhone},phoneNumber.eq.0${localPhone}`)
            .maybeSingle();
        if (existingByPhone) {
            return NextResponse.json({ error: 'A provider with this phone already exists' }, { status: 409 });
        }

        if (!createAuth) {
            const id = crypto.randomUUID();
            const inserted = await insertProviderRow(admin, {
                id,
                user_id: null,
                firstName,
                lastName: lastName || '',
                email,
                phoneNumber: localPhone,
                countryCode,
                userType: 'Provider',
                active: true,
                activation_paid: false,
                service_tier_max: 0,
                walletAmount: '0',
                verified_subcategory_ids: [],
                signupSource: 'admin',
                admin_note: adminNote,
            });

            if (!inserted.data) {
                const needsNullable =
                    inserted.code === '23502' &&
                    (inserted.error ?? '').toLowerCase().includes('user_id');
                return NextResponse.json(
                    {
                        error: needsNullable
                            ? `Lead providers need nullable user_id. Run in SQL editor: ${USER_ID_NULLABLE_SQL}`
                            : inserted.error || 'Failed to create provider lead',
                    },
                    { status: 500 }
                );
            }

            await logAdminActivity({
                request,
                action: 'create',
                resource_type: 'provider',
                resource_id: String(inserted.data.id),
                summary: `Created provider lead ${firstName} ${lastName} (${localPhone}) from admin`,
                metadata: { signup_source: 'admin', create_auth: false },
            });

            return NextResponse.json({ data: inserted.data, create_auth: false });
        }

        const password = (body.password ?? '').trim() || generateTempPassword();
        if (password.length < 6) {
            return NextResponse.json({ error: 'password must be at least 6 characters' }, { status: 400 });
        }

        const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            phone: recipient.replace(/^\+/, ''),
            phone_confirm: true,
            user_metadata: {
                full_name: [firstName, lastName].filter(Boolean).join(' '),
                role: 'provider',
            },
        });

        if (createUserError || !createdUser.user) {
            return NextResponse.json(
                { error: createUserError?.message || 'Failed to create auth user' },
                { status: 500 }
            );
        }

        const userId = createdUser.user.id;
        const inserted = await insertProviderRow(admin, {
            id: userId,
            user_id: userId,
            firstName,
            lastName: lastName || '',
            email,
            phoneNumber: localPhone,
            countryCode,
            userType: 'Provider',
            active: true,
            activation_paid: false,
            service_tier_max: 0,
            walletAmount: '0',
            verified_subcategory_ids: [],
            signupSource: 'admin',
            admin_note: adminNote,
        });

        if (!inserted.data) {
            await admin.auth.admin.deleteUser(userId);
            return NextResponse.json(
                { error: inserted.error || 'Failed to create provider profile' },
                { status: 500 }
            );
        }

        const smsMessage = `ሰላም ${firstName}! የ Zemen Service አገልግሎት ሰጪ አካውንትዎ ተከፍቷል። በስልክ ቁጥርዎ እና በዚህ ጊዜያዊ የይለፍ ቃል ይግቡ፡ ${password}`;
        const bearer = await bearerFromAdminRequest(request);
        const smsResult = await sendSmsUpstream(recipient, smsMessage, bearer);

        await logAdminActivity({
            request,
            action: 'create',
            resource_type: 'provider',
            resource_id: String(inserted.data.id),
            summary: `Created provider ${firstName} ${lastName} (${email}) from admin`,
            metadata: {
                signup_source: 'admin',
                create_auth: true,
                sms_sent: smsResult.ok,
                sms_error: smsResult.ok ? null : smsResult.error,
            },
        });

        return NextResponse.json({
            data: inserted.data,
            temporaryPassword: password,
            create_auth: true,
            sms: smsResult.ok
                ? { sent: true, recipient }
                : { sent: false, error: smsResult.error, recipient },
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
