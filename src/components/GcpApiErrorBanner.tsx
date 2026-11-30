'use client';

import { useEffect, useState } from 'react';
import { GCP_API_ERROR_EVENT } from '@/lib/gcp-api-error';

export function GcpApiErrorBanner() {
	const [message, setMessage] = useState<string | null>(null);

	useEffect(() => {
		const onError = (event: Event) => {
			const detail = (event as CustomEvent<{ message?: string }>).detail;
			if (detail?.message) setMessage(detail.message);
		};
		window.addEventListener(GCP_API_ERROR_EVENT, onError);
		return () => window.removeEventListener(GCP_API_ERROR_EVENT, onError);
	}, []);

	if (!message) return null;

	return (
		<div className="sticky top-0 z-50 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
			<div className="mx-auto flex max-w-[1100px] items-start justify-between gap-3">
				<p className="min-w-0 flex-1">{message}</p>
				<button
					type="button"
					className="shrink-0 font-medium underline"
					onClick={() => setMessage(null)}
				>
					Dismiss
				</button>
			</div>
		</div>
	);
}
