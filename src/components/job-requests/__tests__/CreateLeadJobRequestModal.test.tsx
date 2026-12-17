import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    dispatch: vi.fn(),
    createLead: vi.fn(),
    createJobRequest: vi.fn(),
}));

vi.mock('@/store/hooks', () => ({
    useAppDispatch: () => mocks.dispatch,
    useAppSelector: (selector: (state: unknown) => unknown) =>
        selector({
            category: {
                categories: [{ id: 'cat-1', categoryName: 'Plumbing', active: true }],
            },
            subcategory: {
                subCategories: [
                    { id: 'sub-1', subCategoryName: 'Leaks', categoryId: 'cat-1' },
                ],
            },
        }),
}));

vi.mock('@/components/SearchSelect', async () => {
    const React = await import('react');
    return {
        SearchSelect: (props: {
            id: string;
            label: string;
            value: string;
            onChange: (value: string) => void;
            options: { value: string; label: string }[];
            placeholder?: string;
            disabled?: boolean;
        }) =>
            React.createElement(
                'div',
                null,
                React.createElement('label', { htmlFor: props.id }, props.label),
                React.createElement(
                    'select',
                    {
                        id: props.id,
                        value: props.value,
                        disabled: props.disabled,
                        onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
                            props.onChange(event.target.value),
                    },
                    React.createElement('option', { value: '' }, props.placeholder ?? ''),
                    ...props.options.map((option) =>
                        React.createElement(
                            'option',
                            { key: option.value, value: option.value },
                            option.label
                        )
                    )
                )
            ),
    };
});

vi.mock('@/lib/lead-job-request', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/lead-job-request')>();
    return {
        ...actual,
        createCustomerLeadFromForm: mocks.createLead,
        createJobRequestFromForm: mocks.createJobRequest,
    };
});

import { CreateLeadJobRequestModal } from '../CreateLeadJobRequestModal';

function fillLeadForm() {
    fireEvent.change(screen.getByLabelText(/Full name/i), {
        target: { value: 'Nebiyat Kassa' },
    });
    fireEvent.change(screen.getByLabelText(/^Phone/i), {
        target: { value: '0911234567' },
    });
}

function fillJobRequestForm() {
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'cat-1' } });
    fireEvent.change(screen.getByLabelText('Subcategory'), { target: { value: 'sub-1' } });
}

