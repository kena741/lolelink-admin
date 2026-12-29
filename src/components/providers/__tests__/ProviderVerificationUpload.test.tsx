import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    dispatch: vi.fn(),
    actions: [] as { kind?: string; id?: string; rejectionReason?: string }[],
}));

vi.mock('@/store/hooks', () => ({
    useAppDispatch: () => mocks.dispatch,
    useAppSelector: (selector: (state: unknown) => unknown) =>
        selector({
            document: { documents: [], loading: false },
            verifyDocuments: {
                documents: [
                    {
                        id: 'doc-1',
                        providerId: 'provider-1',
                        providerName: 'Aster Bekele',
                        documentName: 'National ID (Fayda) - Front',
                        documentImage: 'https://example.com/id.jpg',
                        isVerify: null,
                        createdAt: '2026-12-24T12:47:00Z',
                    },
                ],
            },
        }),
}));

vi.mock('@/hooks/use-admin-permissions', () => ({
    useAdminPermissions: () => ({
        canWriteProviders: true,
        canVerifyProviders: true,
    }),
}));

vi.mock('@/features/verifyDocuments/verifyDocumentsSlice', async (importOriginal) => {
    const actual =
        await importOriginal<typeof import('@/features/verifyDocuments/verifyDocumentsSlice')>();
    return {
        ...actual,
        verifyDocument: (id: string) => ({ kind: 'verify', id }),
        rejectDocument: (arg: { id: string; rejectionReason: string }) => ({
            kind: 'reject',
            ...arg,
        }),
        approveAllDocuments: (providerId: string) => ({ kind: 'approveAll', providerId }),
    };
});

import { ProviderVerificationUpload } from '../ProviderVerificationUpload';

describe('ProviderVerificationUpload', () => {
    beforeEach(() => {
        mocks.actions = [];
        mocks.dispatch.mockReset();
        mocks.dispatch.mockImplementation((action: { kind?: string }) => {
            mocks.actions.push(action);
            if (action?.kind === 'verify' || action?.kind === 'reject') {
                return {
                    unwrap: () => Promise.resolve({ id: 'doc-1', providerId: 'provider-1' }),
                };
            }
            return Promise.resolve([]);
        });
    });

    it('approves a pending verification document', async () => {
        render(<ProviderVerificationUpload providerId="provider-1" />);

        fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));

        await waitFor(() =>
            expect(mocks.actions).toContainEqual(
                expect.objectContaining({ kind: 'verify', id: 'doc-1' })
            )
        );
    });

    it('requires a reason before rejecting and sends it to the provider', async () => {
        render(<ProviderVerificationUpload providerId="provider-1" />);

        fireEvent.click(screen.getByRole('button', { name: /^Reject$/ }));
        fireEvent.click(screen.getByRole('button', { name: /Confirm reject/i }));
        expect(screen.getByText('Enter a rejection reason.')).not.toBeNull();

        fireEvent.change(screen.getByPlaceholderText(/Explain why/i), {
            target: { value: 'Photo is blurry, upload a clearer copy.' },
        });
        fireEvent.click(screen.getByRole('button', { name: /Confirm reject/i }));

        await waitFor(() =>
            expect(mocks.actions).toContainEqual(
                expect.objectContaining({
                    kind: 'reject',
                    id: 'doc-1',
                    rejectionReason: 'Photo is blurry, upload a clearer copy.',
                })
            )
        );
    });
});
