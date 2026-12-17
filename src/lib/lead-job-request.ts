import { adminFetch } from '@/lib/admin-api';
import { splitFullName, type ParsedCustomerLead } from '@/lib/customer-lead-paste';
import { normalizeLocalEthiopianPhone } from '@/lib/customer-phone-login';

export interface LeadFormValues {
    fullName: string;
    phone: string;
    signupSource: string;
    address: string;
    adminNote: string;
}

export interface JobRequestFormValues {
    customerId: string;
    categoryId: string;
    subCategoryId: string;
    title: string;
    description: string;
    price: string;
    openForBidding: boolean;
}

export interface BulkLeadCreatedRow {
    id?: unknown;
    [key: string]: unknown;
}

export interface BulkLeadFailure {
    index: number;
    phone?: string;
    error: string;
}

export interface BulkLeadCreatePayload {
    created: BulkLeadCreatedRow[];
    failed: BulkLeadFailure[];
    error?: string;
    ok?: boolean;
}

/** Reuses the same parsing/field mapping as the bulk lead paste workflow. */
export function buildLeadFromForm(values: LeadFormValues): ParsedCustomerLead {
    const { first_name, last_name } = splitFullName(values.fullName);
    return {
        first_name,
        last_name,
        phone: values.phone.trim(),
        signup_source: values.signupSource.trim() || null,
        address: values.address.trim() || null,
        admin_note: values.adminNote.trim() || null,
    };
}

export function validateLeadForm(values: LeadFormValues): string | null {
    if (!values.fullName.trim()) return 'Full name is required';
    const phone = values.phone.trim();
    if (!phone) return 'Phone is required';
    if (!normalizeLocalEthiopianPhone(phone)) return 'Enter a valid Ethiopian phone number';
    return null;
}

export function validateJobRequestDetails(
    values: Pick<JobRequestFormValues, 'subCategoryId' | 'title'>
): string | null {
    if (!values.subCategoryId.trim()) return 'Subcategory is required';
    if (!values.title.trim()) return 'Title is required';
    return null;
}

export function validateJobRequestForm(values: JobRequestFormValues): string | null {
    if (!values.customerId.trim()) return 'Customer is required';
    return validateJobRequestDetails(values);
}

export function buildCreateJobRequestBody(values: JobRequestFormValues): Record<string, unknown> {
    return {
        customerId: values.customerId.trim(),
        categoryId: values.categoryId.trim() || undefined,
        subCategoryId: values.subCategoryId.trim(),
        title: values.title.trim(),
        description: values.description.trim(),
        price: values.price.trim(),
        openForBidding: values.openForBidding === true,
    };
}

export async function postBulkLeads(
    leads: ParsedCustomerLead[]
): Promise<BulkLeadCreatePayload> {
    const response = await adminFetch('/api/admin/customers/bulk-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            leads: leads.map((lead) => ({
                firstName: lead.first_name,
                lastName: lead.last_name,
                phone: lead.phone,
                signupSource: lead.signup_source,
                address: lead.address,
                adminNote: lead.admin_note,
            })),
        }),
    });
    const payload = (await response.json().catch(() => null)) as
        | (Partial<BulkLeadCreatePayload> & { error?: string })
        | null;
    if (!response.ok) {
        throw new Error(payload?.error || 'Failed to create leads');
    }
    return {
        created: Array.isArray(payload?.created) ? payload.created : [],
        failed: Array.isArray(payload?.failed) ? payload.failed : [],
        error: payload?.error,
        ok: payload?.ok,
    };
}

export async function createCustomerLeadFromForm(
    values: LeadFormValues
): Promise<{ id: string; lead: ParsedCustomerLead }> {
    const lead = buildLeadFromForm(values);
    const payload = await postBulkLeads([lead]);
    const created = payload.created[0] as BulkLeadCreatedRow | undefined;
    const id = typeof created?.id === 'string' ? created.id.trim() : '';
    if (!id) {
        throw new Error(payload.failed[0]?.error || 'Failed to create lead');
    }
    return { id, lead };
}

export async function createJobRequestFromForm(
    values: JobRequestFormValues
): Promise<{ id: string; body: Record<string, unknown> }> {
    const body = buildCreateJobRequestBody(values);
    const response = await adminFetch('/api/job-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as
        | { data?: { id?: string }; error?: string }
        | null;
    if (!response.ok) {
        throw new Error(payload?.error || 'Failed to create job request');
    }
    const id = typeof payload?.data?.id === 'string' ? payload.data.id.trim() : '';
    if (!id) throw new Error('Job request created without id');
    return { id, body };
}
