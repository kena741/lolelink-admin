import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { adminFetch } from '@/lib/admin-api';
import { logClientAdminActivity } from '@/lib/record-admin-activity';

export interface NotificationItem {
    id: string;
    booking_id?: string | null;
    created_at?: string | null;
    customer_id?: string | null;
    description?: string | null;
    handyman_id?: string | null;
    provider_id?: string | null;
    sender_id?: string | null;
    title?: string | null;
    type?: string | null;
    is_read?: boolean | null;
    read_at?: string | null;
    action_url?: string | null;
}

interface NotificationState {
    items: NotificationItem[];
    loading: boolean;
    error: string | null;
}

const initialState: NotificationState = {
    items: [],
    loading: false,
    error: null,
};

function deriveActionUrl(item: NotificationItem): string {
    if (item.action_url) return item.action_url;
    const type = (item.type ?? '').toLowerCase();
    if (type.includes('payout') || type.includes('transfer') || type.includes('withdraw')) {
        return '/admin/finance/payout-request';
    }
    if (type.includes('document') || type.includes('fayda') || type.includes('verify')) {
        return '/admin/verify-documents';
    }
    if (item.booking_id) return `/admin/bookings`;
    if (item.provider_id) return `/admin/providers/${item.provider_id}`;
    if (item.customer_id) return `/admin/customers`;
    if (item.handyman_id) return `/admin/handyman`;
    return '/admin/dashboard';
}

function normalizeRow(row: Record<string, unknown>): NotificationItem {
    const item: NotificationItem = {
        id: String(row.id),
        booking_id:
            typeof row.bookingId === 'string'
                ? row.bookingId
                : typeof row.booking_id === 'string'
                  ? row.booking_id
                  : null,
        created_at:
            typeof row.createdAt === 'string'
                ? row.createdAt
                : typeof row.created_at === 'string'
                  ? row.created_at
                  : null,
        customer_id:
            typeof row.customerId === 'string'
                ? row.customerId
                : typeof row.customer_id === 'string'
                  ? row.customer_id
                  : null,
        description: typeof row.description === 'string' ? row.description : null,
        handyman_id:
            typeof row.handymanId === 'string'
                ? row.handymanId
                : typeof row.handyman_id === 'string'
                  ? row.handyman_id
                  : null,
        provider_id:
            typeof row.providerId === 'string'
                ? row.providerId
                : typeof row.provider_id === 'string'
                  ? row.provider_id
                  : null,
        sender_id:
            typeof row.senderId === 'string'
                ? row.senderId
                : typeof row.sender_id === 'string'
                  ? row.sender_id
                  : null,
        title: typeof row.title === 'string' ? row.title : null,
        type: typeof row.type === 'string' ? row.type : null,
        is_read: row.isRead === true || row.is_read === true,
        read_at:
            typeof row.readAt === 'string'
                ? row.readAt
                : typeof row.read_at === 'string'
                  ? row.read_at
                  : null,
        action_url:
            typeof row.actionUrl === 'string'
                ? row.actionUrl
                : typeof row.action_url === 'string'
                  ? row.action_url
                  : null,
    };
    return { ...item, action_url: deriveActionUrl(item) };
}

async function readError(res: Response): Promise<string> {
    const payload = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
    return payload?.error || payload?.detail || `Request failed (${res.status})`;
}

export const fetchNotifications = createAsyncThunk<
    NotificationItem[],
    void,
    { rejectValue: string }
>('notification/fetchNotifications', async (_, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/notifications?limit=100');
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as Record<string, unknown>[] | { data?: Record<string, unknown>[] };
        const rows = Array.isArray(payload) ? payload : payload.data ?? [];
        return rows.map(normalizeRow);
    } catch (error: unknown) {
        return rejectWithValue(
            error instanceof Error ? error.message : 'Failed to fetch notifications'
        );
    }
});

export const markNotificationRead = createAsyncThunk<
    { id: string; read_at: string },
    { id: string },
    { rejectValue: string }
>('notification/markNotificationRead', async ({ id }, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/notifications/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: [id] }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { read_at?: string; readAt?: string };
        const readAt = payload.readAt || payload.read_at || new Date().toISOString();
        logClientAdminActivity({
            action: 'update',
            resource_type: 'notification',
            resource_id: id,
            summary: `Marked notification ${id} as read`,
        });
        return { id, read_at: readAt };
    } catch (error: unknown) {
        return rejectWithValue(
            error instanceof Error ? error.message : 'Failed to mark notification as read'
        );
    }
});

export const markAllNotificationsRead = createAsyncThunk<
    { read_at: string },
    void,
    { rejectValue: string }
>('notification/markAllNotificationsRead', async (_, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/notifications/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { read_at?: string; readAt?: string };
        const readAt = payload.readAt || payload.read_at || new Date().toISOString();
        logClientAdminActivity({
            action: 'update',
            resource_type: 'notification',
            summary: 'Marked all notifications as read',
        });
        return { read_at: readAt };
    } catch (error: unknown) {
        return rejectWithValue(
            error instanceof Error ? error.message : 'Failed to mark all notifications as read'
        );
    }
});

