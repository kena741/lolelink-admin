/** Customer detail shapes from the admin API (camelCase on staging, snake_case on legacy). */

export interface CustomerDetail {
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    user_name?: string | null;
    email?: string | null;
    phone?: string | null;
    country_code?: string | null;
    gender?: string | null;
    status?: string | null;
    active?: boolean | null;
    wallet_amount?: number | null;
    created_at?: string | null;
    updated_at?: string | null;
    archived_at?: string | null;
    user_id?: string | null;
    login_type?: string | null;
    profile_pic?: string | null;
    promo_code?: string | null;
    provider_id?: string | null;
    default_address?: unknown;
    customer_addresses?: unknown;
    address?: string | null;
    admin_note?: string | null;
    signup_source?: string | null;
}

export interface CustomerStats {
    bookingCount: number;
    completedBookings?: number;
    activeBookings?: number;
    totalSpent: number;
    jobRequestCount: number;
    lastBookingAt: string | null;
}

function text(...values: unknown[]): string | null {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) return value;
    }
    return null;
}

export function normalizeCustomerDetail(raw: Record<string, unknown> | null | undefined): CustomerDetail | null {
    if (!raw || typeof raw.id !== 'string') return null;
    const wallet = raw.wallet_amount ?? raw.walletAmount;
    const walletAmount = Number(wallet ?? 0);
    const active = raw.active;
    return {
        id: raw.id,
        first_name: text(raw.first_name, raw.firstName),
        last_name: text(raw.last_name, raw.lastName),
        user_name: text(raw.user_name, raw.userName),
        email: text(raw.email),
        phone: text(raw.phone, raw.phoneNumber, raw.phone_number),
        country_code: text(raw.country_code, raw.countryCode) ?? '+251',
        gender: text(raw.gender),
        status: text(raw.status),
        active: typeof active === 'boolean' ? active : null,
        wallet_amount: Number.isFinite(walletAmount) ? walletAmount : 0,
        created_at: text(raw.created_at, raw.createdAt),
        updated_at: text(raw.updated_at, raw.updatedAt),
        archived_at: text(raw.archived_at, raw.archivedAt),
        user_id: text(raw.user_id, raw.userId),
        login_type: text(raw.login_type, raw.loginType),
        profile_pic: text(raw.profile_pic, raw.profilePic),
        promo_code: text(raw.promo_code, raw.promoCode),
        provider_id: text(raw.provider_id, raw.providerId),
        default_address: raw.default_address ?? raw.defaultAddress,
        customer_addresses: raw.customer_addresses ?? raw.customerAddresses,
        address: text(raw.address),
        admin_note: text(raw.admin_note, raw.adminNote),
        signup_source: text(raw.signup_source, raw.signupSource),
    };
}

export function normalizeCustomerStats(raw: Record<string, unknown> | null | undefined): CustomerStats | null {
    if (!raw) return null;
    const num = (value: unknown): number => {
        const parsed = Number(value ?? 0);
        return Number.isFinite(parsed) ? parsed : 0;
    };
    const completed = num(raw.completedBookings);
    const active = num(raw.activeBookings);
    const bookingCount =
        raw.bookingCount != null ? num(raw.bookingCount) : completed + active;
    return {
        bookingCount,
        completedBookings: raw.completedBookings != null ? completed : undefined,
        activeBookings: raw.activeBookings != null ? active : undefined,
        totalSpent: num(raw.totalSpend ?? raw.totalSpent),
        jobRequestCount: num(raw.jobRequestCount),
        lastBookingAt: text(raw.lastBookingDate, raw.lastBookingAt),
    };
}
