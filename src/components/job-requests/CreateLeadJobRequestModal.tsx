'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
    Dialog,
    DialogBody,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchCategories } from '@/features/category/categorySlice';
import { fetchSubCategories } from '@/features/subcategory/subcategorySlice';
import {
    createCustomerLeadFromForm,
    createJobRequestFromForm,
    validateJobRequestDetails,
    validateLeadForm,
    type LeadFormValues,
} from '@/lib/lead-job-request';

interface CreateLeadJobRequestModalProps {
    open: boolean;
    onClose: () => void;
    onLeadCreated?: (result: { id: string }) => void;
    onJobRequestCreated?: (result: { id: string }) => void;
}

const EMPTY_LEAD: LeadFormValues = {
    fullName: '',
    phone: '',
    signupSource: '',
    address: '',
    adminNote: '',
};

interface CreatedResult {
    leadId: string;
    jobRequestId: string;
    leadName: string;
    jobTitle: string;
}

export function CreateLeadJobRequestModal({
    open,
    onClose,
    onLeadCreated,
    onJobRequestCreated,
}: CreateLeadJobRequestModalProps) {
    const dispatch = useAppDispatch();
    const categories = useAppSelector((state) => state.category.categories);
    const subCategories = useAppSelector((state) => state.subcategory.subCategories);

    const [lead, setLead] = useState<LeadFormValues>(EMPTY_LEAD);
    const [categoryId, setCategoryId] = useState('');
    const [subCategoryId, setSubCategoryId] = useState('');
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [price, setPrice] = useState('');
    const [openForBidding, setOpenForBidding] = useState(true);
    const [createdLeadId, setCreatedLeadId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [stage, setStage] = useState<'lead' | 'job_request' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<CreatedResult | null>(null);
    const createdLeadIdRef = useRef<string | null>(null);
    const inFlightRef = useRef(false);

    useEffect(() => {
        if (!open) return;
        dispatch(fetchCategories());
        dispatch(fetchSubCategories());
        setLead(EMPTY_LEAD);
        setCategoryId('');
        setSubCategoryId('');
        setTitle('');
        setDescription('');
        setPrice('');
        setOpenForBidding(true);
        setCreatedLeadId(null);
        setBusy(false);
        setStage(null);
        setError(null);
        setResult(null);
        createdLeadIdRef.current = null;
        inFlightRef.current = false;
    }, [dispatch, open]);

    const categoryOptions = useMemo<SearchSelectOption[]>(
        () =>
            (categories ?? [])
                .filter((category) => category.active !== false)
                .map((category) => ({
                    value: category.id,
                    label: category.categoryName,
                })),
        [categories]
    );

    const subCategoryOptions = useMemo<SearchSelectOption[]>(
        () =>
            (subCategories ?? [])
                .filter((sub) => !categoryId || sub.categoryId === categoryId)
                .map((sub) => ({
                    value: sub.id,
                    label: sub.subCategoryName,
                })),
        [subCategories, categoryId]
    );

    if (!open) return null;

    const leadLocked = Boolean(createdLeadId);
    const formDisabled = busy || Boolean(result);

    function updateLead<K extends keyof LeadFormValues>(key: K, value: LeadFormValues[K]) {
        setLead((prev) => ({ ...prev, [key]: value }));
    }

    function close() {
        if (busy) return;
        onClose();
    }

    function handleSubCategoryChange(next: string) {
        setSubCategoryId(next);
        const selected = (subCategories ?? []).find((sub) => sub.id === next);
        if (selected?.subCategoryName && !title.trim()) {
            setTitle(selected.subCategoryName);
        }
    }

    async function submit() {
        if (inFlightRef.current || result) return;
        setError(null);

        const existingLeadId = createdLeadIdRef.current;
        if (!existingLeadId) {
            const leadError = validateLeadForm(lead);
            if (leadError) {
                setError(leadError);
                return;
            }
        }
        const jobError = validateJobRequestDetails({ subCategoryId, title });
        if (jobError) {
            setError(jobError);
            return;
        }

        inFlightRef.current = true;
        setBusy(true);
        let leadId = existingLeadId;
        try {
            if (!leadId) {
                setStage('lead');
                const createdLead = await createCustomerLeadFromForm(lead);
                leadId = createdLead.id;
                createdLeadIdRef.current = leadId;
                setCreatedLeadId(leadId);
                onLeadCreated?.({ id: leadId });
            }

            setStage('job_request');
            const createdJobRequest = await createJobRequestFromForm({
                customerId: leadId,
                categoryId,
                subCategoryId,
                title,
                description,
                price,
                openForBidding,
            });
            onJobRequestCreated?.({ id: createdJobRequest.id });
            setResult({
                leadId,
                jobRequestId: createdJobRequest.id,
                leadName: lead.fullName.trim(),
                jobTitle: title.trim(),
            });
        } catch (submitError: unknown) {
            const message =
                submitError instanceof Error ? submitError.message : 'Failed to create lead and job request';
            if (leadId) {
                setError(
                    `Lead created, but the job request failed: ${message}. Retry the job request — the lead will not be created again.`
                );
            } else {
                setError(message);
            }
        } finally {
            setStage(null);
            setBusy(false);
            inFlightRef.current = false;
        }
    }

    const submitLabel = busy
        ? stage === 'lead'
            ? 'Creating lead…'
            : stage === 'job_request'
              ? 'Creating job request…'
              : 'Saving…'
        : leadLocked
          ? 'Retry job request'
          : 'Create lead + job request';

    return (
        <Dialog open={open} onClose={close} scrollable className="max-w-4xl p-0">
            <DialogHeader className="shrink-0 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-5 sm:pt-4">
                <div className="min-w-0">
                    <DialogTitle>Add lead + job request</DialogTitle>
                    <DialogDescription className="mt-1 text-pretty">
                        Creates an unregistered lead first, then a job request for that lead. No login or SMS
                        is sent.
                    </DialogDescription>
                </div>
            </DialogHeader>

            <DialogBody className="flex min-h-0 flex-col px-4 py-4 sm:px-5">
                {result ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
                        <CheckCircle2 className="h-10 w-10 text-emerald-600" aria-hidden />
                        <div>
                            <p className="text-base font-semibold text-card-foreground">
                                Lead and job request created
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {result.leadName} is now a lead, with the job request “{result.jobTitle}”.
                            </p>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="grid min-h-0 flex-1 gap-5 md:grid-cols-2">
                            <section className="space-y-3" aria-labelledby="lead-section-title">
                                <div className="flex items-center justify-between gap-2">
                                    <h3
                                        id="lead-section-title"
                                        className="text-sm font-semibold text-card-foreground"
                                    >
                                        1. Lead
                                    </h3>
                                    {leadLocked ? (
                                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                            Lead saved
                                        </span>
                                    ) : null}
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-full-name">
                                        Full name <span className="text-red-600">*</span>
                                    </Label>
                                    <Input
                                        id="lead-jr-full-name"
                                        value={lead.fullName}
                                        onChange={(event) => updateLead('fullName', event.target.value)}
                                        placeholder="e.g. Nebiyat Kassa"
                                        disabled={formDisabled || leadLocked}
                                        autoComplete="off"
                                        required
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-phone">
                                        Phone <span className="text-red-600">*</span>
                                    </Label>
                                    <Input
                                        id="lead-jr-phone"
                                        value={lead.phone}
                                        onChange={(event) => updateLead('phone', event.target.value)}
                                        placeholder="e.g. 0911 234 567"
                                        disabled={formDisabled || leadLocked}
                                        autoComplete="off"
                                        inputMode="tel"
                                        required
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-source">Source / inquiry channel</Label>
                                    <Input
                                        id="lead-jr-source"
                                        value={lead.signupSource}
                                        onChange={(event) => updateLead('signupSource', event.target.value)}
                                        placeholder="e.g. Shortcode, QR, Admin"
                                        disabled={formDisabled || leadLocked}
                                        autoComplete="off"
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-location">Location</Label>
                                    <Input
                                        id="lead-jr-location"
                                        value={lead.address}
                                        onChange={(event) => updateLead('address', event.target.value)}
                                        placeholder="Area or address"
                                        disabled={formDisabled || leadLocked}
                                        autoComplete="off"
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-note">Lead note</Label>
                                    <textarea
                                        id="lead-jr-note"
                                        value={lead.adminNote}
                                        onChange={(event) => updateLead('adminNote', event.target.value)}
                                        placeholder="Optional note about the inquiry"
                                        rows={2}
                                        disabled={formDisabled || leadLocked}
                                        className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-card-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-60"
                                    />
                                </div>
                            </section>

                            <section className="space-y-3" aria-labelledby="job-request-section-title">
                                <h3
                                    id="job-request-section-title"
                                    className="text-sm font-semibold text-card-foreground"
                                >
                                    2. Job request
                                </h3>
                                <div className="grid gap-1.5">
                                    <SearchSelect
                                        id="lead-jr-category"
                                        label="Category"
                                        value={categoryId}
                                        onChange={(next) => {
                                            setCategoryId(next);
                                            setSubCategoryId('');
                                        }}
                                        options={categoryOptions}
                                        placeholder="Select category"
                                        disabled={formDisabled}
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <SearchSelect
                                        id="lead-jr-subcategory"
                                        label="Subcategory"
                                        value={subCategoryId}
                                        onChange={handleSubCategoryChange}
                                        options={subCategoryOptions}
                                        placeholder={
                                            categoryId ? 'Select subcategory' : 'Select category first'
                                        }
                                        disabled={formDisabled || !categoryId}
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-title">
                                        Title <span className="text-red-600">*</span>
                                    </Label>
                                    <Input
                                        id="lead-jr-title"
                                        value={title}
                                        onChange={(event) => setTitle(event.target.value)}
                                        placeholder="e.g. Fix leaking kitchen sink"
                                        disabled={formDisabled}
                                        required
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-description">Job description</Label>
                                    <textarea
                                        id="lead-jr-description"
                                        value={description}
                                        onChange={(event) => setDescription(event.target.value)}
                                        placeholder="Details of the job"
                                        rows={2}
                                        disabled={formDisabled}
                                        className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-card-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-60"
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="lead-jr-price">Price</Label>
                                    <Input
                                        id="lead-jr-price"
                                        value={price}
                                        onChange={(event) => setPrice(event.target.value)}
                                        placeholder="e.g. 1500"
                                        disabled={formDisabled}
                                        inputMode="decimal"
                                    />
                                </div>
                                <label className="flex items-center gap-2 text-sm text-card-foreground">
                                    <input
                                        type="checkbox"
                                        checked={openForBidding}
                                        onChange={(event) => setOpenForBidding(event.target.checked)}
                                        disabled={formDisabled}
                                        className="h-4 w-4 rounded border-gray-300"
                                    />
                                    Open for provider bidding (Looking)
                                </label>
                            </section>
                        </div>

                        {error ? (
                            <div
                                role="alert"
                                className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                            >
                                {error}
                            </div>
                        ) : null}
                    </>
                )}
            </DialogBody>

            <DialogFooter className="shrink-0 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
                {result ? (
                    <Button type="button" onClick={close} className="h-11 w-full sm:h-10 sm:w-auto">
                        Done
                    </Button>
                ) : (
                    <>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={close}
                            disabled={busy}
                            className="h-11 w-full sm:h-10 sm:w-auto"
                        >
                            {leadLocked ? 'Close' : 'Cancel'}
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void submit()}
                            disabled={busy}
                            className="h-11 w-full sm:h-10 sm:w-auto"
                        >
                            {submitLabel}
                        </Button>
                    </>
                )}
            </DialogFooter>
        </Dialog>
    );
}
