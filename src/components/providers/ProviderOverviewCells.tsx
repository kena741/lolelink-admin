import Link from 'next/link';
import { cn } from '@/lib/utils';
import {
    HIRE_STATE_LABELS,
    type HireState,
    type HireSummary,
    type ServiceSummary,
} from '@/lib/provider-overview';

const STATE_STYLES: Record<HireState, string> = {
    hired: 'bg-emerald-100 text-emerald-900',
    trial: 'bg-amber-100 text-amber-900',
    on_job: 'bg-sky-100 text-sky-900',
    requested: 'bg-violet-100 text-violet-900',
    available: 'bg-muted text-muted-foreground',
};

/** `summary` is undefined while loading or after a failed load, so nobody is shown as free by mistake. */
export function ProviderHireInfo({ summary }: { summary?: HireSummary }) {
    if (!summary) return <span className="text-xs text-muted-foreground">—</span>;
    const [first, ...rest] = summary.engagements;
    return (
        <div className="flex min-w-0 flex-col items-start gap-1">
            <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', STATE_STYLES[summary.state])}>
                {HIRE_STATE_LABELS[summary.state]}
            </span>
            {first ? (
                <div className="min-w-0 max-w-full text-xs">
                    {first.customerId ? (
                        <Link
                            href={`/admin/customers/${first.customerId}`}
                            className="font-medium text-primary hover:underline"
                        >
                            {first.customerName}
                        </Link>
                    ) : (
                        <span className="font-medium text-foreground">{first.customerName}</span>
                    )}
                    <p className="truncate text-muted-foreground" title={first.serviceName}>
                        {first.serviceName}
                        {first.date ? ` · ${new Date(first.date).toLocaleDateString()}` : ''}
                    </p>
                </div>
            ) : null}
            {rest.length > 0 || summary.completed > 0 ? (
                <p className="text-[11px] text-muted-foreground">
                    {[
                        rest.length > 0 ? `+${rest.length} more current` : null,
                        summary.completed > 0 ? `${summary.completed} completed` : null,
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </p>
            ) : null}
        </div>
    );
}

export function ProviderServiceInfo({ count, summary }: { count: number; summary?: ServiceSummary }) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-xs font-semibold text-foreground">
                {count} {count === 1 ? 'service' : 'services'}
                {summary ? (
                    <span className="font-normal text-muted-foreground">
                        {' '}· {summary.live} live
                        {summary.pending > 0 ? ` · ${summary.pending} pending approval` : ''}
                        {summary.paused > 0 ? ` · ${summary.paused} paused` : ''}
                    </span>
                ) : null}
            </p>
            {summary?.categories.map((category) => (
                <div key={category.name} className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] font-semibold text-foreground">{category.name}</span>
                    {category.subCategories.map((sub) => (
                        <span key={sub} className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            {sub}
                        </span>
                    ))}
                </div>
            ))}
        </div>
    );
}
