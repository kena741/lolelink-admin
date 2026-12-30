import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin-auth';
import { logAdminActivity } from '@/lib/admin-activity-log';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import {
    clampColumnWidthPx,
    normalizeColumnType,
    parseDropdownOptionsInput,
    pruneDropdownOptionValues,
    stripColumnKeyFromValues,
    validateDropdownOptions,
    type MarketingTrackerColumn,
    type MarketingTrackerRow,
} from '@/lib/marketing-tracker';

export const runtime = 'nodejs';

interface PatchColumnBody {
    label?: string;
    column_type?: string;
    columnType?: string;
    width_px?: number | null;
    widthPx?: number | null;
    options?: string[] | string;
}

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'catalog:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const body = (await request.json()) as PatchColumnBody;
    const updatePayload: {
        label?: string;
        column_type?: MarketingTrackerColumn['column_type'];
        width_px?: number | null;
        options?: string[];
    } = {};
    const rawWidth = body.width_px !== undefined ? body.width_px : body.widthPx;

    if (typeof body.label === 'string') {
        const label = body.label.trim();
        if (!label) {
            return NextResponse.json({ error: 'label cannot be empty' }, { status: 400 });
        }
        updatePayload.label = label;
    }

    const rawType = body.column_type ?? body.columnType;
    if (typeof rawType === 'string') {
        const columnType = normalizeColumnType(rawType.trim());
        if (!columnType) {
            return NextResponse.json(
                { error: 'column_type must be text, boolean, or date' },
                { status: 400 }
            );
        }
        updatePayload.column_type = columnType;
    }

    if (rawWidth === null) {
        updatePayload.width_px = null;
    } else if (typeof rawWidth === 'number' && Number.isFinite(rawWidth)) {
        updatePayload.width_px = clampColumnWidthPx(rawWidth);
    }

    const optionsProvided = body.options !== undefined;
    const rawOptions = Array.isArray(body.options)
        ? body.options.filter((option): option is string => typeof option === 'string').join('\n')
        : typeof body.options === 'string'
          ? body.options
          : '';
    const providedOptions = optionsProvided ? parseDropdownOptionsInput(rawOptions) : undefined;

    if (Object.keys(updatePayload).length === 0 && !optionsProvided) {
        return NextResponse.json(
            { error: 'label, column_type, width_px or options is required' },
            { status: 400 }
        );
    }

    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    const { data: existingRow, error: existingError } = await supabaseAdmin
        .from('marketing_tracker_column')
        .select('*')
        .eq('id', id)
        .maybeSingle();

    if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 });
    if (!existingRow) return NextResponse.json({ error: 'Column not found' }, { status: 404 });

    const existing = existingRow as MarketingTrackerColumn;
    const existingType = normalizeColumnType(existing.column_type ?? 'text') ?? 'text';
    const finalType = updatePayload.column_type ?? existingType;
    const existingOptions = Array.isArray(existing.options) ? existing.options : [];
    const finalOptions =
        finalType === 'dropdown'
            ? (providedOptions ?? (existingType === 'dropdown' ? existingOptions : []))
            : [];

    if (finalType === 'dropdown') {
        const optionsError = validateDropdownOptions(finalOptions);
        if (optionsError) {
            return NextResponse.json({ error: optionsError }, { status: 400 });
        }
    }

    if (finalType === 'dropdown') {
        updatePayload.options = finalOptions;
    } else if (optionsProvided || existingOptions.length > 0) {
        updatePayload.options = [];
    }

    const { data: updated, error } = await supabaseAdmin
        .from('marketing_tracker_column')
        .update(updatePayload)
        .eq('id', id)
        .select('*')
        .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!updated) return NextResponse.json({ error: 'Column not found' }, { status: 404 });

    const typeChanged = Boolean(
        updatePayload.column_type && updatePayload.column_type !== existingType
    );
    const optionsChanged =
        finalType === 'dropdown' &&
        (finalOptions.length !== existingOptions.length ||
            finalOptions.some((option, index) => option !== existingOptions[index]));

    if (typeChanged || optionsChanged) {
        const { data: rows, error: rowsError } = await supabaseAdmin
            .from('marketing_tracker_row')
            .select('id, values')
            .eq('sheet_id', existing.sheet_id);

        if (rowsError) return NextResponse.json({ error: rowsError.message }, { status: 500 });

        for (const row of (rows ?? []) as MarketingTrackerRow[]) {
            const values = row.values ?? {};
            if (!(existing.key in values)) continue;
            const nextValues = typeChanged
                ? stripColumnKeyFromValues(values, existing.key)
                : pruneDropdownOptionValues(values, existing.key, finalOptions);
            if (nextValues === values) continue;
            const { error: updateError } = await supabaseAdmin
                .from('marketing_tracker_row')
                .update({
                    values: nextValues,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', row.id);
            if (updateError) {
                return NextResponse.json({ error: updateError.message }, { status: 500 });
            }
        }
    }

    await logAdminActivity({
        request,
        action: 'update',
        resource_type: 'marketing_tracker_column',
        resource_id: id,
        summary: `Updated marketing tracker column "${updated.label}"`,
        metadata: updatePayload,
    });

    return NextResponse.json({ column: updated as MarketingTrackerColumn });
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminPermission(request, 'catalog:write');
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    const { data: column, error: columnError } = await supabaseAdmin
        .from('marketing_tracker_column')
        .select('*')
        .eq('id', id)
        .maybeSingle();

    if (columnError) return NextResponse.json({ error: columnError.message }, { status: 500 });
    if (!column) return NextResponse.json({ error: 'Column not found' }, { status: 404 });

    const columnRow = column as MarketingTrackerColumn;
    const { data: rows, error: rowsError } = await supabaseAdmin
        .from('marketing_tracker_row')
        .select('id, values')
        .eq('sheet_id', columnRow.sheet_id);

    if (rowsError) return NextResponse.json({ error: rowsError.message }, { status: 500 });

    for (const row of (rows ?? []) as MarketingTrackerRow[]) {
        const values = row.values ?? {};
        if (!(columnRow.key in values)) continue;
        const nextValues = stripColumnKeyFromValues(values, columnRow.key);
        const { error: updateError } = await supabaseAdmin
            .from('marketing_tracker_row')
            .update({ values: nextValues, updated_at: new Date().toISOString() })
            .eq('id', row.id);
        if (updateError) {
            return NextResponse.json({ error: updateError.message }, { status: 500 });
        }
    }

    const { error: deleteError } = await supabaseAdmin
        .from('marketing_tracker_column')
        .delete()
        .eq('id', id);

    if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 });

    await logAdminActivity({
        request,
        action: 'delete',
        resource_type: 'marketing_tracker_column',
        resource_id: id,
        summary: `Deleted marketing tracker column "${columnRow.label}"`,
        metadata: { key: columnRow.key },
    });

    return NextResponse.json({ ok: true });
}
