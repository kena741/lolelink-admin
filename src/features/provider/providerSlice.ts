import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import { logClientAdminActivity } from "@/lib/record-admin-activity";
import { buildChangeMetadata } from "@/lib/activity-log-changes";
import { adminFetch } from '@/lib/admin-api';
import { normalizeServiceImageUrls, toServiceImageItems } from '@/lib/media-url';

export interface Provider {
    id: string;
    user_id?: string;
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
    provider_type?: string | null;
    company_verification_status?: string | null;
    company_license_url?: string | null;
    company_rejection_reason?: string | null;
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
}

const initialState: ProviderState = {
    providers: [],
    loading: false,
    error: null,
    selected: null,
    selectedLoading: false,
    services: [],
    servicesLoading: false,
    servicesError: null,
    serviceCounts: {},
};

// Shape returned by Supabase (snake_case) with minimal typing
type ProviderRow = Omit<Provider, 'createdAt'> & { created_at?: string; createdAt?: string };

function normalizeProviderApiRow(row: Record<string, unknown>): Provider {
    const archived_at =
        (typeof row.archived_at === "string" ? row.archived_at : null)
        ?? (typeof row.archivedAt === "string" ? row.archivedAt : null);
    // API returns camelCase; most consumers read snake_case — populate both.
    const activationPaid = Boolean(row.activationPaid ?? row.activation_paid);
    const activationPaidAt =
        typeof row.activationPaidAt === "string" ? row.activationPaidAt
        : typeof row.activation_paid_at === "string" ? row.activation_paid_at
        : null;
    const activationTxRef =
        typeof row.activationTxRef === "string" ? row.activationTxRef
        : typeof row.activation_tx_ref === "string" ? row.activation_tx_ref
        : null;
    const serviceTierMax =
        typeof row.serviceTierMax === "number" ? row.serviceTierMax
        : typeof row.service_tier_max === "number" ? row.service_tier_max
        : undefined;
    const serviceTierPaidAt =
        typeof row.serviceTierPaidAt === "string" ? row.serviceTierPaidAt
        : typeof row.service_tier_paid_at === "string" ? row.service_tier_paid_at
        : null;
    const serviceTierTxRef =
        typeof row.serviceTierTxRef === "string" ? row.serviceTierTxRef
        : typeof row.service_tier_tx_ref === "string" ? row.service_tier_tx_ref
        : null;
    const providerType =
        typeof row.providerType === "string" ? row.providerType
        : typeof row.provider_type === "string" ? row.provider_type
        : undefined;
    const verifiedSubcategoryIds = Array.isArray(row.verifiedSubcategoryIds)
        ? (row.verifiedSubcategoryIds as string[])
        : Array.isArray(row.verified_subcategory_ids)
            ? (row.verified_subcategory_ids as string[])
            : undefined;
    return {
        id: String(row.id),
        user_id: typeof row.userId === "string" ? row.userId : typeof row.user_id === "string" ? row.user_id : undefined,
        firstName: typeof row.firstName === "string" ? row.firstName : typeof row.first_name === "string" ? row.first_name : undefined,
        lastName: typeof row.lastName === "string" ? row.lastName : typeof row.last_name === "string" ? row.last_name : undefined,
        first_name: typeof row.firstName === "string" ? row.firstName : typeof row.first_name === "string" ? row.first_name : undefined,
        last_name: typeof row.lastName === "string" ? row.lastName : typeof row.last_name === "string" ? row.last_name : undefined,
        email: typeof row.email === "string" ? row.email : undefined,
        userName: typeof row.userName === "string" ? row.userName : undefined,
        phoneNumber: typeof row.phoneNumber === "string" ? row.phoneNumber : undefined,
        profileImage: typeof row.profileImage === "string" ? row.profileImage : undefined,
        banner: typeof row.banner === "string" ? row.banner : undefined,
        address: typeof row.address === "string" ? row.address : undefined,
        country: typeof row.country === "string" ? row.country : undefined,
        countryCode: typeof row.countryCode === "string" ? row.countryCode : undefined,
        country_code: typeof row.countryCode === "string" ? row.countryCode : undefined,
        currency: typeof row.currency === "string" ? row.currency : undefined,
        location: row.location && typeof row.location === "object" ? (row.location as Record<string, unknown>) : null,
        slug: typeof row.slug === "string" ? row.slug : undefined,
        walletAmount: typeof row.walletAmount === "string" ? row.walletAmount : undefined,
        active: row.active !== false,
        activationPaid,
        activation_paid: activationPaid,
        activationPaidAt,
        activation_paid_at: activationPaidAt,
        activationTxRef,
        activation_tx_ref: activationTxRef,
        providerType,
        provider_type: providerType,
        companyVerificationStatus: typeof row.companyVerificationStatus === "string" ? row.companyVerificationStatus : undefined,
        serviceTierMax,
        service_tier_max: serviceTierMax,
        serviceTierPaidAt,
        service_tier_paid_at: serviceTierPaidAt,
        serviceTierTxRef,
        service_tier_tx_ref: serviceTierTxRef,
        verifiedSubcategoryIds,
        verified_subcategory_ids: verifiedSubcategoryIds,
        admin_note: typeof row.adminNote === "string" ? row.adminNote : typeof row.admin_note === "string" ? row.admin_note : undefined,
        createdAt: typeof row.createdAt === "string" ? row.createdAt : typeof row.created_at === "string" ? row.created_at : undefined,
        archived_at,
        archivedAt: archived_at,
    } as Provider;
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
        const res = await adminFetch(`/api/admin/providers/${encodeURIComponent(id)}`);
        if (!res.ok) return rejectWithValue(await readProviderError(res));
        const payload = (await res.json()) as { data?: Record<string, unknown> };
        if (!payload.data) return rejectWithValue("Provider not found");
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
};

const normalizeService = (rows: ServiceRow[] | null | undefined): Service[] =>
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
        const result = (await res.json()) as { archived_at?: string; error?: string };
        if (!res.ok || !result.archived_at) {
            return rejectWithValue(result.error || "Failed to archive provider");
        }
        return { providerId, archived_at: result.archived_at };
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
            .addCase(fetchProviderById.pending, (state) => {
                state.selectedLoading = true;
                state.selected = null;
                state.error = null;
            })
            .addCase(fetchProviderById.fulfilled, (state, action: PayloadAction<Provider>) => {
                state.selectedLoading = false;
                state.selected = action.payload;
            })
            .addCase(fetchProviderById.rejected, (state, action) => {
                state.selectedLoading = false;
                state.error = (action.payload as string) || 'Failed to load provider';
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