describe('CreateLeadJobRequestModal', () => {
    beforeEach(() => {
        mocks.dispatch.mockClear();
        mocks.createLead.mockReset();
        mocks.createJobRequest.mockReset();
    });

    it('creates the lead first and uses its returned id for the job request', async () => {
        const onClose = vi.fn();
        const onLeadCreated = vi.fn();
        const onJobRequestCreated = vi.fn();
        mocks.createLead.mockResolvedValueOnce({
            id: 'lead-1',
            lead: { first_name: 'Nebiyat', last_name: 'Kassa', phone: '0911234567' },
        });
        mocks.createJobRequest.mockResolvedValueOnce({ id: 'jr-1', body: {} });

        render(
            <CreateLeadJobRequestModal
                open
                onClose={onClose}
                onLeadCreated={onLeadCreated}
                onJobRequestCreated={onJobRequestCreated}
            />
        );

        fillLeadForm();
        fillJobRequestForm();
        expect(screen.getByLabelText(/Title/i)).toHaveValue('Leaks');
        fireEvent.change(screen.getByLabelText(/Job description/i), {
            target: { value: 'Kitchen sink leaking' },
        });
        fireEvent.change(screen.getByLabelText(/^Price/i), { target: { value: '1500' } });

        fireEvent.click(screen.getByRole('button', { name: /Create lead \+ job request/i }));

        await waitFor(() => {
            expect(screen.getByText('Lead and job request created')).toBeInTheDocument();
        });

        expect(mocks.createLead).toHaveBeenCalledTimes(1);
        expect(mocks.createLead).toHaveBeenCalledWith(
            expect.objectContaining({
                fullName: 'Nebiyat Kassa',
                phone: '0911234567',
            })
        );
        expect(mocks.createJobRequest).toHaveBeenCalledTimes(1);
        expect(mocks.createJobRequest).toHaveBeenCalledWith(
            expect.objectContaining({
                customerId: 'lead-1',
                categoryId: 'cat-1',
                subCategoryId: 'sub-1',
                title: 'Leaks',
                description: 'Kitchen sink leaking',
                price: '1500',
                openForBidding: true,
            })
        );
        expect(onLeadCreated).toHaveBeenCalledWith({ id: 'lead-1' });
        expect(onJobRequestCreated).toHaveBeenCalledWith({ id: 'jr-1' });
        expect(onClose).not.toHaveBeenCalled();
    });

    it('keeps the created lead and retries only the job request after partial failure', async () => {
        const onLeadCreated = vi.fn();
        const onJobRequestCreated = vi.fn();
        mocks.createLead.mockResolvedValueOnce({
            id: 'lead-1',
            lead: { first_name: 'Nebiyat', last_name: 'Kassa', phone: '0911234567' },
        });
        mocks.createJobRequest
            .mockRejectedValueOnce(new Error('Job service unavailable'))
            .mockResolvedValueOnce({ id: 'jr-2', body: {} });

        render(<CreateLeadJobRequestModal open onClose={vi.fn()} onLeadCreated={onLeadCreated} onJobRequestCreated={onJobRequestCreated} />);

        fillLeadForm();
        fillJobRequestForm();
        fireEvent.click(screen.getByRole('button', { name: /Create lead \+ job request/i }));

        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(
                /Lead created, but the job request failed: Job service unavailable/i
            );
        });
        expect(screen.getByLabelText(/Full name/i)).toBeDisabled();
        expect(mocks.createLead).toHaveBeenCalledTimes(1);
        expect(mocks.createJobRequest).toHaveBeenCalledTimes(1);
        expect(onLeadCreated).toHaveBeenCalledTimes(1);
        expect(onJobRequestCreated).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /Retry job request/i }));
        await waitFor(() => {
            expect(screen.getByText('Lead and job request created')).toBeInTheDocument();
        });

        expect(mocks.createLead).toHaveBeenCalledTimes(1);
        expect(mocks.createJobRequest).toHaveBeenCalledTimes(2);
        expect(mocks.createJobRequest).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({ customerId: 'lead-1', subCategoryId: 'sub-1' })
        );
        expect(onLeadCreated).toHaveBeenCalledTimes(1);
        expect(onJobRequestCreated).toHaveBeenCalledWith({ id: 'jr-2' });
    });

    it('blocks duplicate submission while creation is in flight', async () => {
        let resolveLead: ((value: { id: string; lead: unknown }) => void) | undefined;
        mocks.createLead.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    resolveLead = resolve;
                })
        );
        mocks.createJobRequest.mockResolvedValueOnce({ id: 'jr-3', body: {} });

        render(<CreateLeadJobRequestModal open onClose={vi.fn()} />);
        fillLeadForm();
        fillJobRequestForm();

        const submitButton = screen.getByRole('button', { name: /Create lead \+ job request/i });
        fireEvent.click(submitButton);
        fireEvent.click(submitButton);

        expect(mocks.createLead).toHaveBeenCalledTimes(1);

        resolveLead?.({
            id: 'lead-3',
            lead: { first_name: 'Nebiyat', last_name: 'Kassa', phone: '0911234567' },
        });
        await waitFor(() => {
            expect(screen.getByText('Lead and job request created')).toBeInTheDocument();
        });
        expect(mocks.createJobRequest).toHaveBeenCalledTimes(1);
    });

    it('validates lead and job request fields before calling the API', async () => {
        render(<CreateLeadJobRequestModal open onClose={vi.fn()} />);

        fireEvent.click(screen.getByRole('button', { name: /Create lead \+ job request/i }));
        expect(mocks.createLead).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('Full name is required');

        fillLeadForm();
        fireEvent.click(screen.getByRole('button', { name: /Create lead \+ job request/i }));
        expect(mocks.createLead).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('Subcategory is required');
    });
});
