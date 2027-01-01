import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import { logClientAdminActivity } from "@/lib/record-admin-activity";
import { buildChangeMetadata } from "@/lib/activity-log-changes";
import { adminFetch } from '@/lib/admin-api';
import { normalizeServiceImageUrls, toServiceImageItems } from '@/lib/media-url';

export interface Provider {
    id: string;
    user_id?: string;
    userId?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    userName?: string;
    phone?: string;
    phoneNumber?: string; // alternative field naming
    bannerImage?: string;
    companyName?: string;
    industry?: string;
    companySize?: string;
    headquarters?: string;
    founded?: string;
    address?: string;
    country?: string;
    countryCode?: string;
    country_code?: string;
    currency?: string;
    location?: Record<string, unknown> | null;
    profileBio?: string;
    slug?: string;
    userType?: string;
    walletAmount?: string;
    active?: boolean;
    fcmToken?: string;
    professionId?: string;
    categoryId?: string;
    socialLinks?: Record<string, unknown> | null;
    createdAt?: string;
    updateAt?: string;
    updatedAt?: string;
    password?: string;
    profileImage?: string; // camelCase variant
    profile_image?: string; // snake_case variant
    avatar_url?: string; // common alternative
    banner?: string | null;
    activation_paid?: boolean;
    activationPaid?: boolean;
    activation_paid_at?: string | null;
    activationPaidAt?: string | null;
    activation_tx_ref?: string | null;
    activationTxRef?: string | null;
    service_tier_max?: number;
    serviceTierMax?: number;
    service_tier_paid_at?: string | null;
    serviceTierPaidAt?: string | null;
    service_tier_tx_ref?: string | null;
    serviceTierTxRef?: string | null;
    verified_subcategory_ids?: string[];
    verifiedSubcategoryIds?: string[];
    archived_at?: string | null;
    archivedAt?: string | null;
    provider_type?: string | null;
    providerType?: string;
    company_verification_status?: string | null;
    companyVerificationStatus?: string;
    company_license_url?: string | null;
    companyLicenseUrl?: string;
    company_rejection_reason?: string | null;
    companyRejectionReason?: string;
    admin_note?: string | null;
    signupSource?: string | null;
    referred_by?: string | null;
}

export interface ProviderState {
    providers: Provider[];
    loading: boolean;
    error: string | null;
    selected: Provider | null;
    selectedLoading: boolean;
    selectedError: string | null;
    selectedRequestId: string | null;
    services: Service[];
    servicesLoading: boolean;
    servicesError: string | null;
    serviceCounts: Record<string, number>;
}

export interface Service {
    id: string;
    provider_id?: string;
    name?: string; // generic name
    serviceName?: string; // alt field
    image?: string | null; // single image fallback
    image_url?: string | null;
    serviceImage?: string | string[] | null;
    images?: string[]; // list of images (preferred)
    image_urls?: string[]; // alt array
    serviceImages?: string[]; // alt array
    gallery?: string[]; // alt array
    description?: string | null;
    createdAt?: string;
    created_at?: string;
    slug?: string;
    price?: string;
    discount?: string;
    status?: boolean;
    feature?: boolean;
    type?: string;
    prePayment?: boolean;
    prePaymentPercent?: number | null;
    pricing_type?: string;
    billing_interval?: string | null;
    billing_interval_count?: number | null;
    duration?: string;
    isArchived?: boolean;
    categoryId?: string;
    subCategoryId?: string;
    categoryName?: string;
    subCategoryName?: string;
}

const initialState: ProviderState = {
    providers: [],
    loading: false,
    error: null,
    selected: null,
    selectedLoading: false,
    selectedError: null,
    selectedRequestId: null,
    services: [],
    servicesLoading: false,
    servicesError: null,
    serviceCounts: {},
};

function stringValue(...values: unknown[]): string | undefined {
    return values.find((value): value is string => typeof value === 'string');
}

