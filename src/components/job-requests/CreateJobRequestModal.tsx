'use client';

import { useEffect, useMemo, useState } from 'react';
import { adminFetch } from '@/lib/admin-api';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { getCustomerDisplayName } from '@/lib/customer-display';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchAllCustomers } from '@/features/customer/customerSlice';
import { fetchServices } from '@/features/service/approveServicesSlice';

export interface CreateJobRequestPrefill {
    customerId?: string;
    title?: string;
    description?: string;
    price?: string;
    serviceId?: string;
}

interface CreateJobRequestModalProps {
    open: boolean;
    onClose: () => void;
    onCreated: (jobRequest: { id: string }) => void;
    prefill?: CreateJobRequestPrefill | null;
    /** When set, customer selector is locked to this id. */
    lockCustomerId?: string | null;
}

type ServiceRow = {
    id?: string;
    serviceName?: string | null;
    price?: string | number | null;
    isArchived?: boolean | null;
    status?: boolean | null;
};

export function CreateJobRequestModal({
    open,
    onClose,
    onCreated,
    prefill,
    lockCustomerId,
}: CreateJobRequestModalProps) {
    const dispatch = useAppDispatch();
    const customers = useAppSelector((state) => state.customer.customers);
    const servicesRaw = useAppSelector((state) => state.approveServices.services) as ServiceRow[];

    const lockedCustomerId = (lockCustomerId || prefill?.customerId || '').trim() || null;
    const [customerId, setCustomerId] = useState('');
    const [serviceId, setServiceId] = useState('');
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [price, setPrice] = useState('');
    const [openForBidding, setOpenForBidding] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        dispatch(fetchAllCustomers());
        dispatch(fetchServices());
    }, [dispatch, open]);

    useEffect(() => {
        if (!open) return;
        setCustomerId(lockedCustomerId || prefill?.customerId || '');
        setServiceId(prefill?.serviceId || '');
        setTitle(prefill?.title || '');
        setDescription(prefill?.description || '');
        setPrice(prefill?.price || '');
        setOpenForBidding(true);
        setError(null);
        setBusy(false);
    }, [open, lockedCustomerId, prefill]);

    const selectedService = useMemo(
        () => servicesRaw.find((service) => service.id === serviceId) ?? null,
        [servicesRaw, serviceId]
    );

    useEffect(() => {
        if (!open || !selectedService) return;
        if (!title.trim() && selectedService.serviceName) {
            setTitle(String(selectedService.serviceName));
        }
        if (!price.trim() && selectedService.price != null && String(selectedService.price).trim()) {
            setPrice(String(selectedService.price).replace(/[^\d.]/g, ''));
        }
        // ponytail: only seed empty fields when service changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, serviceId]);

    const customerOptions = useMemo<SearchSelectOption[]>(() => {
        return (customers ?? [])
            .filter((customer) => !customer.archived_at)
            .map((customer) => {
                const id = String(customer.id ?? '');
                const name = getCustomerDisplayName(customer);
                const phone = (customer.phoneNumber || customer.phone || '').trim();
                return {
                    value: id,
                    label: [name !== '—' ? name : id.slice(0, 8), phone].filter(Boolean).join(' · '),
                };
            })
            .filter((option) => option.value);
    }, [customers]);

    const serviceOptions = useMemo<SearchSelectOption[]>(() => {
        return servicesRaw
            .filter((service) => service.id && service.isArchived !== true && service.status !== false)
            .map((service) => ({
                value: String(service.id),
                label: `${service.serviceName || 'Untitled'}${
                    service.price != null && String(service.price).trim()
                        ? ` · ${service.price}`
                        : ''
                }`,
            }));
    }, [servicesRaw]);

    if (!open) return null;

    async function submit() {
        const nextCustomerId = (lockedCustomerId || customerId).trim();
        if (!nextCustomerId) {
            setError('Customer is required');
            return;
        }
        if (!serviceId.trim()) {
            setError('Service is required');
            return;
        }
        if (!title.trim()) {
            setError('Title is required');
            return;
        }

        setBusy(true);
        setError(null);
        try {
            const response = await adminFetch('/api/job-requests', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    customerId: nextCustomerId,
                    serviceId: serviceId.trim(),
                    title: title.trim(),
                    description: description.trim(),
                    price: price.trim(),
                    openForBidding,
                }),
            });
            const payload = (await response.json()) as {
                data?: { id?: string };
                error?: string;
            };
            if (!response.ok) throw new Error(payload.error || 'Failed to create job request');
            const id = payload.data?.id;
            if (!id) throw new Error('Job request created without id');
            onCreated({ id });
            onClose();
        } catch (submitError: unknown) {
            setError(submitError instanceof Error ? submitError.message : 'Failed to create job request');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => !busy && onClose()}
        >
            <div
                className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
                onClick={(event) => event.stopPropagation()}
            >
                <h3 className="mb-4 text-lg font-bold text-gray-900">Add job request</h3>
                <div className="space-y-3">
                    <div>
                        <p className="mb-1 text-sm font-medium text-gray-700">Customer</p>
                        {lockedCustomerId ? (
                            <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800">
                                {customerOptions.find((option) => option.value === lockedCustomerId)?.label
                                    || lockedCustomerId}
                            </p>
                        ) : (
                            <SearchSelect
                                id="create-jr-customer"
                                label="Customer"
                                hideLabel
                                value={customerId}
                                onChange={setCustomerId}
                                options={customerOptions}
                                placeholder="Select customer"
                            />
                        )}
                    </div>
                    <div>
                        <p className="mb-1 text-sm font-medium text-gray-700">Service</p>
                        <SearchSelect
                            id="create-jr-service"
                            label="Service"
                            hideLabel
                            value={serviceId}
                            onChange={setServiceId}
                            options={serviceOptions}
                            placeholder="Select service"
                        />
                    </div>
                    <label className="block text-sm font-medium text-gray-700">
                        Title
                        <input
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            className="mt-1 h-10 w-full rounded-lg border border-gray-200 px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                        />
                    </label>
                    <label className="block text-sm font-medium text-gray-700">
                        Description
                        <textarea
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                            rows={3}
                            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                        />
                    </label>
                    <label className="block text-sm font-medium text-gray-700">
                        Price
                        <input
                            value={price}
                            onChange={(event) => setPrice(event.target.value)}
                            className="mt-1 h-10 w-full rounded-lg border border-gray-200 px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                        />
                    </label>
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                        <input
                            type="checkbox"
                            checked={openForBidding}
                            onChange={(event) => setOpenForBidding(event.target.checked)}
                            className="h-4 w-4 rounded border-gray-300"
                        />
                        Open for provider bidding (Looking)
                    </label>
                    {error ? <p className="text-sm text-red-600">{error}</p> : null}
                </div>
                <div className="mt-6 flex justify-end gap-3">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void submit()}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                        {busy ? 'Creating…' : 'Create'}
                    </button>
                </div>
            </div>
        </div>
    );
}
