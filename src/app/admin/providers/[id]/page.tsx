
'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AdminPageHeader, { adminHeaderButtonClassName } from '@/components/AdminPageHeader';
import { useParams } from 'next/navigation';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
    fetchProviderById,
    fetchProviders,
    fetchProviderServices,
    clearSelected,
    clearServices,
    updateProvider,
} from '@/features/provider/providerSlice';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { providerDisplayName } from '@/lib/booking-worker-options';
import { countReferralsByProvider } from '@/lib/provider-referrals';
import { addService, openAddServiceModal, closeAddServiceModal } from '@/features/service/addServiceSlice';
import { mapServiceRowToEditServiceModel, openEditModal } from '@/features/service/editServiceSlice';
import EditServiceModal from './EditServiceModal';
import { deleteService as deleteServiceThunk, unarchiveService as unarchiveServiceThunk } from '@/features/service/deleteServiceSlice';
import { approveServicesByProvider } from '@/features/service/approveServicesSlice';
import { fetchVerifyDocuments } from '@/features/verifyDocuments/verifyDocumentsSlice';
import { fetchPayoutRequests } from '@/features/payout/payoutSlice';
import { getDisplayImageUrl, resolveProfileImageUrl } from '@/lib/media-url';
import { isBrowserInlineImage } from '@/lib/document-media';
import { adminFetch } from '@/lib/admin-api';
import {
    filterServiceDiscountInput,
    getServiceDiscountError,
    validateServiceDiscount,
} from '@/lib/service-discount';
import { normalizeServiceLocationMode, normalizeServiceType } from '@/lib/service-type';
import { fetchHandymen, updateHandyman, deleteHandyman, type Handyman } from '@/features/handyman/handymanSlice';
import { fetchCategories } from '@/features/category/categorySlice';
import { fetchSubCategories } from '@/features/subcategory/subcategorySlice';
import { Pencil, Trash2, FileText, Wrench, Clock, Briefcase, History, CreditCard, Megaphone, Wallet, Landmark, ArchiveRestore, Bell } from 'lucide-react';
import { CycleRemindersBoard } from '@/components/bookings/CycleRemindersBoard';
import { ActivationPaymentModal } from '@/components/ActivationPaymentModal';
import { fetchSettings, DEFAULT_RECURRING_PAYMENT_SETTINGS, type RecurringBillingCycle } from '@/features/settings/settingsSlice';
import {
    billingIntervalLabel,
    isRecurringPricingType,
    normalizeBillingInterval,
} from '@/lib/recurring-payments';
import {
    ADMIN_UNPAID_SERVICE_TAG,
    isAdminUnpaidService,
    providerWouldExceedServiceTier,
    stripAdminUnpaidServiceTag,
} from '@/lib/service-posting-tiers';
import { Button } from '@/components/ui/button';
import type { RootState } from '@/store/store';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCustomAlert } from '@/components/ui/custom-alert-dialog';
import { ProviderAddressPicker } from '@/components/ProviderAddressPicker';
import { buildProviderUpdatesFromEditForm } from '@/lib/build-provider-updates';
import { parseProviderLocation } from '@/lib/provider-location';
import { buildServiceAddressPayload, validateServiceAddress } from '@/lib/service-address';
import { StorageImage } from '@/components/StorageImage';
import { ServiceTierBadge } from '@/components/ServiceTierBadge';
import { AdminNoteField } from '@/components/AdminNoteField';
import { adminListHref } from '@/lib/admin-list-cache';
import { formatDisplayPhone } from '@/lib/phone-display';
import { AdminNotifyComposer } from '@/components/admin/AdminNotifyComposer';
import {
    createAdminNotifyDraft,
    sendAdminProviderNotify,
    type AdminNotifyDraft,
} from '@/lib/admin-notify';
import { ProviderWalletHistory } from './ProviderWalletHistory';
import { ProviderBankInfo } from './ProviderBankInfo';
import { ProviderServiceHistory } from './ProviderServiceHistory';
import { ProviderSharedDocuments } from '@/components/providers/ProviderSharedDocuments';
import { ProviderDocumentRequests } from '@/components/providers/ProviderDocumentRequests';
import { ProviderVerificationUpload } from '@/components/providers/ProviderVerificationUpload';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';

interface ProviderNotifyStatus {
    fcmRegistered: boolean;
    smsReady: boolean;
    smsRecipient?: string;
    reason?: string | null;
    debug?: { providerId?: string; phoneRow?: Record<string, unknown> | null };
}