function normalizeProviderApiRow(row: Record<string, unknown>): Provider {
    if (typeof row.id !== 'string' || !row.id) {
        throw new Error('Invalid provider response: missing id');
    }

    const archivedAt = stringValue(row.archivedAt, row.archived_at) ?? null;
    const activationPaid = Boolean(row.activationPaid ?? row.activation_paid);
    const activationPaidAt = stringValue(row.activationPaidAt, row.activation_paid_at) ?? null;
    const activationTxRef = stringValue(row.activationTxRef, row.activation_tx_ref) ?? null;
    const serviceTierMax =
        typeof row.serviceTierMax === "number" ? row.serviceTierMax
        : typeof row.service_tier_max === "number" ? row.service_tier_max
        : undefined;
    const serviceTierPaidAt = stringValue(row.serviceTierPaidAt, row.service_tier_paid_at) ?? null;
    const serviceTierTxRef = stringValue(row.serviceTierTxRef, row.service_tier_tx_ref) ?? null;
    const providerType = stringValue(row.providerType, row.provider_type);
    const userId = stringValue(row.userId, row.user_id);
    const updatedAt = stringValue(row.updatedAt, row.updateAt, row.updated_at);
    const firstName = stringValue(row.firstName, row.first_name);
    const lastName = stringValue(row.lastName, row.last_name);
    const phoneNumber = stringValue(row.phoneNumber, row.phone);
    const countryCode = stringValue(row.countryCode, row.country_code);
    const profileImage = stringValue(row.profileImage, row.profile_image, row.avatar_url);
    const banner = stringValue(row.banner, row.bannerImage);
    const companyVerificationStatus = stringValue(
        row.companyVerificationStatus,
        row.company_verification_status
    );
    const companyLicenseUrl = stringValue(row.companyLicenseUrl, row.company_license_url);
    const companyRejectionReason = stringValue(
        row.companyRejectionReason,
        row.company_rejection_reason
    );
    const verifiedSubcategoryIds = Array.isArray(row.verifiedSubcategoryIds)
        ? row.verifiedSubcategoryIds.filter((value): value is string => typeof value === 'string')
        : Array.isArray(row.verified_subcategory_ids)
            ? row.verified_subcategory_ids.filter((value): value is string => typeof value === 'string')
            : undefined;
    return {
        id: row.id,
        user_id: userId,
        userId,
        name: stringValue(row.name),
        firstName,
        lastName,
        first_name: firstName,
        last_name: lastName,
        email: stringValue(row.email),
        userName: stringValue(row.userName, row.user_name),
        phone: phoneNumber,
        phoneNumber,
        bannerImage: banner,
        companyName: stringValue(row.companyName, row.company_name),
        industry: stringValue(row.industry),
        companySize: stringValue(row.companySize, row.company_size),
        headquarters: stringValue(row.headquarters),
        founded: stringValue(row.founded),
        address: stringValue(row.address),
        country: stringValue(row.country),
        countryCode,
        country_code: countryCode,
        currency: stringValue(row.currency),
        location:
            row.location && typeof row.location === 'object' && !Array.isArray(row.location)
                ? (row.location as Record<string, unknown>)
                : null,
        profileBio: stringValue(row.profileBio, row.profile_bio),
        slug: stringValue(row.slug),
        userType: stringValue(row.userType, row.user_type),
        walletAmount: stringValue(row.walletAmount, row.wallet_amount),
        active: row.active !== false,
        fcmToken: stringValue(row.fcmToken, row.fcm_token),
        professionId: stringValue(row.professionId, row.profession_id),
        categoryId: stringValue(row.categoryId, row.category_id),
        socialLinks:
            row.socialLinks && typeof row.socialLinks === 'object' && !Array.isArray(row.socialLinks)
                ? (row.socialLinks as Record<string, unknown>)
                : null,
        createdAt: stringValue(row.createdAt, row.created_at),
        updateAt: updatedAt,
        updatedAt,
        profileImage,
        profile_image: profileImage,
        avatar_url: profileImage,
        banner,
        activationPaid,
        activation_paid: activationPaid,
        activationPaidAt,
        activation_paid_at: activationPaidAt,
        activationTxRef,
        activation_tx_ref: activationTxRef,
        providerType,
        provider_type: providerType,
        companyVerificationStatus,
        company_verification_status: companyVerificationStatus,
        companyLicenseUrl,
        company_license_url: companyLicenseUrl,
        companyRejectionReason,
        company_rejection_reason: companyRejectionReason,
        serviceTierMax,
        service_tier_max: serviceTierMax,
        serviceTierPaidAt,
        service_tier_paid_at: serviceTierPaidAt,
        serviceTierTxRef,
        service_tier_tx_ref: serviceTierTxRef,
        verifiedSubcategoryIds,
        verified_subcategory_ids: verifiedSubcategoryIds,
        admin_note: stringValue(row.adminNote, row.admin_note),
        signupSource: stringValue(row.signupSource, row.signup_source),
        referred_by: stringValue(row.referredBy, row.referred_by),
        archived_at: archivedAt,
        archivedAt,
    };
}

