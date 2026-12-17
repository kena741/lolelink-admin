'use client';

import { useEffect, useState } from 'react';
import { GCP_API_ERROR_EVENT } from '@/lib/gcp-api-error';

const MIN_VISIBLE_MS = 10_000;
const MAX_VISIBLE_MS = 15_000;

/** 10s for short messages, scaling up to 15s for long ones. */
export function getErrorBannerDurationMs(message: string): number {
	const extraChars = Math.max(0, message.length - 60);
	return Math.min(MAX_VISIBLE_MS, MIN_VISIBLE_MS + extraChars * 40);
}

export function GcpApiErrorBanner() {
	const [error, setError] = useState<{ id: number; message: string } | null>(null);

	useEffect(() => {
		let nextId = 0;
		const onError = (event: Event) => {
			const detail = (event as CustomEvent<{ message?: string }>).detail;
			if (detail?.message) setError({ id: ++nextId, message: detail.message });
		};
		window.addEventListener(GCP_API_ERROR_EVENT, onError);
		return () => window.removeEventListener(GCP_API_ERROR_EVENT, onError);
	}, []);

	// Auto-dismiss. Keyed on the event id so a repeated identical error restarts the timer.
	useEffect(() => {
		if (!error) return;
		const timer = window.setTimeout(
			() => setError(null),
			getErrorBannerDurationMs(error.message)
		);
		return () => window.clearTimeout(timer);
	}, [error]);

	if (!error) return null;
	const message = error.message;

	return (
		<div className="sticky top-0 z-50 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
			<div className="mx-auto flex max-w-[1100px] items-start justify-between gap-3">
				<p className="min-w-0 flex-1">{message}</p>
				<button
					type="button"
					className="shrink-0 font-medium underline"
					onClick={() => setError(null)}
				>
					Dismiss
				</button>
			</div>
		</div>
	);
}
