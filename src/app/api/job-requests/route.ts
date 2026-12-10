import { NextResponse } from 'next/server';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { buildChangeMetadata, buildUpdateSummary } from '@/lib/activity-log-changes';
import { requireAdminPermission } from '@/lib/admin-auth';

export const runtime = 'nodejs';

interface CustomerLookupRow {
    id: string;
    user_id?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    phoneNumber?: string | null;
}

function readJobRequestCustomerRef(row: Record<string, unknown>): string | null {
    const candidates = [row.customerId, row.customer_id, row.userId, row.user_id];
    for (const value of candidates) {
        if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    }
    return null;
}

function buildCustomerLookup(rows: CustomerLookupRow[]): Map<string, CustomerLookupRow> {
    const map = new Map<string, CustomerLookupRow>();
    for (const customer of rows) {
        map.set(customer.id, customer);
    }
    return map;
}

function customerDisplayName(customer: CustomerLookupRow | undefined): string {
    if (!customer) return '';
    const record = customer as unknown as Record<string, unknown>;
    const first =
        (typeof customer.first_name === 'string' ? customer.first_name : null)
        ?? (typeof record.firstName === 'string' ? record.firstName : null);
    const last =
        (typeof customer.last_name === 'string' ? customer.last_name : null)
        ?? (typeof record.lastName === 'string' ? record.lastName : null);
    return [first, last].filter((part): part is string => Boolean(part && part.trim())).join(' ').trim();
}

function customerDisplayPhone(customer: CustomerLookupRow | undefined): string {
    if (!customer) return '';
    const record = customer as unknown as Record<string, unknown>;
    const candidates = [
        customer.phoneNumber,
        customer.phone,
        record.phoneNumber,
        record.phone,
        record.mobileNumber,
        record.mobile_number,
    ];
    for (const value of candidates) {
        if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    }
    return '';
}