async function readProviderError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchProviders = createAsyncThunk(
    "provider/fetchProviders",
    async (_, { rejectWithValue }) => {
        const res = await adminFetch("/api/admin/providers?includeArchived=true");
        if (!res.ok) return rejectWithValue(await readProviderError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown>[] };
        return (payload.data ?? []).map(normalizeProviderApiRow);
    }
);

export const fetchProviderById = createAsyncThunk<Provider, string, { rejectValue: string }>(
    "provider/fetchProviderById",
    async (id, { rejectWithValue }) => {
        const res = await adminFetch(`/api/admin/providers/${encodeURIComponent(id)}`, {
            skipErrorBanner: true,
        });
        if (!res.ok) return rejectWithValue(await readProviderError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        if (!payload.data) return rejectWithValue('Provider response did not include provider details');
        return normalizeProviderApiRow(payload.data);
    }
);

type ServiceRow = {
    id: string;
    provider_id?: string;
    name?: string;
    serviceName?: string;
    image?: string | null;
    image_url?: string | null;
    serviceImage?: unknown;
    images?: unknown;
    image_urls?: unknown;
    serviceImages?: unknown;
    gallery?: unknown;
    description?: string | null;
    createdAt?: string;
    created_at?: string;
    slug?: string;
    price?: string;
    discount?: string;
    status?: boolean;
    feature?: boolean;
    type?: string;
    prePayment?: boolean;
    prePaymentPercent?: number | null;
    pricing_type?: string;
    billing_interval?: string | null;
    billing_interval_count?: number | null;
    duration?: string;
    isArchived?: boolean;
    categoryId?: string;
    subCategoryId?: string;
    categoryName?: string;
    subCategoryName?: string;
};

export const normalizeService = (rows: ServiceRow[] | null | undefined): Service[] =>
    (rows ?? []).map((r) => {
        const imagesArr = normalizeServiceImageUrls(
            r.images ??
                r.image_urls ??
                r.serviceImages ??
                r.gallery ??
                r.serviceImage ??
                r.image ??
                r.image_url
        );

        return {
            id: r.id,
            provider_id: r.provider_id,
            name: r.name ?? r.serviceName,
            serviceName: r.serviceName,
            image: imagesArr[0] ?? null,
            image_url: r.image_url ?? null,
            serviceImage: imagesArr,
            images: imagesArr,
            image_urls: r.image_urls as string[] | undefined,
            serviceImages: r.serviceImages as string[] | undefined,
            gallery: r.gallery as string[] | undefined,
            description: r.description ?? null,
            createdAt: r.createdAt ?? r.created_at,
            created_at: r.created_at,
            slug: r.slug,
            price: r.price,
            discount: r.discount,
            status: r.status ?? undefined,
            feature: r.feature,
            type: r.type,
            prePayment: r.prePayment,
            prePaymentPercent: r.prePaymentPercent,
            pricing_type: r.pricing_type,
            billing_interval: r.billing_interval,
            billing_interval_count: r.billing_interval_count,
            duration: r.duration,
            isArchived: r.isArchived === true,
            categoryId: r.categoryId,
            subCategoryId: r.subCategoryId,
            categoryName: r.categoryName,
            subCategoryName: r.subCategoryName,
        };
    });

export const fetchProviderServices = createAsyncThunk<
    Service[],
    { providerId: string; includeArchived?: boolean },
    { rejectValue: string }
>(
    "provider/fetchProviderServices",
    async ({ providerId, includeArchived = false }, { rejectWithValue }) => {
        const qs = new URLSearchParams({
            providerId,
            includeArchived: includeArchived ? "true" : "false",
        });
        const res = await adminFetch(`/api/admin/services?${qs.toString()}`);
        if (!res.ok) return rejectWithValue(await readProviderError(res));
        const payload = (await res.json()) as { data?: ServiceRow[] };
        return normalizeService(payload.data ?? []);
    }
);

export const fetchServiceCountsByProvider = createAsyncThunk<
    Record<string, number>,
    void,
    { rejectValue: string }
>(
    "provider/fetchServiceCountsByProvider",
    async (_, { rejectWithValue }) => {
        const res = await adminFetch("/api/admin/providers/service-counts");
        if (!res.ok) return rejectWithValue(await readProviderError(res));
        return (await res.json()) as Record<string, number>;
    }
);

const PROVIDER_UPDATE_KEYS = new Set([
    "firstName",
    "lastName",
    "phoneNumber",
    "address",
    "location",
    "banner",
    "profileImage",
    "profileBio",
    "companyName",
    "countryCode",
    "admin_note",
]);

function sanitizeProviderUpdates(updates: Partial<Provider>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
        if (PROVIDER_UPDATE_KEYS.has(key) && value !== undefined) {
            out[key] = value;
        }
    }
    return out;
}

