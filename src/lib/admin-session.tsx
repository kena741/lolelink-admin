'use client';

import React, {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type { User } from '@supabase/supabase-js';
import { clearAdminTokens, getAdminAccessToken } from '@/lib/auth/adminTokenStore';
import { apiFetch } from '@/lib/backend/client';
import { ApiError } from '@/lib/backend/errors';
import { hasPermission } from '@/lib/admin-permissions';

interface AdminMePayload {
	adminId: string;
	userId: string;
	email?: string | null;
	fullName?: string | null;
	role: string;
	permissions: string[];
}

export type AdminSessionStatus = 'loading' | 'ready' | 'unauthenticated' | 'forbidden';

export interface AdminSessionValue {
	status: AdminSessionStatus;
	user: User | null;
	adminId: string | null;
	role: string | null;
	permissions: string[];
	can: (permission: string) => boolean;
	refresh: () => Promise<void>;
}

const AdminSessionContext = createContext<AdminSessionValue | null>(null);

export function AdminSessionProvider({ children }: { children: React.ReactNode }) {
	const [status, setStatus] = useState<AdminSessionStatus>('loading');
	const [user, setUser] = useState<User | null>(null);
	const [adminId, setAdminId] = useState<string | null>(null);
	const [role, setRole] = useState<string | null>(null);
	const [permissions, setPermissions] = useState<string[]>([]);
	const loadGen = useRef(0);

	const refresh = useCallback(async () => {
		const gen = ++loadGen.current;
		try {
			const adminToken = getAdminAccessToken();
			if (!adminToken) {
				setUser(null);
				setAdminId(null);
				setRole(null);
				setPermissions([]);
				setStatus('unauthenticated');
				return;
			}

			const me = await apiFetch<AdminMePayload>('/admin/me', { auth: true });
			if (gen !== loadGen.current) return;
			setUser({
				id: me.userId,
				email: me.email ?? undefined,
				app_metadata: {},
				user_metadata: { full_name: me.fullName },
				aud: 'authenticated',
				created_at: '',
			} as User);
			setAdminId(me.adminId);
			setRole(me.role);
			setPermissions(Array.isArray(me.permissions) ? [...me.permissions] : []);
			setStatus('ready');
		} catch (err: unknown) {
			if (gen !== loadGen.current) return;
			const isForbidden = err instanceof ApiError && err.status === 403;
			const isServerOrNetwork =
				!(err instanceof ApiError) || err.status >= 500 || err.status === 0;
			if (!isServerOrNetwork) {
				clearAdminTokens();
			}
			setUser(null);
			setAdminId(null);
			setRole(null);
			setPermissions([]);
			setStatus(isForbidden ? 'forbidden' : 'unauthenticated');
		}
	}, []);

	useEffect(() => {
		void refresh();
		return () => {
			loadGen.current += 1;
		};
	}, [refresh]);

	const can = useCallback(
		(permission: string) => hasPermission(permissions, permission),
		[permissions],
	);

	const value = useMemo<AdminSessionValue>(
		() => ({
			status,
			user,
			adminId,
			role,
			permissions,
			can,
			refresh,
		}),
		[status, user, adminId, role, permissions, can, refresh],
	);

	return (
		<AdminSessionContext.Provider value={value}>{children}</AdminSessionContext.Provider>
	);
}

export function useAdminSession(): AdminSessionValue {
	const ctx = useContext(AdminSessionContext);
	if (!ctx) {
		return {
			status: 'loading',
			user: null,
			adminId: null,
			role: null,
			permissions: [],
			can: () => false,
			refresh: async () => undefined,
		};
	}
	return ctx;
}