export default function ProviderDetailPage() {
    const params = useParams();
    const id = (params?.id as string) || '';
    const { canWriteProviders, canWriteServices, canWriteNotifications, canWriteFinance, can } = useAdminPermissions();
    const canFinanceRead = can('finance:read');
    const canEditBank = canWriteProviders || canWriteFinance;

    const dispatch = useAppDispatch();
    const {
        selected: provider,
        selectedLoading,
        selectedError,
        services,
        servicesLoading,
        providers,
    } = useAppSelector((s) => s.provider);
    const { loading: deleteLoading, error: deleteError } = useAppSelector((s: RootState) => s.deleteService ?? { loading: false, error: null, success: false });

    const { requests: payoutRequests } = useAppSelector((state) => state.payout);
    const { handymen } = useAppSelector((state) => state.handyman);
    const { categories } = useAppSelector((state) => state.category);
    const { subCategories } = useAppSelector((state) => state.subcategory);
    
    const [selectedDocument, setSelectedDocument] = useState<string | null>(null);
    const [editingHandyman, setEditingHandyman] = useState<Handyman | null>(null);
    const [handymanForm, setHandymanForm] = useState({
        firstName: '',
        lastName: '',
        email: '',
        phoneNumber: '',
        userName: '',
        userType: '',
        categoryId: '',
        subCategoryId: '',
        address: '',
        countryCode: '',
        active: true,
        isActive: true,
    });
    const [deletingHandymanId, setDeletingHandymanId] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<'services' | 'history' | 'reminders' | 'documents' | 'bank' | 'withdrawals' | 'wallet' | 'handyman' | 'notifications'>('services');
    const [activationModalOpen, setActivationModalOpen] = useState(false);
    const [notifyDraft, setNotifyDraft] = useState<AdminNotifyDraft>(
        createAdminNotifyDraft(
            {
                title: 'Update from Zemen Provider',
                body: 'Hello, we have an update for your provider account.',
            },
            'both'
        )
    );
    const [notifyRoute, setNotifyRoute] = useState('/profile');
    const [notifySending, setNotifySending] = useState(false);
    const [notifyMessage, setNotifyMessage] = useState<string | null>(null);
    const [notifyStatus, setNotifyStatus] = useState<ProviderNotifyStatus | null>(null);
    const [notifyStatusLoading, setNotifyStatusLoading] = useState(false);
    const [showArchivedServices, setShowArchivedServices] = useState(false);
    const { showAlert, customAlertDialog } = useCustomAlert();

    useEffect(() => {
        if (!id) return;
        dispatch(fetchProviderById(id));
        dispatch(fetchProviders());
        dispatch(fetchVerifyDocuments());
        dispatch(fetchPayoutRequests());
        dispatch(fetchHandymen());
        dispatch(fetchCategories());
        dispatch(fetchSubCategories());
        dispatch(fetchSettings());
        return () => {
            dispatch(clearSelected());
            dispatch(clearServices());
        };
    }, [dispatch, id]);

    const referrerOptions = useMemo<SearchSelectOption[]>(() => {
        return providers
            .filter((row) => Boolean(row.id) && row.id !== id && !row.archived_at)
            .map((row) => {
                const label = providerDisplayName(row);
                const phone = (row.phoneNumber ?? row.phone ?? '').trim();
                return {
                    value: row.id,
                    label,
                    description: [phone, row.email].filter(Boolean).join(' · ') || undefined,
                    searchText: [label, phone, row.email, row.id].filter(Boolean).join(' '),
                };
            })
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [providers, id]);

    const referralCount = useMemo(
        () => countReferralsByProvider(providers)[id] ?? 0,
        [providers, id]
    );

    useEffect(() => {
        if (!id) return;
        void dispatch(fetchProviderServices({ providerId: id, includeArchived: showArchivedServices }));
    }, [dispatch, id, showArchivedServices]);

    // Filter data for this provider
    const providerWithdrawals = payoutRequests.filter(req => req.providerId === id);
    const providerHandymen = handymen.filter(h => h.providerId === id);
    
    // Calculate total earnings (sum of approved/completed withdrawals)
    const totalEarnings = providerWithdrawals
        .filter(req => req.paymentStatus === 'approved' || req.paymentStatus === 'completed')
        .reduce((sum, req) => sum + (typeof req.amount === 'string' ? parseFloat(req.amount) || 0 : req.amount || 0), 0);
    
    const totalPending = providerWithdrawals
        .filter(req => req.paymentStatus === 'pending')
        .reduce((sum, req) => sum + (typeof req.amount === 'string' ? parseFloat(req.amount) || 0 : req.amount || 0), 0);
    const walletBalance = Number(provider?.walletAmount ?? 0);
    const activeServiceCount = services.filter((s) => !s.isArchived).length;
    const addServiceExceedsTier = providerWouldExceedServiceTier(
        provider?.service_tier_max,
        activeServiceCount
    );

    const displayName = (() => {
        const first = provider?.firstName ?? provider?.first_name;
        const last = provider?.lastName ?? provider?.last_name;
        const full = [first, last].filter(Boolean).join(' ');
        return full || provider?.name || '—';
    })();
    useEffect(() => {
        if (!id || activeTab !== 'notifications') return;
        let cancelled = false;
        setNotifyStatusLoading(true);
        void (async () => {
            try {
                const response = await adminFetch(`/api/admin/push/providers/${id}`);
                const data = (await response.json()) as ProviderNotifyStatus;
                if (!cancelled && response.ok) setNotifyStatus(data);
            } catch {
                if (!cancelled) setNotifyStatus(null);
            } finally {
                if (!cancelled) setNotifyStatusLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [id, activeTab]);

    const providerHasPushToken = notifyStatus?.fcmRegistered ?? Boolean(provider?.fcmToken?.trim());
    const notifyNeedsPush = notifyDraft.channel === 'push' || notifyDraft.channel === 'both';
    const notifyNeedsSms = notifyDraft.channel === 'sms' || notifyDraft.channel === 'both';
    const providerHasSmsRecipient = notifyStatus?.smsReady ?? false;
    const cannotDeliverSelectedChannel =
        (notifyDraft.channel === 'push' && !providerHasPushToken)
        || (notifyDraft.channel === 'sms' && !providerHasSmsRecipient)
        || (notifyDraft.channel === 'both' && (!providerHasPushToken || !providerHasSmsRecipient));

    useEffect(() => {
        if (!id) return;
        const name = displayName === '—' ? 'there' : displayName;
        setNotifyDraft(
            createAdminNotifyDraft(
                {
                    title: 'Update from Zemen Provider',
                    body: `Hello ${name}, we have an update for your provider account.`,
                },
                'both'
            )
        );
        setNotifyRoute('/profile');
        setNotifyMessage(null);
    }, [id, displayName]);

    // Edit modal state
    const [open, setOpen] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saveLoading, setSaveLoading] = useState(false);
    const [form, setForm] = useState({
        name: '',
        phone: '',
        address: '',
        latitude: null as number | null,
        longitude: null as number | null,
        banner: '',
        avatar: '',
    });
    useEffect(() => {
        if (!provider) return;
        const coords = parseProviderLocation(provider.location ?? null);
        setForm({
            name: (provider.name || `${provider.firstName ?? provider.first_name ?? ''} ${provider.lastName ?? provider.last_name ?? ''}`.trim()).trim(),
            phone: provider.phoneNumber || provider.phone || '',
            address: provider.address || '',
            latitude: coords.latitude,
            longitude: coords.longitude,
            banner: provider.banner || '',
            avatar: resolveProfileImageUrl(provider) || '',
        });
    }, [provider]);

    const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setForm((f) => ({ ...f, [name]: value }));
    };

    const onSave = async () => {
        if (!provider || !id || !canWriteProviders) return;
        setSaveError(null);
        setSaveLoading(true);
        try {
            const updates = buildProviderUpdatesFromEditForm(form);
            await dispatch(
                updateProvider({
                    id: provider.id,
                    updates: updates as Partial<import('@/features/provider/providerSlice').Provider>,
                })
            ).unwrap();
            await dispatch(fetchProviderById(id));
            setOpen(false);
        } catch (e) {
            setSaveError(e instanceof Error ? e.message : 'Failed to save provider');
        } finally {
            setSaveLoading(false);
        }
    };

    // Service add/edit modal state
    const { open: addOpen, loading: addLoading, error: addError } = useAppSelector((s) => s.addServiceModal);
    const [serviceSubmitError, setServiceSubmitError] = useState<string | null>(null);
    const [serviceForm, setServiceForm] = useState({
        name: '',
        description: '',
        imageUrl: '',
        price: '',
        address: '',
        latitude: null as number | null,
        longitude: null as number | null,
        categoryId: '',
        subCategoryId: '',
        discount: '',
        duration: '',
        prePayment: false,
        prePaymentPercent: '10',
        isRecurring: false,
        billingInterval: 'MONTH' as RecurringBillingCycle,
        feature: false,
        status: true,
        active: true,
        type: 'fixed',
        serviceLocationMode: 'onsite',
    });
    // removed: local uploading state (handled within modals/slices)
    const [addImages, setAddImages] = useState<File[]>([]);
    const [addVideo, setAddVideo] = useState<File | undefined>(undefined);
    // removed: local editVideo state (handled by EditServiceModal)
    const recurringSettings =
        useAppSelector((s) => s.settings.settings?.constants?.recurring_payments)
        ?? DEFAULT_RECURRING_PAYMENT_SETTINGS;

    const resetServiceForm = () => setServiceForm({
<<<<<<< HEAD
        name: '', description: '', imageUrl: '', price: '', address: '', categoryId: '', subCategoryId: '', discount: '', duration: '', prePayment: false, prePaymentPercent: '10', isRecurring: false, billingInterval: normalizeBillingInterval(undefined, recurringSettings.available_cycles), feature: false, status: true, active: true, type: 'fixed', serviceLocationMode: 'onsite'
=======
        name: '', description: '', imageUrl: '', price: '', address: '', latitude: null, longitude: null, categoryId: '', subCategoryId: '', discount: '', duration: '', prePayment: false, prePaymentPercent: '10', isRecurring: false, billingInterval: normalizeBillingInterval(undefined, recurringSettings.available_cycles), feature: false, status: true, active: true, type: '', serviceLocationMode: 'onsite'
>>>>>>> 459120d (Add "Create lead + job request" workflow and provider address picker validation)
    });

    const providerCoords = parseProviderLocation(provider?.location ?? null);
    const providerHasLocation =
        typeof providerCoords.latitude === 'number' &&
        typeof providerCoords.longitude === 'number' &&
        Number.isFinite(providerCoords.latitude) &&
        Number.isFinite(providerCoords.longitude);

    const showProviderLocationAlert = () =>
        showAlert(
            'Provider location is required before adding a service.\n\nSet the provider address first (pick it on the map so coordinates are saved), then add the service.',
            {
                title: 'Provider location required',
                actionLabel: 'Edit provider address',
                onAction: () => setOpen(true),
            }
        );

    const openAddService = () => {
        if (!providerHasLocation) {
            showProviderLocationAlert();
            return;
        }
        resetServiceForm();
        setServiceSubmitError(null);
        setAddImages([]);
        setAddVideo(undefined);
        dispatch(openAddServiceModal());
    };
    const openAddServiceFromHistory = () => {
        setActiveTab('services');
        openAddService();
    };
    const openEditService = (svcId: string) => {
        const svc = services.find(s => s.id === svcId);
        if (!svc) return;
        const mapped = mapServiceRowToEditServiceModel(
            svc as unknown as Record<string, unknown>,
            id
        );
        dispatch(openEditModal(mapped));
    };
    const onServiceChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value, type, checked } = e.target as HTMLInputElement;
        setServiceSubmitError(null);
        if (type === 'checkbox') {
            setServiceForm(f => ({ ...f, [name]: checked }));
            return;
        }
        if (name === 'discount') {
            setServiceForm((f) => ({
                ...f,
                discount: filterServiceDiscountInput(value, f.discount),
            }));
            return;
        }
        setServiceForm(f => ({ ...f, [name]: value }));
    };

    const serviceDiscountError = getServiceDiscountError(serviceForm.discount);
    const categoryNameById = (categoryId: string) =>
        categories.find((cat) => cat.id === categoryId)?.categoryName ?? '—';

    const filteredSubCategoriesForService = serviceForm.categoryId
        ? subCategories.filter((sub) => sub.categoryId === serviceForm.categoryId)
        : [];

    const filteredSubCategoriesForHandyman = handymanForm.categoryId
        ? subCategories.filter((sub) => sub.categoryId === handymanForm.categoryId)
        : [];

    const selectClassName =
        'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200';

    const onCreateService = async () => {
        if (!id) return;
        const serviceName = (serviceForm.name ?? '').toString().trim();
        const description = (serviceForm.description ?? '').toString().trim();
        if (!serviceName) {
            showAlert('Service name is required');
            return;
        }
        if (!description) {
            showAlert('Service description is required');
            return;
        }
        if (addImages.length === 0) {
            showAlert('At least one service image is required');
            return;
        }
        if (!serviceForm.categoryId || !serviceForm.subCategoryId) {
            showAlert('Please select a category and subcategory');
            return;
        }
        const discountResult = validateServiceDiscount(serviceForm.discount);
        if (!discountResult.ok) {
            showAlert(discountResult.error);
            return;
        }
        const serviceAddress = {
            address: (serviceForm.address ?? '').toString(),
            latitude: serviceForm.latitude,
            longitude: serviceForm.longitude,
        };
        const serviceAddressError = validateServiceAddress(serviceAddress);
        if (serviceAddressError) {
            setServiceSubmitError(serviceAddressError);
            alert(serviceAddressError);
            return;
        }
        const addressPayload = buildServiceAddressPayload(serviceAddress);
        if (!addressPayload) return;

        const selectedCategory = categories.find((cat) => cat.id === serviceForm.categoryId);
        const selectedSubCategory = subCategories.find((sub) => sub.id === serviceForm.subCategoryId);
        if (!providerHasLocation) {
            showProviderLocationAlert();
            return;
        }

        const service: import('@/features/service/addServiceSlice').AddServiceModel = {
            serviceName,
            description,
            address: addressPayload.address,
            categoryId: serviceForm.categoryId,
            categoryModel: {
                id: serviceForm.categoryId,
                name: selectedCategory?.categoryName ?? '',
            },
            subCategoryId: serviceForm.subCategoryId,
            subCategoryModel: {
                id: serviceForm.subCategoryId,
                name: selectedSubCategory?.subCategoryName ?? '',
                categoryId: serviceForm.categoryId,
            },
            price: (serviceForm.price ?? '').toString().trim(),
            discount: discountResult.value,
            provider_id: id,
            serviceImage: [],
            video: undefined,
            createdAt: new Date(),
            duration: (serviceForm.duration ?? '').toString().trim() || undefined,
            prePayment: serviceForm.isRecurring ? false : !!serviceForm.prePayment,
            prePaymentPercent: serviceForm.isRecurring
                ? null
                : Math.min(100, Math.max(10, Number.parseFloat(serviceForm.prePaymentPercent) || 10)),
            pricing_type: serviceForm.isRecurring ? 'RECURRING' : 'ONE_TIME',
            billing_interval: serviceForm.isRecurring ? serviceForm.billingInterval : null,
            billing_interval_count: serviceForm.isRecurring ? 1 : null,
            likedUser: null,
            reviewCount: 0,
            reviewSum: 0,
            feature: !!serviceForm.feature,
            status: !!serviceForm.status,
            active: !!serviceForm.active,
            slug: undefined,
            type: normalizeServiceType(serviceForm.type),
            serviceLocationMode: normalizeServiceLocationMode(serviceForm.serviceLocationMode),
            location: {
                // Guarded by providerHasLocation check above.
                latitude: providerCoords.latitude as number,
                longitude: providerCoords.longitude as number,
            },
            position: undefined,
        };

        try {
            await dispatch(
                addService({
                    service,
                    imageFiles: addImages,
                    videoFile: addVideo,
                    markAdminUnpaid: addServiceExceedsTier,
                })
            ).unwrap();
            await dispatch(fetchProviderServices({ providerId: id, includeArchived: showArchivedServices }));
            resetServiceForm();
            setAddImages([]);
            setAddVideo(undefined);
            dispatch(closeAddServiceModal());
        } catch (e) {
            // Error handled via slice state
            console.error('Add service failed', e);
        }
    };
    // removed: onUpdateService (handled by EditServiceModal + slice)

    // removed: onUploadFiles (not needed)
    const onAddImageFiles = (files: FileList | null) => {
        if (!files) return;
        setAddImages(Array.from(files));
    };
    const onAddVideoFile = (files: FileList | null) => {
        if (!files || files.length === 0) { setAddVideo(undefined); return; }
        setAddVideo(files[0]);
    };

    // Delete confirm modal state and handler
    const [deleteId, setDeleteId] = useState<string | null>(null);
    const [unarchivingId, setUnarchivingId] = useState<string | null>(null);
    const confirmDelete = async () => {
        if (!deleteId || !id) return;
        try {
            await dispatch(deleteServiceThunk(deleteId)).unwrap();
            await dispatch(fetchProviderServices({ providerId: id, includeArchived: showArchivedServices }));
        } catch (e) {
            console.error('Archive failed', e);
        } finally {
            setDeleteId(null);
        }
    };
    const handleUnarchiveService = async (serviceId: string) => {
        if (!id || !canWriteServices) return;
        setUnarchivingId(serviceId);
        try {
            await dispatch(unarchiveServiceThunk(serviceId)).unwrap();
            await dispatch(fetchProviderServices({ providerId: id, includeArchived: showArchivedServices }));
        } catch (e) {
            console.error('Unarchive failed', e);
            showAlert(e instanceof Error ? e.message : 'Failed to unarchive service');
        } finally {
            setUnarchivingId(null);
        }
    };

    const handleSendProviderNotification = async () => {
        if (!id || !canWriteNotifications) return;
        if (cannotDeliverSelectedChannel) {
            setNotifyMessage('Warning: selected channel is not ready (missing phone and/or push token).');
            return;
        }
        setNotifySending(true);
        setNotifyMessage(null);
        const result = await sendAdminProviderNotify({
            providerId: id,
            draft: notifyDraft,
            route: notifyRoute.trim() || '/',
        });
        setNotifySending(false);
        if (!result.ok) {
            setNotifyMessage(result.error ?? 'Failed to send notification');
            return;
        }
        setNotifyMessage('Notification sent.');
    };

    return (
        <>
            
                
                    {selectedLoading && !provider && (
                        <div className="mx-auto flex min-h-[40vh] min-w-0 w-full max-w-7xl items-center justify-center gap-2 px-4 py-6 text-sm text-muted-foreground sm:px-6 sm:py-8 lg:px-8">
                            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                            Loading provider…
                        </div>
                    )}
                    {selectedError && (
                        <div className="mx-auto min-w-0 w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 text-red-600">{selectedError}</div>
                    )}
                    {provider && (
                        <div className="mx-auto min-w-0 w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
                            <AdminPageHeader
                                title={displayName}
                                description={`${provider.email || '—'} · ${provider.phoneNumber || provider.phone || '—'} · ${provider.address || '—'}`}
                                backHref={adminListHref('/admin/providers', 'providers')}
                                actions={
                                    <>
                                        {canWriteProviders && !provider.activation_paid && (
                                            <button
                                                type="button"
                                                onClick={() => setActivationModalOpen(true)}
                                                className={adminHeaderButtonClassName()}
                                            >
                                                <CreditCard className="h-4 w-4" />
                                                Pay Activation Fee
                                            </button>
                                        )}
                                        {canWriteProviders ? (
                                            <button
                                                type="button"
                                                onClick={() => setOpen(true)}
                                                className={adminHeaderButtonClassName()}
                                            >
                                                Edit
                                            </button>
                                        ) : null}
                                    </>
                                }
                            />
                            <div className="mb-4 flex flex-wrap items-center gap-2">
                                <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                                    provider.activation_paid
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'bg-amber-100 text-amber-700'
                                }`}>
                                    {provider.activation_paid ? 'Activation Paid' : 'Activation Fee Pending'}
                                </span>
                                <ServiceTierBadge tierMax={provider.service_tier_max} />
                                {provider.signupSource ? (
                                    <span className="inline-flex items-center rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase text-sky-800">
                                        Source: {provider.signupSource}
                                    </span>
                                ) : null}
                                <AdminNoteField
                                    value={provider.admin_note}
                                    disabled={!canWriteProviders}
                                    onSave={async (note) => {
                                        if (!canWriteProviders) return;
                                        await dispatch(updateProvider({ id, updates: { admin_note: note || null } })).unwrap();
                                        await dispatch(fetchProviderById(id));
                                    }}
                                />
                                <span className="inline-flex items-center rounded-full bg-muted px-3 py-1 text-xs font-semibold tabular-nums text-foreground">
                                    Referrals: {referralCount}
                                </span>
                            </div>
                            <div className="mb-6 max-w-md">
                                {canWriteProviders ? (
                                    <SearchSelect
                                        id="provider-referred-by"
                                        label="Referred by"
                                        value={provider.referred_by ?? ''}
                                        onChange={(value) => {
                                            void (async () => {
                                                await dispatch(
                                                    updateProvider({
                                                        id,
                                                        updates: { referred_by: value || null },
                                                    })
                                                ).unwrap();
                                                await dispatch(fetchProviderById(id));
                                                await dispatch(fetchProviders());
                                            })().catch((saveErr: unknown) => {
                                                setSaveError(
                                                    saveErr instanceof Error
                                                        ? saveErr.message
                                                        : 'Failed to save referrer'
                                                );
                                            });
                                        }}
                                        options={referrerOptions}
                                        placeholder="No referrer"
                                        searchPlaceholder="Search providers…"
                                        emptyMessage="No providers found"
                                    />
                                ) : provider.referred_by ? (
                                    <p className="text-sm text-secondary">
                                        Referred by{' '}
                                        <Link
                                            href={`/admin/providers/${provider.referred_by}`}
                                            className="font-medium text-primary hover:underline"
                                        >
                                            {(() => {
                                                const referrer = providers.find(
                                                    (row) => row.id === provider.referred_by
                                                );
                                                return referrer
                                                    ? providerDisplayName(referrer)
                                                    : 'Provider';
                                            })()}
                                        </Link>
                                    </p>
                                ) : null}
                            </div>

                                    {canFinanceRead ? (
                                    <p className="mb-6 text-[14px] leading-relaxed text-secondary">
                                        Wallet{' '}
                                        <span className="font-semibold tabular-nums text-primary">
                                            ETB {(Number.isFinite(walletBalance) ? walletBalance : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                        {' · '}
                                        earnings{' '}
                                        <span className="font-semibold tabular-nums text-primary">
                                            ETB {totalEarnings.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                        {' · '}
                                        pending withdrawals{' '}
                                        <span className="font-semibold tabular-nums text-primary">
                                            ETB {totalPending.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                        {' · '}
                                        withdrawals{' '}
                                        <span className="font-semibold tabular-nums text-primary">
                                            {providerWithdrawals.length}
                                        </span>
                                    </p>
                                    ) : null}

                                    {/* Tabs */}
                                    <div className="mb-6 flex items-center gap-2 bg-white rounded-lg p-1 shadow border border-gray-200">
                                        <button
                                            onClick={() => setActiveTab('services')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'services'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Briefcase className="h-4 w-4" />
                                            Services
                                        </button>
                                        <button
                                            onClick={() => setActiveTab('history')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'history'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Clock className="h-4 w-4" />
                                            History
                                        </button>
                                        <button
                                            onClick={() => setActiveTab('reminders')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'reminders'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Bell className="h-4 w-4" />
                                            Reminders
                                        </button>
                                        <button
                                            onClick={() => setActiveTab('documents')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'documents'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <FileText className="h-4 w-4" />
                                            Documents
                                        </button>
                                        <button
                                            onClick={() => setActiveTab('bank')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'bank'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Landmark className="h-4 w-4" />
                                            Bank
                                        </button>
                                        {canFinanceRead ? (
                                        <button
                                            onClick={() => setActiveTab('withdrawals')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'withdrawals'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <History className="h-4 w-4" />
                                            Withdrawals
                                        </button>
                                        ) : null}
                                        {canFinanceRead ? (
                                        <button
                                            onClick={() => setActiveTab('wallet')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'wallet'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Wallet className="h-4 w-4" />
                                            Wallet
                                        </button>
                                        ) : null}
                                        <button
                                            onClick={() => setActiveTab('handyman')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'handyman'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Wrench className="h-4 w-4" />
                                            Handyman
                                        </button>
                                        {canWriteNotifications ? (
                                        <button
                                            onClick={() => setActiveTab('notifications')}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                                                activeTab === 'notifications'
                                                    ? 'bg-indigo-500 text-white shadow-md'
                                                    : 'text-gray-700 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Megaphone className="h-4 w-4" />
                                            Notifications
                                        </button>
                                        ) : null}
                                    </div>

                                    {/* Services Tab */}
                                    {activeTab === 'services' && (
                                    <section className={servicesLoading && services.length > 0 ? 'opacity-60 transition-opacity duration-150' : undefined}>
                                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                            <div className="flex flex-wrap items-center gap-3">
                                                <h2 className="text-2xl font-semibold tracking-tight text-foreground">Services</h2>
                                                <ServiceTierBadge tierMax={provider.service_tier_max} />
                                                {servicesLoading ? (
                                                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                                        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                                                        Updating…
                                                    </span>
                                                ) : null}
                                                <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                                                    <input
                                                        type="checkbox"
                                                        checked={showArchivedServices}
                                                        onChange={(e) => setShowArchivedServices(e.target.checked)}
                                                        className="h-4 w-4"
                                                    />
                                                    Show archived
                                                </label>
                                            </div>
                                            <div className="flex gap-2">
                                                {canWriteServices ? (
                                                    <>
                                                        <Button onClick={openAddService}>Add Service</Button>
                                                        <Button
                                                            onClick={async () => {
                                                                try {
                                                                    const updated = await dispatch(approveServicesByProvider(id)).unwrap();
                                                                    if (updated > 0) {
                                                                        await dispatch(fetchProviderServices({ providerId: id, includeArchived: showArchivedServices }));
                                                                    }
                                                                } catch (e) {
                                                                    console.error('Approve services for provider failed', e);
                                                                }
                                                            }}
                                                        >
                                                            Approve All Services
                                                        </Button>
                                                    </>
                                                ) : null}
                                            </div>
                                        </div>
                                        {services.length === 0 ? (
                                            <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center">
                                                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted">
                                                    <Briefcase className="h-8 w-8 text-muted-foreground" />
                                                </div>
                                                <p className="text-lg font-semibold text-foreground">No services found</p>
                                                <p className="mt-1 text-sm text-muted-foreground">Add a service to get started.</p>
                                                {canWriteServices ? (
                                                    <Button className="mt-4" onClick={openAddService}>
                                                        Add service
                                                    </Button>
                                                ) : null}
                                                {addServiceExceedsTier ? (
                                                    <p className="mx-auto mt-3 max-w-sm text-xs text-amber-800">
                                                        Provider tier allows {provider?.service_tier_max ?? 0} service
                                                        {(provider?.service_tier_max ?? 0) === 1 ? '' : 's'}. New services
                                                        will be tagged “{ADMIN_UNPAID_SERVICE_TAG}”.
                                                    </p>
                                                ) : null}
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                                                {[...services]
                                                    .sort((a, b) => {
                                                        const ar = isRecurringPricingType(a.pricing_type) ? 0 : 1;
                                                        const br = isRecurringPricingType(b.pricing_type) ? 0 : 1;
                                                        return ar - br;
                                                    })
                                                    .map((s) => {
                                                    const serviceTitle = s.serviceName || s.name || 'Service';
                                                    const primaryImage = s.images?.[0]
                                                        ?? (Array.isArray(s.serviceImage) ? s.serviceImage[0] : s.serviceImage ?? undefined)
                                                        ?? s.image
                                                        ?? s.image_url
                                                        ?? undefined;
                                                    const isActive = s.status !== false;
                                                    const isRecurring = isRecurringPricingType(s.pricing_type);

                                                    return (
                                                        <div
                                                            key={s.id}
                                                            className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-all duration-150 hover:bg-muted/30 hover:shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
                                                        >
                                                            <div className="h-40 w-full overflow-hidden bg-muted">
                                                                {primaryImage ? (
                                                                    <StorageImage
                                                                        src={primaryImage}
                                                                        alt={serviceTitle}
                                                                        width={640}
                                                                        height={160}
                                                                        loading="lazy"
                                                                        className="h-40 w-full object-cover"
                                                                    />
                                                                ) : (
                                                                    <div className="flex h-full items-center justify-center">
                                                                        <Briefcase className="h-10 w-10 text-muted-foreground/60" />
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <div className="p-5">
                                                                <div className="mb-3 flex items-start justify-between gap-3">
                                                                    <div className="min-w-0 flex-1">
                                                                        <h3 className="truncate text-lg font-bold text-foreground">
                                                                            {serviceTitle}
                                                                        </h3>
                                                                        <div className="mt-2 flex flex-wrap items-center gap-2">
                                                                            <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold ${
                                                                                isActive
                                                                                    ? 'bg-primary/10 text-primary'
                                                                                    : 'bg-muted text-muted-foreground'
                                                                            }`}>
                                                                                {isActive ? 'Active' : 'Inactive'}
                                                                            </span>
                                                                            {s.feature ? (
                                                                                <span className="inline-flex items-center rounded-md bg-chart-4/15 px-2.5 py-1 text-xs font-semibold text-chart-4">
                                                                                    Featured
                                                                                </span>
                                                                            ) : null}
                                                                            {isRecurring ? (
                                                                                <span className="inline-flex items-center rounded-md bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-800">
                                                                                    Recurring{s.billing_interval ? ` · ${billingIntervalLabel(s.billing_interval)}` : ''}
                                                                                </span>
                                                                            ) : null}
                                                                            {s.isArchived ? (
                                                                                <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                                                                                    Archived
                                                                                </span>
                                                                            ) : null}
                                                                            {isAdminUnpaidService(s.description) ? (
                                                                                <span
                                                                                    className="inline-flex items-center rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900"
                                                                                    title={ADMIN_UNPAID_SERVICE_TAG}
                                                                                >
                                                                                    {ADMIN_UNPAID_SERVICE_TAG}
                                                                                </span>
                                                                            ) : null}
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex shrink-0 gap-1">
                                                                        {canWriteServices ? (
                                                                            <>
                                                                                <Button
                                                                                    size="icon"
                                                                                    variant="ghost"
                                                                                    className="h-9 w-9 text-muted-foreground hover:text-foreground"
                                                                                    aria-label="Edit service"
                                                                                    title="Edit service"
                                                                                    onClick={() => openEditService(s.id)}
                                                                                >
                                                                                    <Pencil className="h-4 w-4" />
                                                                                </Button>
                                                                                {!s.isArchived ? (
                                                                                    <Button
                                                                                        size="icon"
                                                                                        variant="ghost"
                                                                                        className="h-9 w-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                                        aria-label="Archive service"
                                                                                        title="Archive service"
                                                                                        onClick={() => setDeleteId(s.id)}
                                                                                    >
                                                                                        <Trash2 className="h-4 w-4" />
                                                                                    </Button>
                                                                                ) : (
                                                                                    <Button
                                                                                        size="icon"
                                                                                        variant="ghost"
                                                                                        className="h-9 w-9 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                                                                                        aria-label="Unarchive service"
                                                                                        title="Unarchive service"
                                                                                        disabled={unarchivingId === s.id}
                                                                                        onClick={() => void handleUnarchiveService(s.id)}
                                                                                    >
                                                                                        <ArchiveRestore className="h-4 w-4" />
                                                                                    </Button>
                                                                                )}
                                                                            </>
                                                                        ) : null}
                                                                    </div>
                                                                </div>
                                                                {stripAdminUnpaidServiceTag(s.description) ? (
                                                                    <p className="line-clamp-2 text-sm text-muted-foreground">
                                                                        {stripAdminUnpaidServiceTag(s.description)}
                                                                    </p>
                                                                ) : null}
                                                                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        {s.price ? (
                                                                            <span className="text-base font-bold tabular-nums text-foreground">
                                                                                {s.price}
                                                                            </span>
                                                                        ) : null}
                                                                        {s.discount ? (
                                                                            <span className="inline-flex items-center rounded-md bg-chart-3/15 px-2 py-0.5 text-xs font-semibold text-chart-3">
                                                                                {s.discount}% off
                                                                            </span>
                                                                        ) : null}
                                                                    </div>
                                                                    {s.duration ? (
                                                                        <span className="text-xs font-medium text-muted-foreground">
                                                                            {s.duration}
                                                                        </span>
                                                                    ) : null}
                                                                </div>
                                                                {s.images && s.images.length > 1 ? (
                                                                    <div className="mt-3 flex gap-2">
                                                                        {s.images.slice(1, 5).map((img, idx) => (
                                                                            <StorageImage
                                                                                key={idx}
                                                                                src={img}
                                                                                alt={`${serviceTitle} ${idx + 2}`}
                                                                                width={40}
                                                                                height={40}
                                                                                loading="lazy"
                                                                                className="h-10 w-10 rounded-md object-cover shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
                                                                            />
                                                                        ))}
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </section>
                                    )}

                                    {/* Documents Tab */}
                                    {activeTab === 'history' && (
                                        <ProviderServiceHistory
                                            providerId={id}
                                            canWriteServices={canWriteServices}
                                            onAddService={canWriteServices ? openAddServiceFromHistory : undefined}
                                        />
                                    )}

                                    {activeTab === 'reminders' && (
                                        <CycleRemindersBoard
                                            providerId={id}
                                            onComposeNotification={
                                                canWriteNotifications
                                                    ? ({ draft, route }) => {
                                                          setNotifyDraft(draft);
                                                          setNotifyRoute(route);
                                                          setNotifyMessage(null);
                                                          setActiveTab('notifications');
                                                      }
                                                    : undefined
                                            }
                                        />
                                    )}

                                    {activeTab === 'documents' && (
                                    <section className="space-y-8">
                                        <ProviderDocumentRequests providerId={id} />
                                        <ProviderSharedDocuments providerId={id} />
                                        <ProviderVerificationUpload
                                            providerId={id}
                                            providerUserId={provider?.user_id}
                                            onPreview={(url) => setSelectedDocument(url)}
                                        />
                                    </section>
                                    )}

                                    {activeTab === 'bank' && (
                                        <ProviderBankInfo providerId={id} canEdit={canEditBank} />
                                    )}

                                    {/* Withdrawals Tab */}
                                    {activeTab === 'withdrawals' && canFinanceRead && (
                                    <section>
                                        <h2 className="text-2xl font-semibold mb-4">Withdrawal History</h2>
                                        {providerWithdrawals.length === 0 ? (
                                            <div className="bg-white rounded-lg shadow p-6 text-gray-500">No withdrawal requests.</div>
                                        ) : (
                                            <div className="bg-white rounded-lg shadow overflow-hidden">
                                                <table className="w-full">
                                                    <thead className="bg-gray-50 border-b">
                                                        <tr>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Date</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Amount</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Status</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Note</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Payment Date</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y">
                                                        {providerWithdrawals.map((withdrawal) => (
                                                            <tr key={withdrawal.id} className="hover:bg-gray-50">
                                                                <td className="px-6 py-4 text-sm text-gray-900">
                                                                    {withdrawal.createdDate ? new Date(withdrawal.createdDate).toLocaleDateString() : '—'}
                                                                </td>
                                                                <td className="px-6 py-4 text-sm font-semibold text-gray-900">
                                                                    ETB {typeof withdrawal.amount === 'string' ? parseFloat(withdrawal.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : withdrawal.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                </td>
                                                                <td className="px-6 py-4">
                                                                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                                                        withdrawal.paymentStatus === 'approved' || withdrawal.paymentStatus === 'completed'
                                                                            ? 'bg-emerald-100 text-emerald-700'
                                                                            : withdrawal.paymentStatus === 'rejected'
                                                                            ? 'bg-red-100 text-red-700'
                                                                            : 'bg-amber-100 text-amber-700'
                                                                    }`}>
                                                                        {withdrawal.paymentStatus}
                                                                    </span>
                                                                </td>
                                                                <td className="px-6 py-4 text-sm text-gray-600">{withdrawal.note || '—'}</td>
                                                                <td className="px-6 py-4 text-sm text-gray-600">
                                                                    {withdrawal.paymentDate ? new Date(withdrawal.paymentDate).toLocaleDateString() : '—'}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </section>
                                    )}

                                    {activeTab === 'wallet' && canFinanceRead && (
                                        <ProviderWalletHistory
                                            providerId={id}
                                            fallbackWalletAmount={Number.isFinite(walletBalance) ? walletBalance : 0}
                                        />
                                    )}

                                    {/* Handyman Tab */}
                                    {activeTab === 'handyman' && (
                                    <section>
                                        <div className="mb-4 flex items-center justify-between">
                                            <h2 className="text-2xl font-semibold">Handyman</h2>
                                        </div>
                                        {providerHandymen.length === 0 ? (
                                            <div className="bg-white rounded-lg shadow p-6 text-gray-500">No handymen assigned to this provider.</div>
                                        ) : (
                                            <div className="bg-white rounded-lg shadow overflow-hidden">
                                                <table className="w-full">
                                                    <thead className="bg-gray-50 border-b">
                                                        <tr>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Name</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Email</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Phone</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Category</th>
                                                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Status</th>
                                                            <th className="px-6 py-3 text-right text-xs font-semibold text-gray-600 uppercase">Actions</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y">
                                                        {providerHandymen.map((handyman) => (
                                                            <tr key={handyman.id} className="hover:bg-gray-50">
                                                                <td className="px-6 py-4">
                                                                    <div className="flex items-center gap-2">
                                                                        {getDisplayImageUrl(handyman.profileImage) ? (
                                                                            <StorageImage src={getDisplayImageUrl(handyman.profileImage)!} alt={`${handyman.firstName} ${handyman.lastName}`} width={32} height={32} loading="lazy" className="w-8 h-8 rounded-full object-cover" />
                                                                        ) : (
                                                                            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center">
                                                                                <Wrench className="h-4 w-4 text-indigo-600" />
                                                                            </div>
                                                                        )}
                                                                        <span className="text-sm font-medium text-gray-900">
                                                                            {[handyman.firstName, handyman.lastName].filter(Boolean).join(' ') || 'N/A'}
                                                                        </span>
                                                                    </div>
                                                                </td>
                                                                <td className="px-6 py-4 text-sm text-gray-600">{handyman.email || '—'}</td>
                                                                <td className="px-6 py-4 text-sm text-gray-600">
                                                                    {formatDisplayPhone(handyman.phoneNumber) || '—'}
                                                                </td>
                                                                <td className="px-6 py-4 text-sm text-gray-600">
                                                                    {handyman.categoryId
                                                                        ? categoryNameById(handyman.categoryId)
                                                                        : handyman.category || '—'}
                                                                </td>
                                                                <td className="px-6 py-4">
                                                                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                                                        handyman.active && handyman.isActive
                                                                            ? 'bg-emerald-100 text-emerald-700'
                                                                            : 'bg-gray-100 text-gray-700'
                                                                    }`}>
                                                                        {handyman.active && handyman.isActive ? 'Active' : 'Inactive'}
                                                                    </span>
                                                                </td>
                                                                <td className="px-6 py-4 text-right">
                                                                    <div className="flex items-center justify-end gap-2">
                                                                        <Button
                                                                            size="sm"
                                                                            variant="outline"
                                                                            onClick={() => {
                                                                                setEditingHandyman(handyman);
                                                                                const resolvedCategoryId =
                                                                                    handyman.categoryId ||
                                                                                    categories.find(
                                                                                        (cat) =>
                                                                                            cat.categoryName === handyman.category
                                                                                    )?.id ||
                                                                                    '';
                                                                                const resolvedSubCategoryId =
                                                                                    handyman.subCategoryId ||
                                                                                    subCategories.find(
                                                                                        (sub) =>
                                                                                            sub.subCategoryName === handyman.subCategory &&
                                                                                            (!resolvedCategoryId ||
                                                                                                sub.categoryId === resolvedCategoryId)
                                                                                    )?.id ||
                                                                                    '';
                                                                                setHandymanForm({
                                                                                    firstName: handyman.firstName || '',
                                                                                    lastName: handyman.lastName || '',
                                                                                    email: handyman.email || '',
                                                                                    phoneNumber: handyman.phoneNumber || '',
                                                                                    userName: handyman.userName || '',
                                                                                    userType: handyman.userType || '',
                                                                                    categoryId: resolvedCategoryId,
                                                                                    subCategoryId: resolvedSubCategoryId,
                                                                                    address: handyman.address || '',
                                                                                    countryCode: handyman.countryCode || '',
                                                                                    active: handyman.active ?? true,
                                                                                    isActive: handyman.isActive ?? true,
                                                                                });
                                                                            }}
                                                                        >
                                                                            <Pencil className="h-4 w-4" />
                                                                        </Button>
                                                                        <Button
                                                                            size="sm"
                                                                            variant="outline"
                                                                            className="text-red-600 border-red-300 hover:bg-red-50"
                                                                            onClick={() => setDeletingHandymanId(handyman.id)}
                                                                        >
                                                                            <Trash2 className="h-4 w-4" />
                                                                        </Button>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </section>
                                    )}

                                    {activeTab === 'notifications' && canWriteNotifications && (
                                    <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                                        <h2 className="mb-4 text-2xl font-semibold">Send notification</h2>
                                        {notifyStatusLoading ? (
                                            <div className="mb-3 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
                                                Checking push/SMS readiness…
                                            </div>
                                        ) : null}
                                        {(notifyNeedsPush && !providerHasPushToken) || (notifyNeedsSms && !providerHasSmsRecipient) ? (
                                            <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                                {!providerHasPushToken && notifyNeedsPush
                                                    ? `Push unavailable: no FCM token registered.${notifyStatus?.reason ? ` (${notifyStatus.reason})` : ''}`
                                                    : null}
                                                {!providerHasPushToken && notifyNeedsPush && !providerHasSmsRecipient && notifyNeedsSms ? ' ' : null}
                                                {!providerHasSmsRecipient && notifyNeedsSms
                                                    ? `SMS unavailable: no resolvable phone. API response: ${JSON.stringify(notifyStatus ?? 'no response')}`
                                                    : null}
                                            </div>
                                        ) : null}
                                        <AdminNotifyComposer
                                            value={notifyDraft}
                                            onChange={setNotifyDraft}
                                            disabled={notifySending}
                                            showRoute
                                            route={notifyRoute}
                                            onRouteChange={setNotifyRoute}
                                        />
                                        <div className="mt-4 flex items-center gap-3">
                                            <button
                                                type="button"
                                                onClick={() => void handleSendProviderNotification()}
                                                disabled={
                                                    notifySending
                                                    || !notifyDraft.title.trim()
                                                    || !notifyDraft.body.trim()
                                                    || cannotDeliverSelectedChannel
                                                }
                                                className="inline-flex h-10 items-center rounded-md bg-accent-primary px-4 text-sm font-medium text-text-inverse transition-all duration-150 hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                                            >
                                                {notifySending ? 'Sending…' : 'Send notification'}
                                            </button>
                                            {notifyMessage ? (
                                                <p className="text-sm text-gray-600">{notifyMessage}</p>
                                            ) : null}
                                        </div>
                                    </section>
                                    )}
                            {/* Edit dialog */}
                            {canWriteProviders ? (
                            <Dialog open={open} onClose={() => { setOpen(false); setSaveError(null); }}>
                                <DialogHeader>
                                    <DialogTitle>Edit Provider</DialogTitle>
                                </DialogHeader>
                                {saveError && (
                                    <p className="mb-2 text-sm text-destructive">{saveError}</p>
                                )}
                                <div className="grid gap-4">
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="name">Name</Label>
                                        <Input id="name" name="name" value={form.name} onChange={onChange} placeholder="Provider name" />
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="phone">Phone</Label>
                                        <Input id="phone" name="phone" value={form.phone} onChange={onChange} placeholder="Phone number" />
                                    </div>
                                    <ProviderAddressPicker
                                        id="address"
                                        value={{
                                            address: form.address,
                                            latitude: form.latitude,
                                            longitude: form.longitude,
                                        }}
                                        onChange={(next) =>
                                            setForm((f) => ({
                                                ...f,
                                                address: next.address,
                                                latitude: next.latitude,
                                                longitude: next.longitude,
                                            }))
                                        }
                                    />
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="banner">Banner URL</Label>
                                        <Input id="banner" name="banner" value={form.banner} onChange={onChange} placeholder="https://..." />
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="avatar">Profile Image URL</Label>
                                        <Input id="avatar" name="avatar" value={form.avatar} onChange={onChange} placeholder="https://..." />
                                    </div>
                                    <DialogDescription>
                                        Tip: You can paste an image URL now. File uploads can be added next (Supabase Storage or direct URL).
                                    </DialogDescription>
                                </div>
                                <DialogFooter>
                                    <Button variant="ghost" onClick={() => { setOpen(false); setSaveError(null); }} disabled={saveLoading}>Cancel</Button>
                                    <Button onClick={onSave} disabled={saveLoading}>{saveLoading ? 'Saving…' : 'Save changes'}</Button>
                                </DialogFooter>
                            </Dialog>
                            ) : null}

                            {/* Add Service dialog */}
                            <Dialog
                                open={addOpen}
                                onClose={() => dispatch(closeAddServiceModal())}
                                className="flex h-[min(440px,65vh)] max-w-2xl flex-col overflow-hidden p-0"
                            >
                                <DialogHeader className="mb-0 shrink-0 border-b border-subtle px-6 py-4">
                                    <DialogTitle>Add Service</DialogTitle>
                                    {addServiceExceedsTier ? (
                                        <DialogDescription className="text-amber-800">
                                            Provider paid tier allows {provider?.service_tier_max ?? 0} service
                                            {(provider?.service_tier_max ?? 0) === 1 ? '' : 's'} ({activeServiceCount} active).
                                            This service will be tagged “{ADMIN_UNPAID_SERVICE_TAG}”.
                                        </DialogDescription>
                                    ) : null}
                                </DialogHeader>
                                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                                <div className="grid gap-4">
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="svc-name">Service Name <span className="text-red-600">*</span></Label>
                                        <Input id="svc-name" name="name" value={serviceForm.name} onChange={onServiceChange} placeholder="e.g. Home Cleaning" required />
                                    </div>
                                    <ProviderAddressPicker
                                        id="svc-address"
                                        label="Service address"
                                        required
                                        value={{
                                            address: serviceForm.address,
                                            latitude: serviceForm.latitude,
                                            longitude: serviceForm.longitude,
                                        }}
                                        onChange={(next) => {
                                            setServiceSubmitError(null);
                                            setServiceForm((f) => ({
                                                ...f,
                                                address: next.address,
                                                latitude: next.latitude,
                                                longitude: next.longitude,
                                            }));
                                        }}
                                    />
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="svc-image">Images <span className="text-red-600">*</span></Label>
                                        <input id="svc-image" aria-label="Upload service images" type="file" accept="image/*" multiple required onChange={(e) => onAddImageFiles(e.target.files)} className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-md file:border file:border-gray-200 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-50" />
                                        {addImages.length > 0 && (
                                            <div className="mt-2 text-xs text-gray-600 break-all">{addImages.length} image(s) selected</div>
                                        )}
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="svc-video">Video (optional)</Label>
                                        <input id="svc-video" aria-label="Upload service video" type="file" accept="video/*" onChange={(e) => onAddVideoFile(e.target.files)} className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-md file:border file:border-gray-200 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-50" />
                                        {addVideo && <div className="mt-2 text-xs text-gray-600 break-all">Selected: {addVideo.name}</div>}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="svc-category-id">Category</Label>
                                            <select
                                                id="svc-category-id"
                                                name="categoryId"
                                                value={serviceForm.categoryId}
                                                onChange={(e) => {
                                                    const nextCategoryId = e.target.value;
                                                    setServiceForm((f) => ({
                                                        ...f,
                                                        categoryId: nextCategoryId,
                                                        subCategoryId: '',
                                                    }));
                                                }}
                                                className={selectClassName}
                                            >
                                                <option value="">Select a category</option>
                                                {categories.map((cat) => (
                                                    <option key={cat.id} value={cat.id}>
                                                        {cat.categoryName}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="svc-subcategory-id">Subcategory</Label>
                                            <select
                                                id="svc-subcategory-id"
                                                name="subCategoryId"
                                                value={serviceForm.subCategoryId}
                                                onChange={onServiceChange}
                                                disabled={!serviceForm.categoryId}
                                                className={selectClassName}
                                            >
                                                <option value="">
                                                    {serviceForm.categoryId ? 'Select a subcategory' : 'Select a category first'}
                                                </option>
                                                {filteredSubCategoriesForService.map((sub) => (
                                                    <option key={sub.id} value={sub.id}>
                                                        {sub.subCategoryName}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="svc-price">Price</Label>
                                        <Input id="svc-price" name="price" value={serviceForm.price} onChange={onServiceChange} placeholder="$100" />
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="svc-discount">Discount (%) (optional)</Label>
                                        <Input
                                            id="svc-discount"
                                            name="discount"
                                            type="text"
                                            inputMode="decimal"
                                            value={serviceForm.discount}
                                            onChange={onServiceChange}
                                            placeholder="e.g. 10"
                                            aria-invalid={serviceDiscountError ? true : undefined}
                                            className={serviceDiscountError ? 'border-red-500 focus:ring-red-200' : undefined}
                                        />
                                        {serviceDiscountError ? (
                                            <p className="text-xs text-red-600">{serviceDiscountError}</p>
                                        ) : (
                                            <p className="text-xs text-gray-500">Enter a percentage from 0 to 99.99.</p>
                                        )}
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="svc-desc">Description <span className="text-red-600">*</span></Label>
                                        <textarea id="svc-desc" name="description" value={serviceForm.description} onChange={onServiceChange} required className="min-h-22.5 rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200" placeholder="Short description" />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="svc-duration">Duration</Label>
                                            <Input id="svc-duration" name="duration" value={serviceForm.duration} onChange={onServiceChange} placeholder="e.g. 2h" />
                                        </div>
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="svc-type">Type</Label>
                                            <select id="svc-type" name="type" value={serviceForm.type} onChange={onServiceChange} className={selectClassName}>
                                                <option value="fixed">Fixed</option>
                                                <option value="flexible">Flexible</option>
                                            </select>
                                        </div>
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="svc-mode">Location Mode</Label>
                                            <select id="svc-mode" aria-label="Service location mode" name="serviceLocationMode" value={serviceForm.serviceLocationMode} onChange={onServiceChange} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200">
                                                <option value="onsite">Onsite</option>
                                                <option value="remote">Remote</option>
                                                <option value="hybrid">Hybrid</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                        {recurringSettings.enabled ? (
                                            <label className="flex items-center gap-2 text-sm text-gray-700">
                                                <input
                                                    type="checkbox"
                                                    name="isRecurring"
                                                    checked={serviceForm.isRecurring}
                                                    onChange={(e) =>
                                                        setServiceForm((f) => ({
                                                            ...f,
                                                            isRecurring: e.target.checked,
                                                            prePayment: e.target.checked ? false : f.prePayment,
                                                        }))
                                                    }
                                                    className="h-4 w-4"
                                                />
                                                Recurring
                                            </label>
                                        ) : null}
                                        {!serviceForm.isRecurring ? (
                                            <label className="flex items-center gap-2 text-sm text-gray-700">
                                                <input type="checkbox" name="prePayment" checked={serviceForm.prePayment} onChange={onServiceChange} className="h-4 w-4" />
                                                Pre-payment
                                            </label>
                                        ) : null}
                                        <label className="flex items-center gap-2 text-sm text-gray-700">
                                            <input type="checkbox" name="feature" checked={serviceForm.feature} onChange={onServiceChange} className="h-4 w-4" />
                                            Featured
                                        </label>
                                        <label className="flex items-center gap-2 text-sm text-gray-700">
                                            <input type="checkbox" name="status" checked={serviceForm.status} onChange={onServiceChange} className="h-4 w-4" />
                                            Status
                                        </label>
                                        <label className="flex items-center gap-2 text-sm text-gray-700">
                                            <input type="checkbox" name="active" checked={serviceForm.active} onChange={onServiceChange} className="h-4 w-4" />
                                            Active
                                        </label>
                                    </div>
                                    {serviceForm.isRecurring ? (
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="svc-billing-interval">Billing cycle</Label>
                                            <select
                                                id="svc-billing-interval"
                                                value={serviceForm.billingInterval}
                                                onChange={(e) =>
                                                    setServiceForm((f) => ({
                                                        ...f,
                                                        billingInterval: normalizeBillingInterval(
                                                            e.target.value,
                                                            recurringSettings.available_cycles,
                                                        ),
                                                    }))
                                                }
                                                className={selectClassName}
                                            >
                                                {recurringSettings.available_cycles.map((cycle) => (
                                                    <option key={cycle} value={cycle}>
                                                        {billingIntervalLabel(cycle)}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    ) : (
                                        <div className="grid gap-1.5 max-w-xs">
                                            <Label htmlFor="svc-prepay-percent">Pre-payment %</Label>
                                            <Input
                                                id="svc-prepay-percent"
                                                type="number"
                                                min={10}
                                                max={100}
                                                value={serviceForm.prePaymentPercent}
                                                onChange={(e) =>
                                                    setServiceForm((f) => ({ ...f, prePaymentPercent: e.target.value }))
                                                }
                                            />
                                        </div>
                                    )}
                                    {serviceSubmitError && !addError && (
                                        <div className="text-sm text-red-600">{serviceSubmitError}</div>
                                    )}
                                    {addError && <div className="text-sm text-red-600">{addError}</div>}
                                </div>
                                </div>
                                <DialogFooter className="mt-0 shrink-0 border-t border-subtle px-6 py-4">
                                    <Button variant="ghost" onClick={() => dispatch(closeAddServiceModal())}>Cancel</Button>
                                    <Button onClick={onCreateService} disabled={addLoading || Boolean(serviceDiscountError)}>
                                        {addLoading ? 'Creating…' : 'Create'}
                                    </Button>
                                </DialogFooter>
                            </Dialog>

                            {/* Global Edit Service modal */}
                            <EditServiceModal />

                            {/* Archive confirmation dialog */}
                            <Dialog open={!!deleteId} onClose={() => setDeleteId(null)}>
                                <DialogHeader>
                                    <DialogTitle>Archive service?</DialogTitle>
                                    <DialogDescription>
                                        The service will be hidden from lists but kept for booking history. This is not a permanent delete.
                                    </DialogDescription>
                                </DialogHeader>
                                {deleteError && (
                                    <div className="text-sm text-red-600">{String(deleteError)}</div>
                                )}
                                <DialogFooter>
                                    <Button variant="ghost" onClick={() => setDeleteId(null)} disabled={deleteLoading}>Cancel</Button>
                                    <Button
                                        variant="outline"
                                        className="text-red-600 border-red-300 hover:bg-red-50"
                                        onClick={confirmDelete}
                                        disabled={deleteLoading}
                                    >
                                        {deleteLoading ? 'Archiving…' : 'Archive'}
                                    </Button>
                                </DialogFooter>
                            </Dialog>

                            {/* Document Image Modal */}
                            {selectedDocument && (
                                <Dialog
                                    open={!!selectedDocument}
                                    onClose={() => setSelectedDocument(null)}
                                    className="max-w-4xl"
                                    scrollable
                                >
                                    <DialogHeader className="border-b border-border px-4 py-3">
                                        <DialogTitle>Document preview</DialogTitle>
                                    </DialogHeader>
                                    <div className="overflow-auto p-4">
                                        {isBrowserInlineImage(selectedDocument) ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                                src={selectedDocument}
                                                alt="Document"
                                                className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg object-contain"
                                            />
                                        ) : (
                                            <div className="rounded-lg border border-border bg-muted/40 p-6 text-center">
                                                <p className="text-sm text-text-secondary">
                                                    This file format can’t be previewed in the browser.
                                                </p>
                                                <a
                                                    href={selectedDocument}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="mt-3 inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline"
                                                >
                                                    Open original file
                                                </a>
                                            </div>
                                        )}
                                    </div>
                                    <DialogFooter className="border-t border-border px-4 py-3">
                                        <a
                                            href={selectedDocument}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                                        >
                                            Open original
                                        </a>
                                        <Button onClick={() => setSelectedDocument(null)}>Close</Button>
                                    </DialogFooter>
                                </Dialog>
                            )}

                            {/* Edit Handyman Modal */}
                            {editingHandyman && (
                                <Dialog open={!!editingHandyman} onClose={() => setEditingHandyman(null)}>
                                    <DialogHeader>
                                        <DialogTitle>Edit Handyman</DialogTitle>
                                    </DialogHeader>
                                    <div className="grid gap-4 p-4">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <Label htmlFor="hm-firstName">First Name</Label>
                                                <Input 
                                                    id="hm-firstName" 
                                                    value={handymanForm.firstName} 
                                                    onChange={(e) => setHandymanForm({ ...handymanForm, firstName: e.target.value })} 
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="hm-lastName">Last Name</Label>
                                                <Input 
                                                    id="hm-lastName" 
                                                    value={handymanForm.lastName} 
                                                    onChange={(e) => setHandymanForm({ ...handymanForm, lastName: e.target.value })} 
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <Label htmlFor="hm-email">Email</Label>
                                            <Input 
                                                id="hm-email" 
                                                type="email"
                                                value={handymanForm.email} 
                                                onChange={(e) => setHandymanForm({ ...handymanForm, email: e.target.value })} 
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <Label htmlFor="hm-countryCode">Country Code</Label>
                                                <Input 
                                                    id="hm-countryCode" 
                                                    value={handymanForm.countryCode} 
                                                    onChange={(e) => setHandymanForm({ ...handymanForm, countryCode: e.target.value })} 
                                                    placeholder="+251"
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="hm-phoneNumber">Phone Number</Label>
                                                <Input 
                                                    id="hm-phoneNumber" 
                                                    value={handymanForm.phoneNumber} 
                                                    onChange={(e) => setHandymanForm({ ...handymanForm, phoneNumber: e.target.value })} 
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <Label htmlFor="hm-userName">Username</Label>
                                            <Input 
                                                id="hm-userName" 
                                                value={handymanForm.userName} 
                                                onChange={(e) => setHandymanForm({ ...handymanForm, userName: e.target.value })} 
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <Label htmlFor="hm-category-id">Category</Label>
                                                <select
                                                    id="hm-category-id"
                                                    value={handymanForm.categoryId}
                                                    onChange={(e) => {
                                                        const nextCategoryId = e.target.value;
                                                        setHandymanForm({
                                                            ...handymanForm,
                                                            categoryId: nextCategoryId,
                                                            subCategoryId: '',
                                                        });
                                                    }}
                                                    className={selectClassName}
                                                >
                                                    <option value="">Select a category</option>
                                                    {categories.map((cat) => (
                                                        <option key={cat.id} value={cat.id}>
                                                            {cat.categoryName}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <Label htmlFor="hm-subcategory-id">Subcategory</Label>
                                                <select
                                                    id="hm-subcategory-id"
                                                    value={handymanForm.subCategoryId}
                                                    onChange={(e) =>
                                                        setHandymanForm({
                                                            ...handymanForm,
                                                            subCategoryId: e.target.value,
                                                        })
                                                    }
                                                    disabled={!handymanForm.categoryId}
                                                    className={selectClassName}
                                                >
                                                    <option value="">
                                                        {handymanForm.categoryId ? 'Select a subcategory' : 'Select a category first'}
                                                    </option>
                                                    {filteredSubCategoriesForHandyman.map((sub) => (
                                                        <option key={sub.id} value={sub.id}>
                                                            {sub.subCategoryName}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                        <div>
                                            <Label htmlFor="hm-address">Address</Label>
                                            <Input 
                                                id="hm-address" 
                                                value={handymanForm.address} 
                                                onChange={(e) => setHandymanForm({ ...handymanForm, address: e.target.value })} 
                                            />
                                        </div>
                                        <div className="flex gap-4">
                                            <label className="flex items-center gap-2">
                                                <input 
                                                    type="checkbox" 
                                                    checked={handymanForm.active} 
                                                    onChange={(e) => setHandymanForm({ ...handymanForm, active: e.target.checked })} 
                                                />
                                                <span className="text-sm">Active</span>
                                            </label>
                                            <label className="flex items-center gap-2">
                                                <input 
                                                    type="checkbox" 
                                                    checked={handymanForm.isActive} 
                                                    onChange={(e) => setHandymanForm({ ...handymanForm, isActive: e.target.checked })} 
                                                />
                                                <span className="text-sm">Is Active</span>
                                            </label>
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button variant="ghost" onClick={() => setEditingHandyman(null)}>Cancel</Button>
                                        <Button onClick={async () => {
                                            if (!handymanForm.categoryId || !handymanForm.subCategoryId) {
                                                showAlert('Please select a category and subcategory');
                                                return;
                                            }
                                            try {
                                                await dispatch(updateHandyman({
                                                    id: editingHandyman.id,
                                                    ...handymanForm,
                                                })).unwrap();
                                                await dispatch(fetchHandymen());
                                                setEditingHandyman(null);
                                            } catch (e) {
                                                console.error('Update handyman failed', e);
                                            }
                                        }}>Save Changes</Button>
                                    </DialogFooter>
                                </Dialog>
                            )}

                            {/* Delete Handyman Confirmation */}
                            <Dialog open={!!deletingHandymanId} onClose={() => setDeletingHandymanId(null)}>
                                <DialogHeader>
                                    <DialogTitle>Delete Handyman?</DialogTitle>
                                    <DialogDescription>
                                        This action cannot be undone. This will permanently delete the handyman.
                                    </DialogDescription>
                                </DialogHeader>
                                <DialogFooter>
                                    <Button variant="ghost" onClick={() => setDeletingHandymanId(null)}>Cancel</Button>
                                    <Button
                                        variant="outline"
                                        className="text-red-600 border-red-300 hover:bg-red-50"
                                        onClick={async () => {
                                            if (!deletingHandymanId) return;
                                            try {
                                                await dispatch(deleteHandyman(deletingHandymanId)).unwrap();
                                                await dispatch(fetchHandymen());
                                                setDeletingHandymanId(null);
                                            } catch (e) {
                                                console.error('Delete handyman failed', e);
                                            }
                                        }}
                                    >
                                        Delete
                                    </Button>
                                </DialogFooter>
                            </Dialog>
                            {provider && (
                                <ActivationPaymentModal
                                    open={activationModalOpen}
                                    onClose={() => setActivationModalOpen(false)}
                                    providerId={provider.id}
                                    providerName={displayName}
                                />
                            )}
                        </div>
                    )}
                    {customAlertDialog}
        </>
    );
}
