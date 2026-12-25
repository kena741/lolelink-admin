import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/admin-api', () => ({
    adminFetch: adminFetchMock,
}));

import {
    buildCreateJobRequestBody,
    buildLeadFromForm,
    createCustomerLeadFromForm,
    createJobRequestFromForm,
    postBulkLeads,
    validateJobRequestDetails,
    validateJobRequestForm,
    validateLeadForm,
} from '../lead-job-request';

function jsonResponse(body: unknown, ok = true): Response {
    return { ok, json: async () => body } as Response;
}

describe('lead-job-request helpers', () => {
    beforeEach(() => {
        adminFetchMock.mockReset();
    });

    it('validates and maps lead form values using the bulk lead shape', () => {
        expect(validateLeadForm({ fullName: '', phone: '', signupSource: '', address: '', adminNote: '' }))
            .toBe('Full name is required');
        expect(
            validateLeadForm({ fullName: 'Nebiyat Kassa', phone: '123', signupSource: '', address: '', adminNote: '' })
        ).toBe('Enter a valid Ethiopian phone number');
        expect(
            validateLeadForm({
                fullName: 'Nebiyat Kassa',
                phone: '0911234567',
                signupSource: ' Shortcode ',
                address: ' Bole ',
                adminNote: ' Needs plumber ',
            })
        ).toBeNull();

        expect(
            buildLeadFromForm({
                fullName: 'Nebiyat Kassa',
                phone: ' 0911234567 ',
                signupSource: ' Shortcode ',
                address: ' Bole ',
                adminNote: ' Needs plumber ',
            })
        ).toEqual({
            first_name: 'Nebiyat',
            last_name: 'Kassa',
            phone: '0911234567',
            signup_source: 'Shortcode',
            address: 'Bole',
            admin_note: 'Needs plumber',
        });
    });

    it('validates job request details and builds the create payload', () => {
        expect(validateJobRequestDetails({ subCategoryId: '', title: 'Fix sink' })).toBe(
            'Subcategory is required'
        );
        expect(validateJobRequestDetails({ subCategoryId: 'sub-1', title: ' ' })).toBe(
            'Title is required'
        );
        expect(validateJobRequestForm({
            customerId: '',
            categoryId: 'cat-1',
            subCategoryId: 'sub-1',
            title: 'Fix sink',
            description: '',
            price: '',
            openForBidding: true,
        })).toBe('Customer is required');

        expect(
            buildCreateJobRequestBody({
                customerId: ' lead-1 ',
                categoryId: ' cat-1 ',
                subCategoryId: ' sub-1 ',
                title: ' Fix sink ',
                description: ' Leaking ',
                price: ' 500 ',
                openForBidding: true,
            })
        ).toEqual({
            customerId: 'lead-1',
            categoryId: 'cat-1',
            subCategoryId: 'sub-1',
            title: 'Fix sink',
            description: 'Leaking',
            price: '500',
            openForBidding: true,
        });
    });

    it('posts bulk leads and returns created/failed details', async () => {
        adminFetchMock.mockResolvedValueOnce(
            jsonResponse({ created: [{ id: 'lead-1' }], failed: [], ok: true })
        );
        const leads = [
            {
                first_name: 'Nebiyat',
                last_name: 'Kassa',
                phone: '0911234567',
                signup_source: null,
                address: null,
                admin_note: null,
            },
        ];
        const result = await postBulkLeads(leads);

        expect(adminFetchMock).toHaveBeenCalledWith('/api/admin/customers/bulk-leads', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                leads: [
                    {
                        firstName: 'Nebiyat',
                        lastName: 'Kassa',
                        phone: '0911234567',
                        signupSource: null,
                        address: null,
                        adminNote: null,
                    },
                ],
            }),
        });
        expect(result.created).toHaveLength(1);
        expect(result.failed).toHaveLength(0);
    });

    it('creates a lead and extracts its id, or throws the backend failure', async () => {
        adminFetchMock.mockResolvedValueOnce(
            jsonResponse({ created: [{ id: ' lead-1 ' }], failed: [], ok: true })
        );
        const created = await createCustomerLeadFromForm({
            fullName: 'Nebiyat Kassa',
            phone: '0911234567',
            signupSource: '',
            address: '',
            adminNote: '',
        });
        expect(created.id).toBe('lead-1');

        adminFetchMock.mockResolvedValueOnce(
            jsonResponse({ created: [], failed: [{ index: 0, error: 'Phone already exists' }] })
        );
        await expect(
            createCustomerLeadFromForm({
                fullName: 'Nebiyat Kassa',
                phone: '0911234567',
                signupSource: '',
                address: '',
                adminNote: '',
            })
        ).rejects.toThrow('Phone already exists');
    });

    it('creates a job request for the supplied lead id and requires a returned id', async () => {
        adminFetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, data: { id: ' jr-1 ' } }, true));
        const created = await createJobRequestFromForm({
            customerId: 'lead-1',
            categoryId: 'cat-1',
            subCategoryId: 'sub-1',
            title: 'Fix sink',
            description: '',
            price: '',
            openForBidding: false,
        });
        expect(created.id).toBe('jr-1');
        expect(adminFetchMock).toHaveBeenCalledWith('/api/job-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                customerId: 'lead-1',
                categoryId: 'cat-1',
                subCategoryId: 'sub-1',
                title: 'Fix sink',
                description: '',
                price: '',
                openForBidding: false,
            }),
        });

        adminFetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, data: {} }));
        await expect(
            createJobRequestFromForm({
                customerId: 'lead-1',
                categoryId: 'cat-1',
                subCategoryId: 'sub-1',
                title: 'Fix sink',
                description: '',
                price: '',
                openForBidding: true,
            })
        ).rejects.toThrow('Job request created without id');
    });
});