export const markNotificationsReadBulk = createAsyncThunk<
    { ids: string[]; read_at: string },
    { ids: string[] },
    { rejectValue: string }
>('notification/markNotificationsReadBulk', async ({ ids }, { rejectWithValue }) => {
    try {
        if (ids.length === 0) return { ids: [], read_at: new Date().toISOString() };
        const res = await adminFetch('/api/admin/notifications/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        const payload = (await res.json()) as { read_at?: string; readAt?: string };
        const readAt = payload.readAt || payload.read_at || new Date().toISOString();
        logClientAdminActivity({
            action: 'update',
            resource_type: 'notification',
            summary: `Marked ${ids.length} notification(s) as read`,
            metadata: { ids },
        });
        return { ids, read_at: readAt };
    } catch (error: unknown) {
        return rejectWithValue(
            error instanceof Error ? error.message : 'Failed to mark notifications as read'
        );
    }
});

export const deleteNotification = createAsyncThunk<
    { id: string },
    { id: string },
    { rejectValue: string }
>('notification/deleteNotification', async ({ id }, { rejectWithValue }) => {
    try {
        const res = await adminFetch('/api/admin/notifications/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: [id] }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        logClientAdminActivity({
            action: 'delete',
            resource_type: 'notification',
            resource_id: id,
            summary: `Deleted notification ${id}`,
        });
        return { id };
    } catch (error: unknown) {
        return rejectWithValue(
            error instanceof Error ? error.message : 'Failed to delete notification'
        );
    }
});

export const deleteNotificationsBulk = createAsyncThunk<
    { ids: string[] },
    { ids: string[] },
    { rejectValue: string }
>('notification/deleteNotificationsBulk', async ({ ids }, { rejectWithValue }) => {
    try {
        if (ids.length === 0) return { ids: [] };
        const res = await adminFetch('/api/admin/notifications/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids }),
        });
        if (!res.ok) return rejectWithValue(await readError(res));
        logClientAdminActivity({
            action: 'delete',
            resource_type: 'notification',
            summary: `Deleted ${ids.length} notification(s)`,
            metadata: { ids },
        });
        return { ids };
    } catch (error: unknown) {
        return rejectWithValue(
            error instanceof Error ? error.message : 'Failed to delete selected notifications'
        );
    }
});

const notificationSlice = createSlice({
    name: 'notification',
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(fetchNotifications.pending, (state) => {
                if (state.items.length === 0) state.loading = true;
                state.error = null;
            })
            .addCase(fetchNotifications.fulfilled, (state, action: PayloadAction<NotificationItem[]>) => {
                state.loading = false;
                state.items = action.payload;
            })
            .addCase(fetchNotifications.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) || 'Failed to fetch notifications';
            })
            .addCase(markNotificationRead.pending, (state, action) => {
                const item = state.items.find((notification) => notification.id === action.meta.arg.id);
                if (item) {
                    item.is_read = true;
                    item.read_at = new Date().toISOString();
                }
            })
            .addCase(markNotificationRead.rejected, (state, action) => {
                const item = state.items.find((notification) => notification.id === action.meta.arg.id);
                if (item) {
                    item.is_read = false;
                    item.read_at = null;
                }
                state.error = (action.payload as string) || 'Failed to mark notification as read';
            })
            .addCase(markNotificationRead.fulfilled, (state, action) => {
                const item = state.items.find((notification) => notification.id === action.payload.id);
                if (item) {
                    item.is_read = true;
                    item.read_at = action.payload.read_at;
                }
            })
            .addCase(markAllNotificationsRead.pending, (state) => {
                const now = new Date().toISOString();
                state.items.forEach((item) => {
                    item.is_read = true;
                    item.read_at = now;
                });
            })
            .addCase(markAllNotificationsRead.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to mark all notifications as read';
            })
            .addCase(markNotificationsReadBulk.pending, (state, action) => {
                const now = new Date().toISOString();
                const idSet = new Set(action.meta.arg.ids);
                state.items.forEach((item) => {
                    if (!idSet.has(item.id)) return;
                    item.is_read = true;
                    item.read_at = now;
                });
            })
            .addCase(markNotificationsReadBulk.fulfilled, (state, action) => {
                const idSet = new Set(action.payload.ids);
                state.items.forEach((item) => {
                    if (!idSet.has(item.id)) return;
                    item.is_read = true;
                    item.read_at = action.payload.read_at;
                });
            })
            .addCase(markNotificationsReadBulk.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to mark notifications as read';
            })
            .addCase(deleteNotification.fulfilled, (state, action) => {
                state.items = state.items.filter((notification) => notification.id !== action.payload.id);
            })
            .addCase(deleteNotification.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to delete notification';
            })
            .addCase(deleteNotificationsBulk.fulfilled, (state, action) => {
                const idSet = new Set(action.payload.ids);
                state.items = state.items.filter((notification) => !idSet.has(notification.id));
            })
            .addCase(deleteNotificationsBulk.rejected, (state, action) => {
                state.error = (action.payload as string) || 'Failed to delete selected notifications';
            });
    },
});

export default notificationSlice.reducer;