export const updateProvider = createAsyncThunk<
    Provider,
    { id: string; updates: Partial<Provider> },
    { rejectValue: string }
>(
    "provider/updateProvider",
    async ({ id, updates }, { rejectWithValue }) => {
        const payload = sanitizeProviderUpdates(updates);
        if (Object.keys(payload).length === 0) {
            return rejectWithValue("No valid fields to update");
        }

        const response = await adminFetch(`/api/admin/providers/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const result = (await response.json()) as {
            error?: string;
            data?: Provider & { created_at?: string };
        };
        if (!response.ok || !result.data) {
            return rejectWithValue(result.error || "Failed to update provider");
        }

        const row = result.data;
        const { created_at, ...rest } = row;
        return { ...rest, createdAt: row.createdAt ?? created_at } as Provider;
    }
);

interface ActivationPaymentResponse {
    status: string;
    mode?: string;
    checkout_url?: string;
    provider_id: string;
    provider_name: string;
    activation_paid_at?: string;
    tx_ref: string;
    fee_amount: string;
    note?: string | null;
    error?: string;
}

export const initiateActivationPayment = createAsyncThunk<
    { checkout_url: string; tx_ref: string },
    { providerId: string; feeAmount: number },
    { rejectValue: string }
>(
    "provider/initiateActivationPayment",
    async ({ providerId, feeAmount }, { rejectWithValue }) => {
        const response = await adminFetch('/api/provider/activate-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ providerId, mode: 'chapa', feeAmount }),
        });
        const payload = (await response.json()) as ActivationPaymentResponse;
        if (!response.ok || payload.status !== 'success' || !payload.checkout_url) {
            return rejectWithValue(payload.error || 'Failed to initialize Chapa checkout');
        }
        return { checkout_url: payload.checkout_url, tx_ref: payload.tx_ref };
    }
);

interface ActivationVerifyResponse {
    status: string;
    already_paid?: boolean;
    chapa_status?: string;
    message?: string;
    provider_id: string;
    activation_paid_at?: string;
    error?: string;
}

export const verifyActivationPayment = createAsyncThunk<
    Provider,
    { providerId: string },
    { rejectValue: string }
>(
    "provider/verifyActivationPayment",
    async ({ providerId }, { rejectWithValue }) => {
        const response = await adminFetch('/api/provider/activate-payment/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ providerId }),
        });
        const payload = (await response.json()) as ActivationVerifyResponse;
        if (!response.ok) {
            return rejectWithValue(payload.error || 'Verification failed');
        }
        if (payload.status === 'pending') {
            return rejectWithValue(payload.message || 'Payment not yet confirmed by Chapa');
        }
        const reload = await adminFetch(`/api/admin/providers/${encodeURIComponent(providerId)}`);
        if (!reload.ok) return rejectWithValue(await readProviderError(reload));
        const body = (await reload.json()) as { data?: Record<string, unknown> };
        if (!body.data) return rejectWithValue("Failed to reload provider");
        return normalizeProviderApiRow(body.data);
    }
);

export const markActivationPaid = createAsyncThunk<
    Provider,
    { providerId: string; feeAmount: number; txRef?: string; note?: string },
    { rejectValue: string }
>(
    "provider/markActivationPaid",
    async ({ providerId, feeAmount, txRef, note }, { rejectWithValue }) => {
        const response = await adminFetch('/api/provider/activate-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ providerId, mode: 'manual', feeAmount, txRef, note }),
        });
        const payload = (await response.json()) as ActivationPaymentResponse;
        if (!response.ok || payload.status !== 'success') {
            return rejectWithValue(payload.error || 'Failed to mark activation as paid');
        }
        const reload = await adminFetch(`/api/admin/providers/${encodeURIComponent(providerId)}`);
        if (!reload.ok) return rejectWithValue(await readProviderError(reload));
        const body = (await reload.json()) as { data?: Record<string, unknown> };
        if (!body.data) return rejectWithValue("Failed to reload provider");
        return normalizeProviderApiRow(body.data);
    }
);

export const archiveProvider = createAsyncThunk<
    { providerId: string; archived_at: string },
    string,
    { rejectValue: string }
>("provider/archiveProvider", async (providerId, { rejectWithValue }) => {
    try {
        const res = await adminFetch(`/api/admin/providers/${encodeURIComponent(providerId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "archive" }),
        });
        const result = (await res.json()) as {
            archived_at?: string | null;
            archivedAt?: string | null;
            error?: string;
        };
        const archivedAt = result.archivedAt ?? result.archived_at;
        if (!res.ok || !archivedAt) {
            return rejectWithValue(result.error || "Failed to archive provider");
        }
        return { providerId, archived_at: archivedAt };
    } catch {
        return rejectWithValue("Network error while archiving provider");
    }
});

