"use client";

import type { SupabaseClient } from '@supabase/supabase-js';
import { GCP_NO_SUPABASE } from '@/lib/gcp-branch';

const disabledError = { message: GCP_NO_SUPABASE, code: 'GCP_NO_SUPABASE' };

function deadBuilder(): PromiseLike<{
	data: null;
	error: typeof disabledError;
	count: null;
	status: number;
	statusText: string;
}> &
	Record<string, unknown> {
	const result = {
		data: null,
		error: disabledError,
		count: null,
		status: 501,
		statusText: 'Not Implemented',
	};
	const thenable = Promise.resolve(result);
	const builder: Record<string, unknown> = {};
	const get = (_: unknown, prop: string | symbol) => {
		if (prop === 'then') return thenable.then.bind(thenable);
		if (prop === 'catch') return thenable.catch.bind(thenable);
		if (prop === 'finally') return thenable.finally.bind(thenable);
		return () => new Proxy(builder, { get });
	};
	return new Proxy(builder, { get }) as never;
}

/**
 * Supabase browser client is disabled on the GCP branch.
 * Call sites that check `error` will surface GCP_NO_SUPABASE in the UI.
 */
export function getSupabase(): SupabaseClient {
	const auth = {
		getSession: async () => ({ data: { session: null }, error: null }),
		getUser: async () => ({ data: { user: null }, error: disabledError }),
		signOut: async () => ({ error: null }),
		signInWithPassword: async () => ({
			data: { session: null, user: null },
			error: disabledError,
		}),
		setSession: async () => ({
			data: { session: null, user: null },
			error: disabledError,
		}),
		onAuthStateChange: () => ({
			data: { subscription: { unsubscribe() {} } },
		}),
	};

	return new Proxy({} as SupabaseClient, {
		get(_target, prop) {
			if (prop === 'auth') return auth;
			if (prop === 'from' || prop === 'rpc' || prop === 'schema') {
				return () => deadBuilder();
			}
			if (prop === 'channel') {
				return () => ({
					on: () => ({ subscribe: () => ({ unsubscribe() {} }) }),
					subscribe: () => ({ unsubscribe() {} }),
				});
			}
			if (prop === 'removeChannel') return async () => 'ok';
			return () => deadBuilder();
		},
	});
}
