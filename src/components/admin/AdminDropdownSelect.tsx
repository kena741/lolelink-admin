'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
    triggerClassName?: string;
    'aria-label'?: string;
}

interface DropdownPosition {
    left: number;
    width: number;
    maxHeight: number;
    placement: 'top' | 'bottom';
    top?: number;
    bottom?: number;
}

const VIEWPORT_PADDING = 8;
const TRIGGER_GAP = 4;
const MAX_LIST_HEIGHT = 240;

/** Custom form select — matches the admin filter listbox styling. */
export function AdminDropdownSelect({
    value,
    options,
    onChange,
    id,
    placeholder = 'Select',
    disabled = false,
    className,
    triggerClassName,
    'aria-label': ariaLabel,
}: AdminDropdownSelectProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const listboxRef = useRef<HTMLUListElement>(null);
    const listboxId = useId();
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState<DropdownPosition | null>(null);
    const selected = options.find((option) => option.value === value);

    const updatePosition = useCallback(() => {
        const trigger = triggerRef.current;
        if (!trigger) return;

        const rect = trigger.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom - TRIGGER_GAP - VIEWPORT_PADDING;
        const spaceAbove = rect.top - TRIGGER_GAP - VIEWPORT_PADDING;
        const placement: 'top' | 'bottom' =
            spaceBelow < 140 && spaceAbove > spaceBelow ? 'top' : 'bottom';
        const availableSpace = placement === 'top' ? spaceAbove : spaceBelow;
        const maxHeight = Math.max(80, Math.min(MAX_LIST_HEIGHT, availableSpace));
        const width = Math.max(rect.width, 160);
        const maxLeft = Math.max(
            VIEWPORT_PADDING,
            window.innerWidth - width - VIEWPORT_PADDING
        );
        const left = Math.min(Math.max(VIEWPORT_PADDING, rect.left), maxLeft);

        if (placement === 'top') {
            setPosition({
                left,
                width,
                maxHeight,
                placement,
                bottom: window.innerHeight - rect.top + TRIGGER_GAP,
            });
            return;
        }

        setPosition({
            left,
            width,
            maxHeight,
            placement,
            top: rect.bottom + TRIGGER_GAP,
        });
    }, []);

    useEffect(() => {
        if (!open) {
            setPosition(null);
            return;
        }

        updatePosition();

        function handlePointerDown(event: MouseEvent) {
            const target = event.target as Node;
            if (containerRef.current?.contains(target)) return;
            if (listboxRef.current?.contains(target)) return;
            setOpen(false);
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') setOpen(false);
        }

        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', updatePosition);
        document.addEventListener('scroll', updatePosition, true);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', updatePosition);
            document.removeEventListener('scroll', updatePosition, true);
        };
    }, [open, updatePosition]);

    const listbox =
        open && position
            ? createPortal(
                  <ul
                      ref={listboxRef}
                      id={listboxId}
                      role="listbox"
                      style={{
                          position: 'fixed',
                          zIndex: 200,
                          left: position.left,
                          width: position.width,
                          maxHeight: position.maxHeight,
                          ...(position.placement === 'top'
                              ? { bottom: position.bottom }
                              : { top: position.top }),
                      }}
                      className="overflow-auto overscroll-contain rounded-md border border-border bg-card py-1 shadow-lg"
                  >
                      {options.length === 0 ? (
                          <li className="px-3 py-2 text-sm text-muted-foreground">
                              No options
                          </li>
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
                                              <span className="block truncate">
                                                  {option.label}
                                              </span>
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
                  </ul>,
                  document.body
              )
            : null;

    return (
        <div ref={containerRef} className={cn('relative w-full', className)}>
            <button
                ref={triggerRef}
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
                    selected ? 'text-text-primary' : 'text-muted-foreground',
                    triggerClassName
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

            {listbox}
        </div>
    );
}