export const restoreProvider = createAsyncThunk<
    { providerId: string },
    string,
    { rejectValue: string }
>("provider/restoreProvider", async (providerId, { rejectWithValue }) => {
    try {
        const res = await adminFetch(`/api/admin/providers/${encodeURIComponent(providerId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "restore" }),
        });
        const result = (await res.json()) as { error?: string };
        if (!res.ok) return rejectWithValue(result.error || "Failed to restore provider");
        return { providerId };
    } catch {
        return rejectWithValue("Network error while restoring provider");
    }
});

export const deleteProvider = createAsyncThunk<string, string, { rejectValue: string }>(
    "provider/deleteProvider",
    async (providerId, { rejectWithValue }) => {
        try {
            const res = await adminFetch(`/api/admin/providers/${encodeURIComponent(providerId)}`, {
                method: "DELETE",
            });
            const result = (await res.json()) as { error?: string };
            if (!res.ok) return rejectWithValue(result.error || "Failed to delete provider");
            return providerId;
        } catch {
            return rejectWithValue("Network error while deleting provider");
        }
    }
);

export const createService = createAsyncThunk<
    Service,
    { provider_id: string; values: Partial<Service> },
    { rejectValue: string }
>(
    "provider/createService",
    async ({ provider_id, values }, { rejectWithValue }) => {
        const serviceImage = toServiceImageItems(
            typeof values.serviceImage === "string"
                ? [values.serviceImage]
                : Array.isArray(values.serviceImage)
                  ? values.serviceImage
                  : []
        );
        const res = await adminFetch("/api/admin/services", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                provider_id,
                serviceName: values.serviceName,
                description: values.description,
                price: values.price != null ? Number(values.price) : 0,
                categoryId: (values as { categoryId?: string }).categoryId,
                subCategoryId: (values as { subCategoryId?: string }).subCategoryId,
                serviceImage,
                discount: values.discount,
                status: values.status,
                feature: values.feature,
                type: values.type,
                prePayment: values.prePayment,
                prePaymentPercent: values.prePaymentPercent,
                pricing_type: values.pricing_type,
                billing_interval: values.billing_interval,
                billing_interval_count: values.billing_interval_count,
                duration: values.duration,
                approved: true,
            }),
        });
        if (!res.ok) return rejectWithValue(await readProviderError(res));
        const data = (await res.json()) as ServiceRow;
        const created = normalizeService([data])[0];
        const logged = await logClientAdminActivity({
            action: "create",
            resource_type: "service",
            resource_id: created.id,
            summary: `Created service ${created.serviceName || created.id} for provider ${provider_id}`,
        });
        if (!logged) return rejectWithValue("Service created, but failed to write admin activity log");
        return created;
    }
);

export const updateService = createAsyncThunk<
    Service,
    { id: string; values: Partial<Service> },
    { rejectValue: string }
>(
    "provider/updateService",
    async ({ id, values }, { rejectWithValue }) => {
        const base = { ...values } as Record<string, unknown>;
        if (values.serviceImage != null) {
            base.serviceImage = toServiceImageItems(
                typeof values.serviceImage === "string"
                    ? [values.serviceImage]
                    : normalizeServiceImageUrls(values.serviceImage)
            );
        }
        const res = await adminFetch(`/api/admin/services/${encodeURIComponent(id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(base),
        });
        if (!res.ok) return rejectWithValue(await readProviderError(res));
        const data = (await res.json()) as ServiceRow;
        const updated = normalizeService([data])[0];
        const logged = await logClientAdminActivity({
            action: "update",
            resource_type: "service",
            resource_id: id,
            summary: `Updated service ${updated.serviceName || id}`,
            metadata: buildChangeMetadata({}, updated as unknown as Record<string, unknown>, Object.keys(base)),
        });
        if (!logged) return rejectWithValue("Service updated, but failed to write admin activity log");
        return updated;
    }
);

const providerSlice = createSlice({
    name: "provider",
    initialState,
    reducers: {
        clearSelected(state) {
            state.selected = null;
            state.selectedLoading = false;
            state.selectedError = null;
            state.selectedRequestId = null;
        },
        clearServices(state) {
            state.services = [];
            state.servicesError = null;
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchProviders.pending, (state) => {
                if (state.providers.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchProviders.fulfilled, (state, action) => {
                state.loading = false;
                state.providers = action.payload;
            })
            .addCase(fetchProviders.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })
            .addCase(fetchProviderById.pending, (state, action) => {
                state.selectedLoading = true;
                if (state.selected?.id !== action.meta.arg) state.selected = null;
                state.selectedError = null;
                state.selectedRequestId = action.meta.requestId;
            })
            .addCase(fetchProviderById.fulfilled, (state, action) => {
                if (state.selectedRequestId !== action.meta.requestId) return;
                state.selectedLoading = false;
                state.selected = action.payload;
                state.selectedError = null;
            })
            .addCase(fetchProviderById.rejected, (state, action) => {
                if (state.selectedRequestId !== action.meta.requestId) return;
                state.selectedLoading = false;
                state.selectedError = (action.payload as string) || 'Failed to load provider';
            })
            .addCase(fetchProviderServices.pending, (state) => {
                // Keep existing cards visible while refetching (e.g. show-archived toggle)
                if (state.services.length === 0) state.servicesLoading = true;
                state.servicesError = null;
            })
            .addCase(fetchProviderServices.fulfilled, (state, action: PayloadAction<Service[]>) => {
                state.servicesLoading = false;
                state.services = action.payload;
            })
            .addCase(fetchProviderServices.rejected, (state, action) => {
                state.servicesLoading = false;
                state.servicesError = (action.payload as string) || 'Failed to load services';
            })
            .addCase(fetchServiceCountsByProvider.fulfilled, (state, action: PayloadAction<Record<string, number>>) => {
                state.serviceCounts = action.payload;
            })
            .addCase(updateProvider.fulfilled, (state, action: PayloadAction<Provider>) => {
                state.selected = action.payload;
                const idx = state.providers.findIndex(p => p.id === action.payload.id);
                if (idx !== -1) state.providers[idx] = action.payload;
            })
            .addCase(verifyActivationPayment.fulfilled, (state, action: PayloadAction<Provider>) => {
                state.selected = action.payload;
                const idx = state.providers.findIndex(p => p.id === action.payload.id);
                if (idx !== -1) state.providers[idx] = action.payload;
            })
            .addCase(markActivationPaid.fulfilled, (state, action: PayloadAction<Provider>) => {
                state.selected = action.payload;
                const idx = state.providers.findIndex(p => p.id === action.payload.id);
                if (idx !== -1) state.providers[idx] = action.payload;
            })
            .addCase(createService.fulfilled, (state, action: PayloadAction<Service>) => {
                state.services.push(action.payload);
            })
            .addCase(updateService.fulfilled, (state, action: PayloadAction<Service>) => {
                const i = state.services.findIndex(s => s.id === action.payload.id);
                if (i !== -1) state.services[i] = action.payload;
            })
            .addCase(archiveProvider.fulfilled, (state, action) => {
                const { providerId, archived_at } = action.payload;
                const idx = state.providers.findIndex((p) => p.id === providerId);
                if (idx !== -1) {
                    state.providers[idx] = { ...state.providers[idx], archived_at };
                }
                if (state.selected?.id === providerId) {
                    state.selected = { ...state.selected, archived_at };
                }
            })
            .addCase(restoreProvider.fulfilled, (state, action) => {
                const { providerId } = action.payload;
                const idx = state.providers.findIndex((p) => p.id === providerId);
                if (idx !== -1) {
                    state.providers[idx] = { ...state.providers[idx], archived_at: null };
                }
                if (state.selected?.id === providerId) {
                    state.selected = { ...state.selected, archived_at: null };
                }
            })
            .addCase(deleteProvider.fulfilled, (state, action) => {
                const id = action.payload;
                state.providers = state.providers.filter((p) => p.id !== id);
                state.serviceCounts = { ...state.serviceCounts };
                delete state.serviceCounts[id];
                if (state.selected?.id === id) {
                    state.selected = null;
                }
            });
    },
});

export const { clearSelected, clearServices } = providerSlice.actions;
export default providerSlice.reducer;
