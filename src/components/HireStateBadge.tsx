import { cn } from '@/lib/utils';
import {
    HIRE_STATE_DESCRIPTIONS,
    HIRE_STATE_LABELS,
    type HireState,
} from '@/lib/hire-overview';

const STATE_STYLES: Record<HireState, string> = {
    hired: 'bg-emerald-100 text-emerald-900',
    trial: 'bg-amber-100 text-amber-900',
    on_job: 'bg-sky-100 text-sky-900',
    requested: 'bg-violet-100 text-violet-900',
    available: 'bg-muted text-muted-foreground',
};

export function HireStateBadge({
    state,
    className,
}: {
    state: HireState;
    className?: string;
}) {
    return (
        <span
            title={HIRE_STATE_DESCRIPTIONS[state]}
            className={cn(
                'inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
                STATE_STYLES[state],
                className
            )}
        >
            {HIRE_STATE_LABELS[state]}
        </span>
    );
}
