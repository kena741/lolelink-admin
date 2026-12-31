'use client';

import React from 'react';
import Link from 'next/link';
import { Check, ChevronDown, ExternalLink, Loader2 } from 'lucide-react';
import { formatDisplayPhone } from '@/lib/phone-display';
import {
    BOOKING_JOB_STATUS_OPTIONS,
    formatBookingJobStatusLabel,
    type BookedServiceStatus,
} from '@/lib/booking-status';
import { getAdminStatusToneClasses, getBookingJobStatusTone } from '@/lib/admin-status-badge';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export function primaryButtonClassName(extra?: string) {
    return cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[13px] font-semibold text-primary-foreground',
        'transition-colors duration-150 hover:bg-accent',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        extra
    );
}

export function secondaryButtonClassName(extra?: string) {
    return cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-[13px] font-medium text-text-primary',
        'transition-colors duration-150 hover:bg-muted',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        extra
    );
}

export function dangerButtonClassName(extra?: string) {
    return secondaryButtonClassName(
        cn('border-destructive/40 text-destructive hover:bg-destructive/10', extra)
    );
}

export function inputClassName(extra?: string) {
    return cn(
        'h-10 w-full rounded-md border border-border bg-card px-3 text-sm text-text-primary tabular-nums',
        'focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
        'disabled:cursor-not-allowed disabled:opacity-60',
        extra
    );
}

export function DetailCard({
    title,
    action,
    children,
    className,
    id,
}: {
    title: string;
    action?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
    id?: string;
}) {
    return (
        <section id={id} className={cn('rounded-xl border border-border bg-card', className)}>
            <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                <h3 className="text-[13px] font-semibold text-text-primary">{title}</h3>
                {action}
            </header>
            <div className="px-4 py-3">{children}</div>
        </section>
    );
}

export function MetaRow({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className="grid grid-cols-[minmax(0,110px)_1fr] items-start gap-3 py-2 sm:grid-cols-[minmax(0,132px)_1fr]">
            <dt className="text-[12px] font-medium text-text-secondary">{label}</dt>
            <dd className="min-w-0 wrap-break-word text-[13px] text-text-primary">{value}</dd>
        </div>
    );
}

export function KpiCard({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
            <span className="text-[11px] font-semibold text-text-secondary">{label}</span>
            <div className="flex min-h-7 min-w-0 flex-col items-start justify-center gap-0.5">{children}</div>
        </div>
    );
}

export function PersonBlock({
    title,
    name,
    email,
    phone,
    idLabel,
    idValue,
    detailHref,
    extra,
    badge,
    peerEditor,
}: {
    title: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    idLabel: string;
    idValue: string;
    detailHref?: string | null;
    extra?: React.ReactNode;
    badge?: string;
    peerEditor?: React.ReactNode;
}) {
    const initial = name.trim().charAt(0).toUpperCase() || '?';
    return (
        <DetailCard title={title}>
            <div className="mb-3 flex items-center gap-3">
                <span
                    aria-hidden
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-accent ring-1 ring-border"
                >
                    {initial}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                        <p className="truncate text-sm font-semibold text-text-primary">{name || '—'}</p>
                        {detailHref ? (
                            <Link
                                href={detailHref}
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-text-secondary transition-colors hover:bg-muted hover:text-primary"
                                aria-label={`Open ${title.toLowerCase()}`}
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                        ) : null}
                    </div>
                    {badge ? (
                        <span className="mt-0.5 inline-flex rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-accent ring-1 ring-border">
                            {badge}
                        </span>
                    ) : null}
                    {email ? <p className="truncate text-xs text-text-secondary">{email}</p> : null}
                </div>
            </div>
            <dl className="divide-y divide-border">
                <MetaRow label="Phone" value={formatDisplayPhone(phone) || '—'} />
                <MetaRow
                    label={idLabel}
                    value={
                        <span className="font-mono text-[12px] text-text-secondary" title={idValue}>
                            {idValue.length > 12 ? `${idValue.slice(0, 8)}…` : idValue}
                        </span>
                    }
                />
                {extra}
            </dl>
            {peerEditor ? <div className="mt-3 border-t border-border pt-3">{peerEditor}</div> : null}
        </DetailCard>
    );
}

export function JobStatusDropdown({
    status,
    hireStage,
    disabled,
    updating,
    onChange,
}: {
    status?: string;
    hireStage?: string | null;
    disabled?: boolean;
    updating?: boolean;
    onChange: (status: BookedServiceStatus) => void;
}) {
    const current = status ?? 'pending';
    const toneClass = getAdminStatusToneClasses(getBookingJobStatusTone(current, hireStage));

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={disabled || updating}>
                <button
                    type="button"
                    className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                        'disabled:opacity-60',
                        toneClass
                    )}
                    aria-label="Change job status"
                >
                    {updating ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                    {formatBookingJobStatusLabel(current, hireStage)}
                    <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-110 w-56">
                {BOOKING_JOB_STATUS_OPTIONS.map((option) => {
                    const selected = option.value === current;
                    return (
                        <DropdownMenuItem
                            key={option.value}
                            onSelect={() => {
                                if (!selected) onChange(option.value);
                            }}
                            className="justify-between gap-3"
                        >
                            <span
                                className={cn(
                                    'inline-flex rounded-md px-2 py-0.5 text-[12px] font-semibold',
                                    getAdminStatusToneClasses(getBookingJobStatusTone(option.value))
                                )}
                            >
                                {option.value === current
                                    ? formatBookingJobStatusLabel(option.value, hireStage)
                                    : option.label}
                            </span>
                            {selected ? <Check className="h-4 w-4 shrink-0 text-foreground" aria-hidden /> : null}
                        </DropdownMenuItem>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