export async function GET(request: Request) {
    const auth = await requireAdminPermission(request, 'customers:read');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    try {
        const { data, error } = await supabaseAdmin
            .from('job_request')
            .select('*')
            .order('createdAt', { ascending: false });

        if (error)
            return NextResponse.json({ error: error.message || 'Failed to fetch job requests' }, { status: 500 });

        const rows = (data ?? []) as Record<string, unknown>[];
        const customerRefs = [
            ...new Set(rows.map(readJobRequestCustomerRef).filter((id): id is string => id !== null)),
        ];

        let customerLookup = new Map<string, CustomerLookupRow>();
        if (customerRefs.length > 0) {
            const { data: byId, error: errById } = await supabaseAdmin
                .from('customer')
                .select('*')
                .in('id', customerRefs);
            if (errById)
                return NextResponse.json({ error: errById.message || 'Failed to fetch customers' }, { status: 500 });
            customerLookup = buildCustomerLookup((byId ?? []) as CustomerLookupRow[]);

            const unresolved = customerRefs.filter((ref) => !customerLookup.has(ref));
            if (unresolved.length > 0) {
                const { data: byUserId, error: errByUserId } = await supabaseAdmin
                    .from('customer')
                    .select('*')
                    .in('user_id', unresolved);
                if (errByUserId)
                    return NextResponse.json({ error: errByUserId.message || 'Failed to fetch customers' }, { status: 500 });
                const extra = buildCustomerLookup((byUserId ?? []) as CustomerLookupRow[]);
                for (const [key, value] of extra) {
                    if (!customerLookup.has(key)) customerLookup.set(key, value);
                }
                for (const row of (byUserId ?? []) as CustomerLookupRow[]) {
                    const userId = (row as { user_id?: string | null }).user_id;
                    if (typeof userId === 'string' && userId.trim()) {
                        customerLookup.set(userId.trim(), row);
                    }
                }
            }
        }

        const enriched = rows.map((row) => {
            const ref = readJobRequestCustomerRef(row);
            const customer = ref ? customerLookup.get(ref) : undefined;
            const displayName = customerDisplayName(customer);
            const displayPhone = customerDisplayPhone(customer);
            return {
                ...row,
                customerDisplayName: displayName || null,
                customerDisplayPhone: displayPhone || null,
            };
        });

        return NextResponse.json({ data: enriched });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

interface CreateJobRequestBody {
    customerId?: string;
    title?: string;
    description?: string;
    price?: string;
    /** Looking picks a catalog label, not a booked service. */
    subCategoryId?: string;
    categoryId?: string;
    /** When true, status=accepted so providers can bid (Looking). */
    openForBidding?: boolean;
    needs_discussion?: boolean;
    is_paid?: boolean;
}

interface UpdateJobRequestBody {
    id?: string;
    action?: 'accept' | 'reject' | 'pending';
    title?: string;
    description?: string;
    price?: string;
    needs_discussion?: boolean;
}

interface DeleteJobRequestBody {
    id?: string;
    ids?: string[];
    customerId?: string;
}

export async function POST(request: Request) {
    const auth = await requireAdminPermission(request, 'customers:write');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    try {
        const body = (await request.json()) as CreateJobRequestBody;
        const customerId = (body.customerId || '').trim();
        const title = (body.title || '').trim();
        const description = (body.description || '').trim();
        const price = (body.price || '').trim();
        const subCategoryId = (body.subCategoryId || '').trim();
        const categoryIdBody = (body.categoryId || '').trim();
        if (!customerId) return NextResponse.json({ error: 'customerId is required' }, { status: 400 });
        if (!title) return NextResponse.json({ error: 'title is required' }, { status: 400 });
        if (!subCategoryId) return NextResponse.json({ error: 'subCategoryId is required' }, { status: 400 });

        const { data: customer, error: customerError } = await supabaseAdmin
            .from('customer')
            .select('id')
            .eq('id', customerId)
            .maybeSingle();
        if (customerError)
            return NextResponse.json({ error: customerError.message || 'Failed to fetch customer' }, { status: 500 });
        if (!customer) return NextResponse.json({ error: 'Customer not found' }, { status: 404 });

        const { data: subCategory, error: subCategoryError } = await supabaseAdmin
            .from('sub_category')
            .select('id, subCategoryName, categoryId')
            .eq('id', subCategoryId)
            .maybeSingle();
        if (subCategoryError)
            return NextResponse.json(
                { error: subCategoryError.message || 'Failed to fetch subcategory' },
                { status: 500 }
            );
        if (!subCategory) return NextResponse.json({ error: 'Subcategory not found' }, { status: 404 });

        const subRow = subCategory as {
            id: string;
            subCategoryName?: string | null;
            categoryId?: string | null;
        };
        const categoryId = categoryIdBody || (subRow.categoryId ?? '').trim() || null;
        if (categoryIdBody && subRow.categoryId && categoryIdBody !== subRow.categoryId) {
            return NextResponse.json(
                { error: 'subCategoryId does not belong to categoryId' },
                { status: 400 }
            );
        }

        const label = (subRow.subCategoryName || '').trim() || 'Untitled';
        const openForBidding = body.openForBidding === true;
        const id = crypto.randomUUID();
        const row: Record<string, unknown> = {
            id,
            customerId,
            title,
            description,
            price,
            // Looking is not a booking — no marketplace service yet.
            serviceId: null,
            providerId: null,
            handymanId: null,
            bidPrice: null,
            bidList: [],
            serviceModelList: [
                {
                    // ponytail: reuse serviceName slot so Looking cards show the subcategory label
                    id: subRow.id,
                    serviceName: label,
                    price: price || '',
                    description: description || '',
                    categoryId,
                    subCategoryId: subRow.id,
                    subCategoryName: label,
                },
            ],
            // is_paid = customer paid the mobile "post job request" fee — not booking payment.
            // Admin-created rows start unpaid unless explicitly marked.
            is_paid: body.is_paid === true,
            accepted: false,
            status: openForBidding ? 'accepted' : 'pending',
            needs_discussion: body.needs_discussion === true,
            createdAt: new Date().toISOString(),
        };

        const { data: created, error } = await supabaseAdmin
            .from('job_request')
            .insert(row)
            .select('*')
            .single();
        if (error)
            return NextResponse.json({ error: error.message || 'Failed to create job request' }, { status: 500 });

        await logAdminActivity({
            request,
            action: 'create',
            resource_type: 'job_request',
            resource_id: id,
            summary: `Created job request ${id}${openForBidding ? ' (open for bidding)' : ''}`,
            metadata: {
                customer_id: customerId,
                sub_category_id: subRow.id,
                category_id: categoryId,
                title,
                status: row.status,
            },
        });

        return NextResponse.json({ ok: true, data: created }, { status: 201 });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function PATCH(request: Request) {
    const auth = await requireAdminPermission(request, 'customers:write');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    try {
        const body = (await request.json()) as UpdateJobRequestBody;
        const id = (body.id || '').trim();
        if (!id)
            return NextResponse.json({ error: 'id is required' }, { status: 400 });

        const hasAction = Boolean(body.action);
        const hasFields =
            body.title !== undefined ||
            body.description !== undefined ||
            body.price !== undefined ||
            body.needs_discussion !== undefined;
        if (!hasAction && !hasFields)
            return NextResponse.json({ error: 'action or editable fields are required' }, { status: 400 });

        const { data: existing, error: existingError } = await supabaseAdmin
            .from('job_request')
            .select('id, status, accepted, title, description, price, needs_discussion')
            .eq('id', id)
            .maybeSingle();
        if (existingError) {
            const missingDiscussion = existingError.message.includes('needs_discussion');
            if (!missingDiscussion) {
                return NextResponse.json(
                    { error: existingError.message || 'Failed to fetch job request' },
                    { status: 500 }
                );
            }
            // Older DB without column — fetch without it when only non-discussion fields change.
            if (body.needs_discussion !== undefined && !hasAction && body.title === undefined && body.description === undefined && body.price === undefined) {
                return NextResponse.json(
                    { error: 'Needs discussion requires migration 20261210093000_booking_hire_stage.sql' },
                    { status: 503 }
                );
            }
        }
        const existingRow =
            existing ??
            (
                await supabaseAdmin
                    .from('job_request')
                    .select('id, status, accepted, title, description, price')
                    .eq('id', id)
                    .maybeSingle()
            ).data;
        if (!existingRow)
            return NextResponse.json({ error: 'Job request not found' }, { status: 404 });

        const updatePayload: Record<string, unknown> = {};
        // status=accepted = open for provider bidding (mobile). accepted=true = a provider was chosen.
        if (body.action === 'accept') {
            updatePayload.accepted = false;
            updatePayload.status = 'accepted';
        } else if (body.action === 'reject') {
            updatePayload.accepted = false;
            updatePayload.status = 'rejected';
        } else if (body.action === 'pending') {
            updatePayload.accepted = false;
            updatePayload.status = 'pending';
        }
        if (body.title !== undefined) updatePayload.title = body.title.trim();
        if (body.description !== undefined) updatePayload.description = body.description.trim();
        if (body.price !== undefined) updatePayload.price = body.price.trim();
        if (body.needs_discussion !== undefined) {
            updatePayload.needs_discussion = body.needs_discussion === true;
        }

        const { error } = await supabaseAdmin
            .from('job_request')
            .update(updatePayload)
            .eq('id', id);
        if (error)
            return NextResponse.json({ error: error.message || 'Failed to update job request' }, { status: 500 });

        const trackedFields = ['status', 'accepted', 'title', 'description', 'price', 'needs_discussion'];
        const metadata = buildChangeMetadata(
            existingRow as Record<string, unknown>,
            { ...existingRow, ...updatePayload } as Record<string, unknown>,
            trackedFields
        );
        const changes = Array.isArray(metadata.changes) ? metadata.changes : [];
        const logAction =
            body.action === 'accept' ? 'approve' : body.action === 'reject' ? 'reject' : 'update';
        const summaryPrefix =
            body.action === 'accept'
                ? 'Accepted'
                : body.action === 'reject'
                    ? 'Rejected'
                    : body.action === 'pending'
                        ? 'Reset'
                        : 'Updated';
        await logAdminActivity({
            request,
            action: logAction,
            resource_type: 'job_request',
            resource_id: id,
            summary: buildUpdateSummary(`${summaryPrefix} job request ${id}`, changes),
            metadata,
        });
        return NextResponse.json({ ok: true });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    const auth = await requireAdminPermission(request, 'customers:write');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    try {
        const body = (await request.json()) as DeleteJobRequestBody;
        const id = (body.id || '').trim();
        const ids = Array.isArray(body.ids)
            ? [...new Set(body.ids.map((value) => (typeof value === 'string' ? value.trim() : '')).filter(Boolean))]
            : [];
        const customerId = (body.customerId || '').trim();

        if (ids.length > 0 || id) {
            const targetIds = ids.length > 0 ? ids : [id];
            const { data: existing, error: existingError } = await supabaseAdmin
                .from('job_request')
                .select('id, title')
                .in('id', targetIds);
            if (existingError)
                return NextResponse.json({ error: existingError.message || 'Failed to fetch job request' }, { status: 500 });
            const found = (existing ?? []) as Array<{ id: string; title?: string | null }>;
            if (found.length === 0)
                return NextResponse.json({ error: 'Job request not found' }, { status: 404 });

            const foundIds = found.map((row) => row.id);
            const { error } = await supabaseAdmin.from('job_request').delete().in('id', foundIds);
            if (error)
                return NextResponse.json({ error: error.message || 'Failed to delete job request' }, { status: 500 });

            // Clear Looking→booking links so Kanban does not keep a stale job_request_id.
            await supabaseAdmin
                .from('booked_service')
                .update({ job_request_id: null })
                .in('job_request_id', foundIds);

            await logAdminActivity({
                request,
                action: 'delete',
                resource_type: 'job_request',
                resource_id: foundIds.length === 1 ? foundIds[0] : foundIds.join(','),
                summary:
                    foundIds.length === 1
                        ? `Deleted job request ${foundIds[0]}`
                        : `Permanently deleted ${foundIds.length} job requests`,
                metadata: {
                    deleted: foundIds.length,
                    ids: foundIds,
                    titles: found.map((row) => row.title ?? null),
                },
            });
            return NextResponse.json({ ok: true, deleted: foundIds.length });
        }

        if (!customerId)
            return NextResponse.json({ error: 'id, ids, or customerId is required' }, { status: 400 });

        const { data: customer, error: customerError } = await supabaseAdmin
            .from('customer')
            .select('id, user_id')
            .eq('id', customerId)
            .maybeSingle();
        if (customerError)
            return NextResponse.json({ error: customerError.message || 'Failed to fetch customer' }, { status: 500 });
        if (!customer)
            return NextResponse.json({ error: 'Customer not found' }, { status: 404 });

        const refIds = [customerId];
        const authUserId = (customer as { user_id?: string | null }).user_id;
        if (typeof authUserId === 'string' && authUserId.trim()) refIds.push(authUserId.trim());
        const uniqueRefIds = [...new Set(refIds)];

        let deleted = 0;
        for (const refId of uniqueRefIds) {
            const { data: removed, error } = await supabaseAdmin
                .from('job_request')
                .delete()
                .eq('customerId', refId)
                .select('id');
            if (error)
                return NextResponse.json({ error: error.message || 'Failed to delete job requests' }, { status: 500 });
            deleted += (removed ?? []).length;
        }

        await logAdminActivity({
            request,
            action: 'delete',
            resource_type: 'job_request',
            resource_id: customerId,
            summary: `Deleted ${deleted} job request(s) for customer ${customerId}`,
            metadata: { customer_id: customerId, deleted },
        });
        return NextResponse.json({ ok: true, deleted });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unexpected error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
