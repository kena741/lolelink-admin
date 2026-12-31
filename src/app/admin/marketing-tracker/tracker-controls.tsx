'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowDown,
    ArrowUp,
    ChevronDown,
    Columns3,
    Download,
    Filter,
    Plus,
    Upload,
    X,
} from 'lucide-react';
import { AdminDropdownSelect } from '@/components/admin/AdminDropdownSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type {
    MarketingTrackerBreakdownItem,
    MarketingTrackerColumn,
    MarketingTrackerFilter,
    MarketingTrackerRow,
    MarketingTrackerSort,
    MarketingTrackerSortDirection,
    SheetAnalytics,
} from '@/lib/marketing-tracker';
import {
    columnTypeLabel,
    computeColumnBreakdown,
    createDefaultFilter,
    filterForBreakdownValue,
    filterNeedsValue,
    filterOperatorLabel,
    filterOperatorsForColumnType,
    trackerFilterMatchesBreakdown,
} from '@/lib/marketing-tracker';
import { cn } from '@/lib/utils';

interface ColumnVisibilityDropdownProps {
    columns: MarketingTrackerColumn[];
    hiddenColumnIds: Set<string>;
    onToggleColumn: (columnId: string) => void;
    onShowAllColumns: () => void;
}

export function ColumnVisibilityDropdown({
    columns,
    hiddenColumnIds,
    onToggleColumn,
    onShowAllColumns,
}: ColumnVisibilityDropdownProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const visibleCount = columns.filter((column) => !hiddenColumnIds.has(column.id)).length;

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
        <div ref={containerRef} className="relative w-full sm:w-44">
            <button
                type="button"
                disabled={columns.length === 0}
                aria-haspopup="true"
                aria-expanded={open}
                onClick={() => setOpen((current) => !current)}
                className={cn(
                    'flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-sm shadow-sm transition-colors',
                    'hover:bg-muted/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    'disabled:cursor-not-allowed disabled:opacity-60'
                )}
            >
                <span className="flex min-w-0 items-center gap-2">
                    <Columns3 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">
                        Columns{' '}
                        <span className="tabular-nums text-muted-foreground">
                            {visibleCount}/{columns.length}
                        </span>
                    </span>
                </span>
                <ChevronDown
                    className={cn(
                        'h-4 w-4 shrink-0 text-text-hint transition-transform duration-150',
                        open && 'rotate-180'
                    )}
                    aria-hidden
                />
            </button>

            {open ? (
                <div className="absolute left-0 z-50 mt-1 max-h-80 w-64 overflow-auto rounded-md border border-border bg-card py-1 shadow-lg">
                    <div className="flex items-center justify-between border-b border-border/70 px-3 py-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Visible columns
                        </span>
                        <button
                            type="button"
                            onClick={onShowAllColumns}
                            disabled={hiddenColumnIds.size === 0}
                            className="text-xs font-medium text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Show all
                        </button>
                    </div>
                    <ul className="py-1">
                        {columns.map((column) => {
                            const visible = !hiddenColumnIds.has(column.id);
                            const isLastVisible = visible && visibleCount <= 1;
                            return (
                                <li key={column.id}>
                                    <label
                                        className={cn(
                                            'flex min-h-10 cursor-pointer items-center gap-2.5 px-3 text-sm transition-colors hover:bg-muted/60',
                                            isLastVisible && 'cursor-not-allowed opacity-60'
                                        )}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={visible}
                                            disabled={isLastVisible}
                                            onChange={() => onToggleColumn(column.id)}
                                            className="h-4 w-4 rounded border border-input accent-primary"
                                        />
                                        <span className="min-w-0 flex-1 truncate text-foreground">
                                            {column.label}
                                        </span>
                                        <span className="shrink-0 text-[11px] text-muted-foreground">
                                            {columnTypeLabel(column.column_type)}
                                        </span>
                                    </label>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : null}
        </div>
    );
}

interface TrackerToolbarProps {
    columns: MarketingTrackerColumn[];
    hiddenColumnIds: Set<string>;
    onToggleColumn: (columnId: string) => void;
    onShowAllColumns: () => void;
    filters: MarketingTrackerFilter[];
    onChangeFilters: (filters: MarketingTrackerFilter[]) => void;
    sort: MarketingTrackerSort | null;
    onChangeSort: (sort: MarketingTrackerSort | null) => void;
    resultCount: number;
    totalCount: number;
    onExportCsv: () => void;
    onImportCsv?: () => void;
}

export function TrackerToolbar({
    columns,
    hiddenColumnIds,
    onToggleColumn,
    onShowAllColumns,
    filters,
    onChangeFilters,
    sort,
    onChangeSort,
    resultCount,
    totalCount,
    onExportCsv,
    onImportCsv,
}: TrackerToolbarProps) {
    const [filterPanelOpen, setFilterPanelOpen] = useState(false);
    const columnByKey = useMemo(
        () => new Map(columns.map((column) => [column.key, column])),
        [columns]
    );

    function updateFilter(filterId: string, patch: Partial<MarketingTrackerFilter>) {
        onChangeFilters(
            filters.map((filter) => (filter.id === filterId ? { ...filter, ...patch } : filter))
        );
    }

    function removeFilter(filterId: string) {
        onChangeFilters(filters.filter((filter) => filter.id !== filterId));
    }

    function addFilter() {
        const unusedColumn =
            columns.find((column) => !filters.some((filter) => filter.columnKey === column.key)) ??
            columns[0];
        if (!unusedColumn) return;
        onChangeFilters([...filters, createDefaultFilter(unusedColumn)]);
        setFilterPanelOpen(true);
    }

    function changeFilterColumn(filterId: string, nextColumnKey: string) {
        const nextColumn = columnByKey.get(nextColumnKey);
        if (!nextColumn) return;
        onChangeFilters(
            filters.map((filter) =>
                filter.id === filterId
                    ? createDefaultFilter(nextColumn, filter.id)
                    : filter
            )
        );
    }

    function changeFilterOperator(filterId: string, operator: string) {
        const nextOperator = operator as MarketingTrackerFilter['operator'];
        onChangeFilters(
            filters.map((filter) => {
                if (filter.id !== filterId) return filter;
                if (!filterNeedsValue(nextOperator)) {
                    const { value: _value, ...withoutValue } = filter;
                    return { ...withoutValue, operator: nextOperator };
                }
                return {
                    ...filter,
                    operator: nextOperator,
                    value: filter.value ?? '',
                };
            })
        );
    }

    function toggleSortDirection() {
        if (!sort) return;
        const nextDirection: MarketingTrackerSortDirection =
            sort.direction === 'asc' ? 'desc' : 'asc';
        onChangeSort({ ...sort, direction: nextDirection });
    }

    return (
        <div className="mb-4 space-y-2.5">
            <div className="flex flex-wrap items-end gap-2">
                <ColumnVisibilityDropdown
                    columns={columns}
                    hiddenColumnIds={hiddenColumnIds}
                    onToggleColumn={onToggleColumn}
                    onShowAllColumns={onShowAllColumns}
                />

                <div className="flex w-full items-center gap-1.5 sm:w-auto">
                    <div className="min-w-0 flex-1 sm:w-44">
                        <AdminDropdownSelect
                            aria-label="Sort by column"
                            value={sort?.columnId ?? ''}
                            options={[
                                { value: '', label: 'Manual order' },
                                ...columns.map((column) => ({
                                    value: column.id,
                                    label: `Sort: ${column.label}`,
                                })),
                            ]}
                            onChange={(columnId) => {
                                if (!columnId) {
                                    onChangeSort(null);
                                    return;
                                }
                                onChangeSort({
                                    columnId,
                                    direction: sort?.columnId === columnId ? sort.direction : 'asc',
                                });
                            }}
                            disabled={columns.length === 0}
                        />
                    </div>
                    <button
                        type="button"
                        onClick={toggleSortDirection}
                        disabled={!sort}
                        aria-label={
                            sort?.direction === 'desc'
                                ? 'Sort descending (click for ascending)'
                                : 'Sort ascending (click for descending)'
                        }
                        title={sort?.direction === 'desc' ? 'Descending' : 'Ascending'}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-input bg-background text-muted-foreground shadow-sm transition-colors hover:bg-muted/60 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {sort?.direction === 'desc' ? (
                            <ArrowDown className="h-4 w-4" aria-hidden />
                        ) : (
                            <ArrowUp className="h-4 w-4" aria-hidden />
                        )}
                    </button>
                </div>

                <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    onClick={() => setFilterPanelOpen((current) => !current)}
                    aria-expanded={filterPanelOpen}
                    disabled={columns.length === 0}
                >
                    <Filter className="mr-1.5 h-4 w-4" aria-hidden />
                    Filters
                    {filters.length > 0 ? (
                        <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground">
                            {filters.length}
                        </span>
                    ) : null}
                </Button>

                {onImportCsv ? (
                    <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        onClick={onImportCsv}
                    >
                        <Upload className="mr-1.5 h-4 w-4" aria-hidden />
                        Import CSV
                    </Button>
                ) : null}

                <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    onClick={onExportCsv}
                    disabled={resultCount === 0}
                >
                    <Download className="mr-1.5 h-4 w-4" aria-hidden />
                    Export CSV
                </Button>

                <p className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                    {resultCount === totalCount
                        ? `${totalCount} leads`
                        : `${resultCount} of ${totalCount} leads`}
                </p>
            </div>

            {filters.length > 0 && !filterPanelOpen ? (
                <div className="flex flex-wrap items-center gap-1.5">
                    {filters.map((filter) => {
                        const column = columnByKey.get(filter.columnKey);
                        if (!column) return null;
                        const valueLabel =
                            filter.value && filterNeedsValue(filter.operator)
                                ? ` ${filter.value}`
                                : '';
                        return (
                            <span
                                key={filter.id}
                                className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted/50 py-1 pl-2.5 pr-1 text-xs text-foreground"
                            >
                                <span className="truncate">
                                    <span className="font-medium">{column.label}</span>{' '}
                                    {filterOperatorLabel(filter.operator).toLowerCase()}
                                    {valueLabel}
                                </span>
                                <button
                                    type="button"
                                    aria-label={`Remove ${column.label} filter`}
                                    onClick={() => removeFilter(filter.id)}
                                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <X className="h-3 w-3" aria-hidden />
                                </button>
                            </span>
                        );
                    })}
                    <button
                        type="button"
                        onClick={() => onChangeFilters([])}
                        className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                    >
                        Clear all
                    </button>
                </div>
            ) : null}

            {filterPanelOpen ? (
                <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                        <div>
                            <p className="text-sm font-semibold text-foreground">Filters</p>
                            <p className="text-xs text-muted-foreground">
                                Show leads that match every filter below.
                            </p>
                        </div>
                        {filters.length > 0 ? (
                            <button
                                type="button"
                                onClick={() => onChangeFilters([])}
                                className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                            >
                                Clear all
                            </button>
                        ) : null}
                    </div>

                    {filters.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
                            No filters applied. Narrow the sheet by any column to analyze a segment.
                        </p>
                    ) : (
                        <div className="space-y-2">
                            {filters.map((filter) => {
                                const column = columnByKey.get(filter.columnKey) ?? columns[0];
                                if (!column) return null;
                                const needsValue = filterNeedsValue(filter.operator);
                                const operators = filterOperatorsForColumnType(column.column_type);
                                return (
                                    <div
                                        key={filter.id}
                                        className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center"
                                    >
                                        <AdminDropdownSelect
                                            aria-label="Filter column"
                                            value={column.key}
                                            options={columns.map((candidate) => ({
                                                value: candidate.key,
                                                label: candidate.label,
                                            }))}
                                            onChange={(nextColumnKey) =>
                                                changeFilterColumn(filter.id, nextColumnKey)
                                            }
                                        />
                                        <AdminDropdownSelect
                                            aria-label="Filter operator"
                                            value={filter.operator}
                                            options={operators}
                                            onChange={(operator) =>
                                                changeFilterOperator(filter.id, operator)
                                            }
                                        />
                                        {needsValue ? (
                                            column.column_type === 'dropdown' ? (
                                                <AdminDropdownSelect
                                                    aria-label={`${column.label} filter value`}
                                                    value={filter.value ?? ''}
                                                    placeholder="Select option"
                                                    options={[
                                                        ...(column.options ?? []).map((option) => ({
                                                            value: option,
                                                            label: option,
                                                        })),
                                                        ...(filter.value &&
                                                        !(column.options ?? []).includes(filter.value)
                                                            ? [
                                                                  {
                                                                      value: filter.value,
                                                                      label: filter.value,
                                                                  },
                                                              ]
                                                            : []),
                                                    ]}
                                                    onChange={(value) =>
                                                        updateFilter(filter.id, { value })
                                                    }
                                                />
                                            ) : (
                                                <Input
                                                    aria-label={`${column.label} filter value`}
                                                    type={column.column_type === 'date' ? 'date' : 'text'}
                                                    value={filter.value ?? ''}
                                                    onChange={(event) =>
                                                        updateFilter(filter.id, {
                                                            value: event.target.value,
                                                        })
                                                    }
                                                    placeholder={
                                                        column.column_type === 'date'
                                                            ? undefined
                                                            : 'Enter a value'
                                                    }
                                                    className="h-10 bg-background"
                                                />
                                            )
                                        ) : (
                                            <div className="hidden sm:block" aria-hidden />
                                        )}
                                        <button
                                            type="button"
                                            aria-label={`Remove ${column.label} filter`}
                                            onClick={() => removeFilter(filter.id)}
                                            className="inline-flex h-10 w-10 items-center justify-center justify-self-end rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <X className="h-4 w-4" aria-hidden />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <div className="mt-3">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={addFilter}
                            disabled={columns.length === 0}
                        >
                            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                            Add filter
                        </Button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

interface ColumnBreakdownPanelProps {
    columns: MarketingTrackerColumn[];
    selectedColumnId: string;
    onSelectColumn: (columnId: string) => void;
    rows: MarketingTrackerRow[];
    analytics: SheetAnalytics;
    activeFilters: MarketingTrackerFilter[];
    loading: boolean;
    onToggleBreakdownFilter: (
        column: MarketingTrackerColumn,
        item: MarketingTrackerBreakdownItem
    ) => void;
    onClose: () => void;
}

export function ColumnBreakdownPanel({
    columns,
    selectedColumnId,
    onSelectColumn,
    rows,
    analytics,
    activeFilters,
    loading,
    onToggleBreakdownFilter,
    onClose,
}: ColumnBreakdownPanelProps) {
    const selectedColumn =
        columns.find((column) => column.id === selectedColumnId) ?? columns[0] ?? null;
    const breakdown = useMemo(
        () => (selectedColumn ? computeColumnBreakdown(rows, selectedColumn) : []),
        [rows, selectedColumn]
    );

    if (loading) {
        return (
            <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
                Loading analysis…
            </div>
        );
    }

    if (!selectedColumn) return null;

    const showAssigneeCards = selectedColumn.key === 'assignee' && analytics.assignees.length > 0;

    return (
        <div className="rounded-xl border border-border bg-card">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Analyze column</h3>
                    <p className="text-xs text-muted-foreground">
                        Distribution across the current filtered leads. Select a value to filter.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1 sm:w-52">
                        <AdminDropdownSelect
                            aria-label="Analysis column"
                            value={selectedColumn.id}
                            options={columns.map((column) => ({
                                value: column.id,
                                label: column.label,
                                description: columnTypeLabel(column.column_type),
                            }))}
                            onChange={onSelectColumn}
                        />
                    </div>
                    <button
                        type="button"
                        aria-label="Close analysis"
                        onClick={onClose}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <X className="h-4 w-4" aria-hidden />
                    </button>
                </div>
            </div>

            <div className="space-y-4 p-4">
                {breakdown.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                        No lead values to summarize for this column yet.
                    </p>
                ) : (
                    <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                        {breakdown.map((item) => {
                            const active = activeFilters.some((filter) =>
                                trackerFilterMatchesBreakdown(filter, selectedColumn, item)
                            );
                            return (
                                <button
                                    key={item.value}
                                    type="button"
                                    onClick={() => onToggleBreakdownFilter(selectedColumn, item)}
                                    aria-pressed={active}
                                    title={
                                        active
                                            ? 'Remove this filter'
                                            : `Filter to ${item.label}`
                                    }
                                    className={cn(
                                        'w-full rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                        active
                                            ? 'border-primary/50 bg-primary/5'
                                            : 'border-border/60 bg-muted/20 hover:bg-muted/50'
                                    )}
                                >
                                    <div className="mb-1.5 flex items-baseline justify-between gap-3">
                                        <span className="truncate text-sm font-medium text-foreground">
                                            {item.label}
                                        </span>
                                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                            {item.count} · {item.share}%
                                        </span>
                                    </div>
                                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                        <div
                                            className={cn(
                                                'h-full rounded-full transition-all duration-200',
                                                item.value === '__empty__'
                                                    ? 'bg-muted-foreground/40'
                                                    : 'bg-primary'
                                            )}
                                            style={{ width: `${item.share}%` }}
                                        />
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}

                {showAssigneeCards ? (
                    <div>
                        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Assignee performance
                        </h4>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {analytics.assignees.map((assignee) => (
                                <div
                                    key={assignee.assignee}
                                    className="rounded-lg border border-border/60 bg-muted/20 p-3"
                                >
                                    <div className="mb-3 flex items-baseline justify-between gap-2">
                                        <span className="truncate text-sm font-medium text-foreground">
                                            {assignee.assignee}
                                        </span>
                                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                            {assignee.leads} leads
                                        </span>
                                    </div>
                                    <div className="space-y-2.5">
                                        <div>
                                            <div className="mb-1 flex justify-between text-xs">
                                                <span className="text-muted-foreground">
                                                    Contacted
                                                </span>
                                                <span className="tabular-nums text-foreground">
                                                    {assignee.contacted} · {assignee.contactRate}%
                                                </span>
                                            </div>
                                            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className="h-full rounded-full bg-primary transition-all duration-200"
                                                    style={{ width: `${assignee.contactRate}%` }}
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <div className="mb-1 flex justify-between text-xs">
                                                <span className="text-muted-foreground">
                                                    Onboarded
                                                </span>
                                                <span className="tabular-nums text-foreground">
                                                    {assignee.onboarded} · {assignee.onboardRate}%
                                                </span>
                                            </div>
                                            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                                                    style={{ width: `${assignee.onboardRate}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : null}
            </div>
        </div>
    );
}
