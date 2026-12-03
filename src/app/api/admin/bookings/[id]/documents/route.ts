import { NextResponse } from 'next/server';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { requireAdminPermission } from '@/lib/admin-auth';
import {
    BOOKING_DOC_TYPES,
    isBookingDocType,
    type BookingDocType,
} from '@/lib/booking-document-types';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';

export const runtime = 'nodejs';

interface UpsertBody {
    docType?: string;
    storageUrl?: string;
    fileName?: string | null;
}

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'bookings:read');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const bookingId = id.trim();
    if (!bookingId) {
        return NextResponse.json({ error: 'Booking id is required' }, { status: 400 });
    }

    try {
        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        const { data, error } = await supabaseAdmin
            .from('booking_document')
            .select('id, booking_id, doc_type, storage_url, file_name, created_at, uploaded_by')
            .eq('booking_id', bookingId)
            .order('created_at', { ascending: true });

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        const present = (data ?? []).map((row) => String(row.doc_type));
        return NextResponse.json({
            data: (data ?? []).map((row) => ({
                id: row.id,
                type: row.doc_type,
                url: row.storage_url,
                fileName: row.file_name,
                uploadedAt: row.created_at,
                uploadedBy: row.uploaded_by,
            })),
            required: BOOKING_DOC_TYPES,
            missing: BOOKING_DOC_TYPES.filter((type) => !present.includes(type)),
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to list booking documents';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'bookings:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const bookingId = id.trim();
    if (!bookingId) {
        return NextResponse.json({ error: 'Booking id is required' }, { status: 400 });
    }

    try {
        const body = (await request.json()) as UpsertBody;
        const docType = (body.docType ?? '').trim();
        const storageUrl = (body.storageUrl ?? '').trim();
        const fileName =
            typeof body.fileName === 'string' ? body.fileName.trim() || null : null;

        if (!isBookingDocType(docType)) {
            return NextResponse.json(
                { error: `docType must be one of: ${BOOKING_DOC_TYPES.join(', ')}` },
                { status: 400 }
            );
        }
        if (!storageUrl) {
            return NextResponse.json({ error: 'storageUrl is required' }, { status: 400 });
        }

        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        const { data: booking, error: bookingError } = await supabaseAdmin
            .from('booked_service')
            .select('id')
            .eq('id', bookingId)
            .maybeSingle();
        if (bookingError) {
            return NextResponse.json({ error: bookingError.message }, { status: 500 });
        }
        if (!booking) {
            return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
        }

        const typed = docType as BookingDocType;
        const { data: existing } = await supabaseAdmin
            .from('booking_document')
            .select('id')
            .eq('booking_id', bookingId)
            .eq('doc_type', typed)
            .maybeSingle();

        const payload = {
            booking_id: bookingId,
            doc_type: typed,
            storage_url: storageUrl,
            file_name: fileName,
            uploaded_by: auth.context.adminId,
            created_at: new Date().toISOString(),
        };

        const result = existing?.id
            ? await supabaseAdmin
                  .from('booking_document')
                  .update(payload)
                  .eq('id', existing.id)
                  .select('id, booking_id, doc_type, storage_url, file_name, created_at')
                  .single()
            : await supabaseAdmin
                  .from('booking_document')
                  .insert(payload)
                  .select('id, booking_id, doc_type, storage_url, file_name, created_at')
                  .single();

        if (result.error) {
            return NextResponse.json({ error: result.error.message }, { status: 500 });
        }

        await logAdminActivity({
            request,
            action: 'booking.document.upsert',
            resource_type: 'booking_document',
            resource_id: String(result.data.id),
            summary: `Upserted ${typed} document for booking ${bookingId}`,
            metadata: { bookingId, docType: typed },
        });

        return NextResponse.json({
            data: {
                id: result.data.id,
                type: result.data.doc_type,
                url: result.data.storage_url,
                fileName: result.data.file_name,
                uploadedAt: result.data.created_at,
            },
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to save booking document';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'bookings:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const bookingId = id.trim();
    const url = new URL(request.url);
    const docId = (url.searchParams.get('docId') ?? '').trim();
    const docType = (url.searchParams.get('docType') ?? '').trim();

    if (!bookingId) {
        return NextResponse.json({ error: 'Booking id is required' }, { status: 400 });
    }
    if (!docId && !docType) {
        return NextResponse.json({ error: 'docId or docType is required' }, { status: 400 });
    }

    try {
        const supabaseAdmin = getSupabaseAdminFromRequest(request);
        let query = supabaseAdmin.from('booking_document').delete().eq('booking_id', bookingId);
        if (docId) query = query.eq('id', docId);
        else query = query.eq('doc_type', docType);

        const { error } = await query;
        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        await logAdminActivity({
            request,
            action: 'booking.document.delete',
            resource_type: 'booking_document',
            resource_id: docId || `${bookingId}:${docType}`,
            summary: `Deleted booking document for ${bookingId}`,
            metadata: { bookingId, docId, docType },
        });

        return NextResponse.json({ ok: true });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to delete booking document';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
