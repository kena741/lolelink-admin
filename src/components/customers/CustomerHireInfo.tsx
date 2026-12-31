import Link from 'next/link';
import type { CustomerHireSummary } from '@/lib/customer-overview';
import { HireStateBadge } from '@/components/HireStateBadge';

/** `summary` is undefined while loading, after a failed load, or without bookings access. */
export function CustomerHireInfo({
    summary,
    unavailable = false,
}: {
    summary?: CustomerHireSummary;
    unavailable?: boolean;
}) {
    if (!summary) {
        return (
            <span className="text-xs text-muted-foreground">{unavailable ? '—' : '…'}</span>
        );
    }

    if (summary.state === 'available') {
        return (
            <div className="flex flex-col items-start gap-0.5">
                <HireStateBadge state="available" />
                {summary.completed > 0 ? (
                    <span className="text-[11px] text-muted-foreground">
                        {summary.completed} completed job
                        {summary.completed === 1 ? '' : 's'}
                    </span>
                ) : null}
            </div>
        );
    }

    const [first, ...rest] = summary.engagements;
    return (
        <div className="flex min-w-44 flex-col items-start gap-1">
            <HireStateBadge state={summary.state} />
            {first ? (
                <div className="flex flex-col gap-0.5">
                    {first.providerId ? (
                        <Link
                            href={`/admin/providers/${first.providerId}`}
                            className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
                            onClick={(event) => event.stopPropagation()}
                        >
                            {first.providerName}
                        </Link>
                    ) : (
                        <span className="text-xs font-medium">{first.providerName}</span>
                    )}
                    <span className="text-[11px] text-muted-foreground">
                        {first.serviceName}
                        {first.date ? ` · ${new Date(first.date).toLocaleDateString()}` : ''}
                    </span>
                </div>
            ) : null}
            {rest.length > 0 || summary.completed > 0 ? (
                <span className="text-[11px] text-muted-foreground">
                    {[
                        rest.length > 0 ? `+${rest.length} more current` : null,
                        summary.completed > 0 ? `${summary.completed} completed` : null,
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
            ) : null}
        </div>
    );
}
