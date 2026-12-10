'use client';

import { useEffect, useMemo, useState } from 'react';
import { adminFetch } from '@/lib/admin-api';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { getCustomerDisplayName } from '@/lib/customer-display';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchAllCustomers } from '@/features/customer/customerSlice';
import { fetchCategories } from '@/features/category/categorySlice';
import { fetchSubCategories } from '@/features/subcategory/subcategorySlice';

export interface CreateJobRequestPrefill {
    customerId?: string;
    title?: string;
    description?: string;
    price?: string;
    categoryId?: string;
    subCategoryId?: string;
}

interface CreateJobRequestModalProps {
    open: boolean;
    onClose: () => void;
    onCreated: (jobRequest: { id: string }) => void;
    prefill?: CreateJobRequestPrefill | null;
    /** When set, customer selector is locked to this id. */
    lockCustomerId?: string | null;
}

export function CreateJobRequestModal({
    open,
    onClose,
    onCreated,
    prefill,
    lockCustomerId,
}: CreateJobRequestModalProps) {
    const dispatch = useAppDispatch();
    const customers = useAppSelector((state) => state.customer.customers);
    const categories = useAppSelector((state) => state.category.categories);
    const subCategories = useAppSelector((state) => state.subcategory.subCategories);

    const lockedCustomerId = (lockCustomerId || prefill?.customerId || '').trim() || null;
    const [customerId, setCustomerId] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [subCategoryId, setSubCategoryId] = useState('');
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [price, setPrice] = useState('');
    const [openForBidding, setOpenForBidding] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        dispatch(fetchAllCustomers());
        dispatch(fetchCategories());
        dispatch(fetchSubCategories());
    }, [dispatch, open]);

    useEffect(() => {
        if (!open) return;
        setCustomerId(lockedCustomerId || prefill?.customerId || '');
        setCategoryId(prefill?.categoryId || '');
        setSubCategoryId(prefill?.subCategoryId || '');
        setTitle(prefill?.title || '');
        setDescription(prefill?.description || '');
        setPrice(prefill?.price || '');
        setOpenForBidding(true);
        setError(null);
        setBusy(false);
    }, [open, lockedCustomerId, prefill]);

    const selectedSubCategory = useMemo(
        () => subCategories.find((sub) => sub.id === subCategoryId) ?? null,
        [subCategories, subCategoryId]
    );

    useEffect(() => {
        if (!open || !selectedSubCategory) return;
        if (!title.trim() && selectedSubCategory.subCategoryName) {
            setTitle(selectedSubCategory.subCategoryName);
        }
        // ponytail: seed title only when subcategory changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, subCategoryId]);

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

    const categoryOptions = useMemo<SearchSelectOption[]>(
        () =>
            categories
                .filter((category) => category.active !== false)
                .map((category) => ({
                    value: category.id,
                    label: category.categoryName,
                })),
        [categories]
    );

    const subCategoryOptions = useMemo<SearchSelectOption[]>(
        () =>
            subCategories
                .filter((sub) => !categoryId || sub.categoryId === categoryId)
                .map((sub) => ({
                    value: sub.id,
                    label: sub.subCategoryName,
                })),
        [subCategories, categoryId]
    );

    if (!open) return null;

    async function submit() {
        const nextCustomerId = (lockedCustomerId || customerId).trim();
        if (!nextCustomerId) {
            setError('Customer is required');
            return;
        }
        if (!subCategoryId.trim()) {
            setError('Subcategory is required');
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
                    categoryId: categoryId.trim() || undefined,
                    subCategoryId: subCategoryId.trim(),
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
                        <p className="mb-1 text-sm font-medium text-gray-700">Category</p>
                        <SearchSelect
                            id="create-jr-category"
                            label="Category"
                            hideLabel
                            value={categoryId}
                            onChange={(next) => {
                                setCategoryId(next);
                                setSubCategoryId('');
                            }}
                            options={categoryOptions}
                            placeholder="Select category"
                        />
                    </div>
                    <div>
                        <p className="mb-1 text-sm font-medium text-gray-700">Subcategory</p>
                        <SearchSelect
                            id="create-jr-subcategory"
                            label="Subcategory"
                            hideLabel
                            value={subCategoryId}
                            onChange={setSubCategoryId}
                            options={subCategoryOptions}
                            placeholder={categoryId ? 'Select subcategory' : 'Select category first'}
                            disabled={!categoryId}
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
