'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AdminDropdownOption {
    value: string;
    label: string;
    description?: string;
}

interface AdminDropdownSelectProps {
    value: string;
    options: AdminDropdownOption[];
    onChange: (value: string) => void;
    id?: string;
    placeholder?: string;
    disabled?: boolean;
    className?: string;
    'aria-label'?: string;
}

/** Custom form select — matches the admin filter listbox styling. */
export function AdminDropdownSelect({
    value,
    options,
    onChange,
    id,
    placeholder = 'Select',
    disabled = false,
    className,
    'aria-label': ariaLabel,
}: AdminDropdownSelectProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const listboxId = useId();
    const [open, setOpen] = useState(false);
    const selected = options.find((option) => option.value === value);

    useEffect(() => {
        if (!open) return;
        function handlePointerDown(event: MouseEvent) {
            if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') setOpen(false);
        }
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    return (
        <div ref={containerRef} className={cn('relative w-full', className)}>
            <button
                type="button"
                id={id}
                disabled={disabled}
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={listboxId}
                onClick={() => setOpen((current) => !current)}
                className={cn(
                    'flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-sm shadow-sm transition-colors',
                    'hover:bg-muted/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    'disabled:cursor-not-allowed disabled:opacity-60',
                    selected ? 'text-text-primary' : 'text-muted-foreground'
                )}
            >
                <span className="truncate">{selected?.label ?? placeholder}</span>
                <ChevronDown
                    className={cn(
                        'h-4 w-4 shrink-0 text-text-hint transition-transform duration-150',
                        open ? 'rotate-180' : ''
                    )}
                />
            </button>

            {open ? (
                <ul
                    id={listboxId}
                    role="listbox"
                    className="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border border-border bg-card py-1 shadow-lg"
                >
                    {options.length === 0 ? (
                        <li className="px-3 py-2 text-sm text-muted-foreground">No options</li>
                    ) : (
                        options.map((option) => {
                            const isSelected = option.value === value;
                            return (
                                <li key={option.value} role="option" aria-selected={isSelected}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onChange(option.value);
                                            setOpen(false);
                                        }}
                                        className={cn(
                                            'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors',
                                            isSelected
                                                ? 'bg-secondary font-medium text-text-primary'
                                                : 'text-text-secondary hover:bg-muted hover:text-text-primary'
                                        )}
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate">{option.label}</span>
                                            {option.description ? (
                                                <span className="block truncate text-xs text-muted-foreground">
                                                    {option.description}
                                                </span>
                                            ) : null}
                                        </span>
                                        {isSelected ? (
                                            <Check
                                                className="h-4 w-4 shrink-0 text-primary"
                                                aria-hidden
                                            />
                                        ) : null}
                                    </button>
                                </li>
                            );
                        })
                    )}
                </ul>
            ) : null}
        </div>
    );
}
