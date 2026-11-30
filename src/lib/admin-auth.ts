import type { SupabaseClient } from '@supabase/supabase-js';
import {
    DEFAULT_ADMIN_ROLES,
    applyRolePermissionPolicy,
    hasPermission,
    normalizePermissions,
} from '@/lib/admin-permissions';
import { GCP_API_NOT_READY, IS_GCP_BRANCH } from '@/lib/gcp-branch';
import { getSupabaseAdminFromRequest } from '@/lib/supabaseAdmin';
import { createSupabaseServerClientFromRequest } from '@/lib/supabase-server';

interface AdminRow {
    id: string;
    role: string;
    is_active: boolean;
}

export interface AdminAuthContext {
    adminId: string;
    role: string;
    permissions: string[];
}

export type AdminAuthResult =
    | { ok: true; context: AdminAuthContext }
    | { ok: false; status: number; error: string };

async function resolveRolePermissions(
    supabaseAdmin: SupabaseClient,
    roleSlug: string
): Promise<string[]> {
    const { data: roleRow } = await supabaseAdmin
        .from('admin_role')
        .select('permissions')
        .eq('slug', roleSlug)
        .maybeSingle();

    const fromDb = normalizePermissions(
        (roleRow as { permissions?: unknown } | null)?.permissions
    );
    if (fromDb.length > 0) {
        return applyRolePermissionPolicy(roleSlug, fromDb);
    }

    const defaultRole = DEFAULT_ADMIN_ROLES.find((role) => role.slug === roleSlug);
    return applyRolePermissionPolicy(
        roleSlug,
        defaultRole ? [...defaultRole.permissions] : []
    );
}

async function resolveAdminAuthContext(request: Request): Promise<AdminAuthResult> {
    const supabase = await createSupabaseServerClientFromRequest(request);
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError || !userData.user) {
        return { ok: false, status: 401, error: 'Unauthorized' };
    }

    const supabaseAdmin = getSupabaseAdminFromRequest(request);
    const { data: adminRow, error: adminError } = await supabaseAdmin
        .from('admin')
        .select('id, role, is_active')
        .eq('user_id', userData.user.id)
        .maybeSingle();

    if (adminError) {
        return { ok: false, status: 500, error: adminError.message };
    }

    const admin = adminRow as AdminRow | null;
    if (!admin || !admin.is_active) {
        return { ok: false, status: 403, error: 'Admin access required' };
    }

    const permissions = await resolveRolePermissions(supabaseAdmin, admin.role);

    return {
        ok: true,
        context: {
            adminId: admin.id,
            role: admin.role,
            permissions,
        },
    };
}

export async function requireAdminSession(request: Request): Promise<AdminAuthResult> {
    // ponytail: GCP branch — Next BFF/Supabase routes are off; clients must use /api/v1
    if (IS_GCP_BRANCH) {
        return { ok: false, status: 501, error: GCP_API_NOT_READY };
    }
    return resolveAdminAuthContext(request);
}

export async function requireAdminPermission(
    request: Request,
    permission: string
): Promise<AdminAuthResult> {
    const auth = await requireAdminSession(request);
    if (!auth.ok) return auth;

    if (!hasPermission(auth.context.permissions, permission)) {
        return { ok: false, status: 403, error: 'Insufficient permissions' };
    }

    return auth;
}
