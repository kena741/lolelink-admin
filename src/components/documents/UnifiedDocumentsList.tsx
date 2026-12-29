'use client';

import type { ReactNode } from 'react';
import {
    CheckCircle2,
    ClipboardList,
    FileCheck2,
    FileText,
    Loader2,
    XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type DocumentKind = 'verification' | 'request' | 'shared';
export type DocumentFilter = 'all' | DocumentKind;
export type DocumentStatusTone = 'primary' | 'amber' | 'red' | 'muted';

export interface UnifiedDocumentItem {
    id: string;
    kind: DocumentKind;
    title: string;
    sortDate?: string | null;
    dateLabel?: string;
    statusLabel: string;
    statusTone?: DocumentStatusTone;
    detail?: string | null;
    note?: string | null;
    link?: { href: string; label: string } | null;
    actions?: ReactNode;
    extra?: ReactNode;
}

interface UnifiedDocumentsListProps {
    items: UnifiedDocumentItem[];
    filter: DocumentFilter;
    onFilterChange: (filter: DocumentFilter) => void;
    counts: Record<DocumentFilter, number>;
    loading?: boolean;
    error?: string | null;
    emptyMessage: string;
    toolbar?: ReactNode;
}

const FILTERS: { value: DocumentFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'verification', label: 'Verification' },
    { value: 'request', label: 'Request' },
    { value: 'shared', label: 'Shared' },
];

const KIND_META: Record<
    DocumentKind,
    { label: string; icon: typeof FileCheck2; iconClass: string }
> = {
    verification: {
        label: 'Verification',
        icon: FileCheck2,
        iconClass: 'bg-primary/10 text-primary',
    },
    request: {
        label: 'Request',
        icon: ClipboardList,
        iconClass: 'bg-amber-100 text-amber-700',
    },
    shared: {
        label: 'Shared',
        icon: FileText,
        iconClass: 'bg-muted text-text-secondary',
    },
};

const TONE_CLASS: Record<DocumentStatusTone, string> = {
    primary: 'bg-primary/10 text-primary',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-destructive/10 text-destructive',
    muted: 'bg-muted text-muted-foreground',
};

export function UnifiedDocumentsList({
    items,
    filter,
    onFilterChange,
    counts,
    loading = false,
    error,
    emptyMessage,
    toolbar,
}: UnifiedDocumentsListProps) {
    const filtered =
        filter === 'all' ? items : items.filter((item) => item.kind === filter);

    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3 sm:px-4">
                <div
                    role="group"
                    aria-label="Filter documents"
                    className="flex flex-wrap items-center gap-1.5"
                >
                    {FILTERS.map((option) => {
                        const active = filter === option.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onFilterChange(option.value)}
                                className={cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors',
                                    active
                                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                        : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                                )}
                            >
                                {option.label}
                                <span
                                    className={cn(
                                        'tabular-nums',
                                        active ? 'text-primary-foreground/80' : 'text-text-hint'
                                    )}
                                >
                                    {counts[option.value] ?? 0}
                                </span>
                            </button>
                        );
                    })}
                </div>
                {toolbar ? <div className="flex items-center gap-2">{toolbar}</div> : null}
            </div>

            {error ? (
                <div className="border-b border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    {error}
                </div>
            ) : null}

            {loading ? (
                <div className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading documents…
                </div>
            ) : filtered.length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-muted-foreground">
                    {emptyMessage}
                </div>
            ) : (
                <ul className="divide-y divide-border">
                    {filtered.map((item) => {
                        const meta = KIND_META[item.kind];
                        const Icon = meta.icon;
                        const tone = TONE_CLASS[item.statusTone ?? 'muted'];
                        return (
                            <li key={`${item.kind}:${item.id}`} className="px-4 py-3.5">
                                <div className="flex flex-wrap items-start gap-3">
                                    <div
                                        className={cn(
                                            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                                            meta.iconClass
                                        )}
                                    >
                                        <Icon className="h-4.5 w-4.5" />
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="break-words font-semibold text-foreground">
                                                {item.title}
                                            </span>
                                            <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                                {meta.label}
                                            </span>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    tone
                                                )}
                                            >
                                                {item.statusTone === 'primary' ? (
                                                    <CheckCircle2 className="h-3 w-3" />
                                                ) : item.statusTone === 'red' ? (
                                                    <XCircle className="h-3 w-3" />
                                                ) : null}
                                                {item.statusLabel}
                                            </span>
                                        </div>
                                        {item.dateLabel || item.detail ? (
                                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                {item.dateLabel ? <span>{item.dateLabel}</span> : null}
                                                {item.detail ? <span>{item.detail}</span> : null}
                                            </div>
                                        ) : null}
                                        {item.note ? (
                                            <p className="whitespace-pre-wrap text-sm text-text-secondary">
                                                {item.note}
                                            </p>
                                        ) : null}
                                        {item.link ? (
                                            <a
                                                href={item.link.href}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex text-xs font-medium text-primary underline-offset-4 hover:underline"
                                            >
                                                {item.link.label}
                                            </a>
                                        ) : null}
                                    </div>
                                    {item.actions ? (
                                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                                            {item.actions}
                                        </div>
                                    ) : null}
                                </div>
                                {item.extra ? <div className="mt-3 sm:ml-12">{item.extra}</div> : null}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
