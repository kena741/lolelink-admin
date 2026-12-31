'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Plus, Trash2, ChevronDown } from 'lucide-react';
import AdminPageHeader from '@/components/AdminPageHeader';
import { AdminDropdownSelect } from '@/components/admin/AdminDropdownSelect';
import { adminFetch } from '@/lib/admin-api';
import {
    AdminErrorAlert,
    AdminLoadingRow,
    AdminSearchInput,
    AdminShell,
    AdminStatCard,
} from '@/components/admin/admin-layout';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type {
    MarketingTrackerBreakdownItem,
    MarketingTrackerCellValue,
    MarketingTrackerColumn,
    MarketingTrackerColumnType,
    MarketingTrackerFilter,
    MarketingTrackerRow,
    MarketingTrackerSheet,
    MarketingTrackerSort,
} from '@/lib/marketing-tracker';
import {
    buildTrackerCsv,
    cellSaveTimerKey,
    clampColumnWidthPx,
    columnTypeLabel,
    computeSheetAnalytics,
    createLocalId,
    defaultTrackerSheetNameFromFile,
    filterForBreakdownValue,
    filterTrackerColumnsForSheet,
    filterTrackerRows,
    formatDropdownOptionsInput,
    isLocalId,
    isPhantomRowId,
    nextUniqueColumnKey,
    normalizeColumnType,
    parseDropdownOptionsInput,
    parseTrackerCsv,
    PHANTOM_ROW_ID,
    pruneDropdownOptionValues,
    resolveColumnWidthPx,
    slugifyColumnLabel,
    sortTrackerRows,
    stripColumnKeyFromValues,
    mergeSavedRowWithLocalValues,
    trackerFilterMatchesBreakdown,
    type TrackerCsvImport,
    validateDropdownOptions,
} from '@/lib/marketing-tracker';
import { cn } from '@/lib/utils';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';
import {
    MobileAddLeadModePicker,
    MobileColdCallLeadFlow,
    readMobileAddLeadMode,
    writeMobileAddLeadMode,
    type MobileAddLeadMode,
} from './mobile-add-lead';
import {
    ColumnBreakdownPanel,
    TrackerToolbar,
} from './tracker-controls';

const gridIconButtonClassName =
    'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const ROW_GUTTER_PX = 36;

interface DeleteConfirmState {
    kind: 'row' | 'column' | 'sheet';
    id: string;
    title: string;
    description: string;
}

interface CsvImportPreview {
    fileName: string;
    sheetName: string;
    parsed: TrackerCsvImport;
}

type RawTrackerRecord = Record<string, unknown>;

function normalizeTrackerSheet(raw: RawTrackerRecord): MarketingTrackerSheet {
    return {
        id: String(raw.id ?? ''),
        name: String(raw.name ?? ''),
        position: Number(raw.position ?? 0),
        created_at: String(raw.created_at ?? raw.createdAt ?? ''),
    };
}

function normalizeTrackerColumn(raw: RawTrackerRecord, fallbackSheetId = ''): MarketingTrackerColumn {
    const rawType = String(raw.column_type ?? raw.columnType ?? 'text');
    const columnType = normalizeColumnType(rawType) ?? 'text';
    const rawWidth = raw.width_px ?? raw.widthPx;
    const rawOptions = raw.options;
    const options = Array.isArray(rawOptions)
        ? rawOptions
              .filter((option): option is string => typeof option === 'string')
              .map((option) => option.trim())
              .filter(Boolean)
        : [];
    return {
        id: String(raw.id ?? ''),
        sheet_id: String(raw.sheet_id ?? raw.sheetId ?? fallbackSheetId),
        key: String(raw.key ?? ''),
        label: String(raw.label ?? ''),
        column_type: columnType,
        position: Number(raw.position ?? 0),
        is_system: Boolean(raw.is_system ?? raw.isSystem ?? false),
        width_px: typeof rawWidth === 'number' && Number.isFinite(rawWidth) ? rawWidth : null,
        options,
        created_at: String(raw.created_at ?? raw.createdAt ?? ''),
    };
}

function normalizeTrackerRow(raw: RawTrackerRecord, fallbackSheetId = ''): MarketingTrackerRow {
    const rawValues = raw.values;
    const values =
        rawValues && typeof rawValues === 'object' && !Array.isArray(rawValues)
            ? (rawValues as Record<string, MarketingTrackerCellValue>)
            : {};
    return {
        id: String(raw.id ?? ''),
        sheet_id: String(raw.sheet_id ?? raw.sheetId ?? fallbackSheetId),
        position: Number(raw.position ?? 0),
        values,
        created_at: String(raw.created_at ?? raw.createdAt ?? ''),
        updated_at: String(raw.updated_at ?? raw.updatedAt ?? ''),
    };
}

function cellDisplayValue(value: MarketingTrackerCellValue): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return value;
}

const DROPDOWN_CLEAR_VALUE = '__clear__';

function DropdownOptionsField({
    id,
    value,
    onChange,
    disabled = false,
}: {
    id: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
}) {
    return (
        <div className="space-y-2">
            <Label htmlFor={id}>Dropdown options</Label>
            <textarea
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                rows={4}
                disabled={disabled}
                placeholder={'New\nContacted\nFollow up'}
                className="min-h-24 w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm text-card-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <p className="text-xs text-muted-foreground">
                Enter one option per line (or separate with commas). Up to 50 options.
            </p>
        </div>
    );
}

interface TrackerCellEditorProps {
    column: MarketingTrackerColumn;
    value: MarketingTrackerCellValue;
    onChange: (value: MarketingTrackerCellValue) => void;
    filled?: boolean;
}

function TrackerCellEditor({
    column,
    value,
    onChange,
    filled = false,
    readOnly = false,
    form = false,
}: TrackerCellEditorProps & { readOnly?: boolean; form?: boolean }) {
    if (column.column_type === 'boolean') {
        const checked = value === true;
        return (
            <label
                className={cn(
                    'flex min-h-11 items-center gap-3 px-2',
                    form && 'rounded-md border border-input bg-card px-3',
                    readOnly ? 'cursor-default' : 'cursor-pointer'
                )}
            >
                <input
                    type="checkbox"
                    checked={checked}
                    disabled={readOnly}
                    onChange={(event) => onChange(event.target.checked)}
                    className="h-5 w-5 rounded border border-input accent-primary focus:ring-2 focus:ring-ring/40"
                />
                <span className="text-sm text-muted-foreground">{checked ? 'Yes' : 'No'}</span>
            </label>
        );
    }

    if (column.column_type === 'date') {
        const dateValue = typeof value === 'string' ? value : '';
        return (
            <Input
                type="date"
                value={dateValue}
                readOnly={readOnly}
                disabled={readOnly}
                onChange={(event) => onChange(event.target.value || null)}
                className={cn(
                    'h-11 shadow-none focus-visible:ring-1',
                    form ? 'border border-input bg-card px-3' : 'border-0 bg-transparent px-2'
                )}
            />
        );
    }

    if (column.column_type === 'dropdown') {
        const selectedValue = typeof value === 'string' ? value : '';
        const configuredOptions = column.options ?? [];
        const options = [
            ...configuredOptions.map((option) => ({ value: option, label: option })),
            ...(selectedValue && !configuredOptions.includes(selectedValue)
                ? [{ value: selectedValue, label: selectedValue }]
                : []),
            ...(selectedValue ? [{ value: DROPDOWN_CLEAR_VALUE, label: 'Clear' }] : []),
        ];
        return (
            <div className={cn('min-w-0 w-full', form ? '' : 'px-1 py-0.5')}>
                <AdminDropdownSelect
                    aria-label={column.label}
                    value={selectedValue}
                    placeholder="—"
                    options={options}
                    onChange={(nextValue) =>
                        onChange(nextValue === DROPDOWN_CLEAR_VALUE ? null : nextValue)
                    }
                    disabled={readOnly}
                    triggerClassName={cn(
                        'shadow-none',
                        form
                            ? 'h-11 border-input bg-card px-3'
                            : filled
                              ? 'h-9 border-0 bg-muted px-2'
                              : 'h-9 border-0 bg-transparent px-2 hover:bg-muted/50'
                    )}
                />
            </div>
        );
    }

    const textCellClassName = form
        ? 'min-h-11 min-w-0 w-full rounded-md border border-input bg-card px-3 shadow-none outline-none focus-visible:ring-2 focus-visible:ring-ring/40'
        : filled
          ? 'h-9 min-w-0 w-full border-0 bg-muted px-2 shadow-none outline-none ring-0 focus:border-0 focus:bg-muted focus:outline-none focus:ring-0 focus-visible:border-0 focus-visible:ring-0'
          : 'h-9 min-w-0 w-full border-0 bg-transparent px-2 shadow-none outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0 focus-visible:border-0 focus-visible:ring-0';

    const textValue = typeof value === 'string' ? value : '';
    if (column.key === 'note') {
        return (
            <textarea
                value={textValue}
                readOnly={readOnly}
                onChange={(event) => onChange(event.target.value)}
                rows={form ? 3 : 2}
                className={cn(
                    'min-w-0 w-full resize-y overflow-hidden px-2 py-2 text-sm',
                    form
                        ? 'min-h-24 rounded-md border border-input bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40'
                        : `min-h-9 rounded-none ${textCellClassName}`
                )}
            />
        );
    }

    return (
        <Input
            value={textValue}
            readOnly={readOnly}
            onChange={(event) => onChange(event.target.value)}
            className={textCellClassName}
        />
    );
}

interface MobileLeadCardsProps {
    columns: MarketingTrackerColumn[];
    rows: MarketingTrackerRow[];
    titleKey: string | null;
    canWrite: boolean;
    expandRowId?: string | null;
    onChange: (rowId: string, columnKey: string, value: MarketingTrackerCellValue) => void;
    onDeleteRow: (rowId: string) => void;
    onAddLead: () => void;
    rowKey?: (rowId: string) => string;
}

function MobileLeadCards({
    columns,
    rows,
    titleKey,
    canWrite,
    expandRowId = null,
    onChange,
    onDeleteRow,
    onAddLead,
    rowKey = (rowId) => rowId,
}: MobileLeadCardsProps) {
    const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
    const [seenExpandRowId, setSeenExpandRowId] = useState<string | null>(expandRowId);

    if (expandRowId !== seenExpandRowId) {
        setSeenExpandRowId(expandRowId);
        if (expandRowId) setExpandedRowId(expandRowId);
    }

    if (columns.length === 0) {
        return (
            <div className="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground md:hidden">
                Empty sheet — add a column to start tracking leads.
            </div>
        );
    }

    const previewColumns = columns
        .filter((column) => column.key !== titleKey)
        .slice(0, 2);

    return (
        <div className="space-y-2 md:hidden">
            {canWrite ? (
                <button
                    type="button"
                    onClick={onAddLead}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-4 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <Plus className="h-4 w-4" />
                    Add lead
                </button>
            ) : null}

            {rows.length === 0 ? (
                <div className="rounded-xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
                    No leads yet.
                </div>
            ) : null}

            {rows.map((row) => {
                const isExpanded = rowKey(expandedRowId ?? '') === rowKey(row.id);
                const title =
                    (titleKey ? cellDisplayValue(row.values[titleKey]) : '') || 'Untitled lead';

                return (
                    <article
                        key={rowKey(row.id)}
                        data-row-id={row.id}
                        className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
                    >
                        <div className="flex items-center gap-2 px-3 py-2.5">
                            <button
                                type="button"
                                onClick={() =>
                                    setExpandedRowId((current) =>
                                        rowKey(current ?? '') === rowKey(row.id) ? null : row.id
                                    )
                                }
                                className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                aria-expanded={isExpanded}
                            >
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    Lead
                                </p>
                                <h3 className="truncate text-sm font-semibold text-foreground">{title}</h3>
                                {!isExpanded ? (
                                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                        {previewColumns
                                            .map((column) => {
                                                const value = cellDisplayValue(row.values[column.key]);
                                                return value ? `${column.label}: ${value}` : null;
                                            })
                                            .filter(Boolean)
                                            .join(' · ') || 'No other details yet'}
                                    </p>
                                ) : null}
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    setExpandedRowId((current) =>
                                        rowKey(current ?? '') === rowKey(row.id) ? null : row.id
                                    )
                                }
                                className="inline-flex h-9 shrink-0 items-center rounded-lg border border-indigo-200 bg-white px-3 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                            >
                                {isExpanded ? (canWrite ? 'Done' : 'Hide') : canWrite ? 'Edit' : 'View'}
                            </button>
                        </div>

                        {isExpanded ? (
                            <div className="space-y-3 border-t border-border/70 p-4">
                                {canWrite ? (
                                    <div className="flex items-center justify-end">
                                        <button
                                            type="button"
                                            aria-label="Delete lead"
                                            onClick={() => onDeleteRow(row.id)}
                                            className={cn(
                                                gridIconButtonClassName,
                                                'h-10 w-10 hover:bg-destructive/10 hover:text-destructive'
                                            )}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    </div>
                                ) : null}
                                {columns.map((column, columnIndex) => (
                                    <div
                                        key={`${rowKey(row.id)}-${column.id}`}
                                        className="space-y-1.5"
                                        data-cell-key={column.key}
                                        data-first-cell={columnIndex === 0 ? 'true' : undefined}
                                    >
                                        <Label className="text-xs font-medium text-muted-foreground">
                                            {column.label}
                                        </Label>
                                        <TrackerCellEditor
                                            column={column}
                                            value={row.values[column.key] ?? null}
                                            onChange={(value) => onChange(row.id, column.key, value)}
                                            form
                                            readOnly={!canWrite}
                                        />
                                    </div>
                                ))}
                            </div>
                        ) : null}
                    </article>
                );
            })}
        </div>
    );
}

interface ColumnHeaderProps {
    column: MarketingTrackerColumn;
    widthPx: number;
    isSticky: boolean;
    onResize: (columnId: string, widthPx: number, persist?: boolean) => void;
    onEdit?: (columnId: string) => void;
    onDelete?: (columnId: string) => void;
}

function ColumnHeader({ column, widthPx, isSticky, onResize, onEdit, onDelete }: ColumnHeaderProps) {
    function handleResizeStart(event: React.MouseEvent<HTMLButtonElement>) {
        if (!onEdit && !onDelete) return;
        event.preventDefault();
        event.stopPropagation();

        const startX = event.clientX;
        const startWidth = widthPx;

        function handleMouseMove(moveEvent: MouseEvent) {
            onResize(column.id, clampColumnWidthPx(startWidth + moveEvent.clientX - startX));
        }

        function handleMouseUp(moveEvent: MouseEvent) {
            onResize(column.id, clampColumnWidthPx(startWidth + moveEvent.clientX - startX), true);
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        }

        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
    }

    return (
        <th
            style={{
                width: widthPx,
                minWidth: widthPx,
                maxWidth: widthPx,
                ...(isSticky ? { left: ROW_GUTTER_PX } : {}),
            }}
            className={`group relative overflow-hidden border-b border-r border-border/60 px-2 py-2 text-left text-xs font-medium text-muted-foreground ${
                isSticky ? 'sticky z-45 bg-muted' : 'bg-muted'
            }`}
        >
            <div className="flex min-w-0 items-center gap-1 pr-2">
                <span className="min-w-0 flex-1 truncate">{column.label}</span>
                {onEdit ? (
                    <button
                        type="button"
                        aria-label={`Edit ${column.label} column`}
                        onClick={(event) => {
                            event.stopPropagation();
                            onEdit(column.id);
                        }}
                        className={cn(
                            gridIconButtonClassName,
                            'h-6 w-6 shrink-0 hover:bg-muted hover:text-foreground md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100'
                        )}
                    >
                        <Pencil className="h-3.5 w-3.5" />
                    </button>
                ) : null}
                {onDelete ? (
                    <button
                        type="button"
                        aria-label={`Delete ${column.label} column`}
                        onClick={(event) => {
                            event.stopPropagation();
                            onDelete(column.id);
                        }}
                        className={cn(
                            gridIconButtonClassName,
                            'h-6 w-6 shrink-0 hover:bg-destructive/10 hover:text-destructive md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100'
                        )}
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                    </button>
                ) : null}
            </div>
            <button
                type="button"
                aria-label={`Resize ${column.label} column`}
                onMouseDown={handleResizeStart}
                className="absolute right-0 top-0 z-40 h-full w-2 cursor-col-resize touch-none border-0 bg-transparent p-0 hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
        </th>
    );
}

function SheetMetricsSection({
    sheetName,
    loading,
    analytics,
    allRowsCount,
    open,
    onToggle,
    columns,
    analysisColumnId,
    onAnalysisColumnChange,
    rows,
    activeFilters,
    onToggleBreakdownFilter,
    breakdownPanelOpen,
    onBreakdownPanelOpen,
    onBreakdownPanelClose,
}: {
    sheetName: string | null;
    loading: boolean;
    analytics: ReturnType<typeof computeSheetAnalytics>;
    allRowsCount: number;
    open: boolean;
    onToggle: () => void;
    columns: MarketingTrackerColumn[];
    analysisColumnId: string;
    onAnalysisColumnChange: (columnId: string) => void;
    rows: MarketingTrackerRow[];
    activeFilters: MarketingTrackerFilter[];
    onToggleBreakdownFilter: (
        column: MarketingTrackerColumn,
        item: MarketingTrackerBreakdownItem
    ) => void;
    breakdownPanelOpen: boolean;
    onBreakdownPanelOpen: () => void;
    onBreakdownPanelClose: () => void;
}) {
    const title = sheetName ? `${sheetName} metrics` : 'Sheet metrics';
    const isFiltered = analytics.total !== allRowsCount;

    return (
        <section className="mb-4 space-y-3 sm:mb-6 sm:space-y-4">
            <button
                type="button"
                onClick={onToggle}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left md:hidden"
                aria-expanded={open}
            >
                <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">{title}</span>
                    <span className="block text-xs text-muted-foreground">
                        {loading
                            ? 'Loading…'
                            : `${analytics.total}${isFiltered ? ` of ${allRowsCount}` : ''} leads · ${analytics.contacted} contacted · ${analytics.onboarded} onboarded`}
                    </span>
                </span>
                <ChevronDown
                    className={cn(
                        'h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-150',
                        open && 'rotate-180'
                    )}
                    aria-hidden
                />
            </button>

            <p className="hidden text-sm font-medium text-muted-foreground md:block">
                {title}
                {isFiltered ? ` · showing ${analytics.total} of ${allRowsCount} leads` : ''}
            </p>

            <div className={cn(!open && 'hidden', 'space-y-3 md:block md:space-y-4')}>
                <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4 lg:gap-4">
                    <AdminStatCard title="Total Leads" value={loading ? '…' : String(analytics.total)} />
                    <AdminStatCard
                        title="Contacted"
                        value={loading ? '…' : String(analytics.contacted)}
                        valueClassName="text-primary"
                    />
                    <AdminStatCard
                        title="Onboarded"
                        value={loading ? '…' : String(analytics.onboarded)}
                        valueClassName="text-emerald-600"
                    />
                    <AdminStatCard
                        title="Pending Contact"
                        value={loading ? '…' : String(analytics.pendingContact)}
                        valueClassName="text-amber-600"
                    />
                </div>
                <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4 lg:gap-4">
                    <AdminStatCard
                        title="Contact Rate"
                        value={loading ? '…' : `${analytics.contactRate}%`}
                    />
                    <AdminStatCard
                        title="Onboard Rate"
                        value={loading ? '…' : `${analytics.onboardRate}%`}
                    />
                    <AdminStatCard title="Trainers" value={loading ? '…' : String(analytics.trainers)} />
                    <AdminStatCard
                        title="Unassigned"
                        value={loading ? '…' : String(analytics.unassigned)}
                        valueClassName="text-muted-foreground"
                    />
                </div>
                {breakdownPanelOpen ? (
                    <ColumnBreakdownPanel
                        columns={columns}
                        selectedColumnId={analysisColumnId}
                        onSelectColumn={onAnalysisColumnChange}
                        rows={rows}
                        analytics={analytics}
                        activeFilters={activeFilters}
                        loading={loading}
                        onToggleBreakdownFilter={onToggleBreakdownFilter}
                        onClose={onBreakdownPanelClose}
                    />
                ) : !loading && columns.length > 0 ? (
                    <button
                        type="button"
                        onClick={onBreakdownPanelOpen}
                        className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        Analyze by column
                    </button>
                ) : null}
            </div>
        </section>
    );
}

export default function MarketingTrackerPage() {
    const { canWriteCatalog } = useAdminPermissions();
    const [sheets, setSheets] = useState<MarketingTrackerSheet[]>([]);
    const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
    const [mobileExpandRowId, setMobileExpandRowId] = useState<string | null>(null);
    const [mobileAddMode, setMobileAddMode] = useState<MobileAddLeadMode>('cold_call');
    const [mobileAddFlowOpen, setMobileAddFlowOpen] = useState(false);
    const [mobileAddModeReady, setMobileAddModeReady] = useState(false);
    const [columns, setColumns] = useState<MarketingTrackerColumn[]>([]);
    const [rows, setRows] = useState<MarketingTrackerRow[]>([]);
    const [initialLoading, setInitialLoading] = useState(true);
    const [sheetLoading, setSheetLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [addColumnOpen, setAddColumnOpen] = useState(false);
    const [addSheetOpen, setAddSheetOpen] = useState(false);
    const [csvImportPreview, setCsvImportPreview] = useState<CsvImportPreview | null>(null);
    const [csvImporting, setCsvImporting] = useState(false);
    const [csvImportProgress, setCsvImportProgress] = useState('');
    const csvFileInputRef = useRef<HTMLInputElement>(null);
    const [newSheetName, setNewSheetName] = useState('');
    const [newColumnLabel, setNewColumnLabel] = useState('');
    const [newColumnType, setNewColumnType] = useState<MarketingTrackerColumnType>('text');
    const [newColumnOptions, setNewColumnOptions] = useState('');
    const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
    const [editingColumnLabel, setEditingColumnLabel] = useState('');
    const [editingColumnType, setEditingColumnType] = useState<MarketingTrackerColumnType>('text');
    const [editingColumnOptions, setEditingColumnOptions] = useState('');
    const [editingColumnSaving, setEditingColumnSaving] = useState(false);
    const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
    const [editingSheetName, setEditingSheetName] = useState('');
    const [hiddenColumnIds, setHiddenColumnIds] = useState<Set<string>>(new Set());
    const [filters, setFilters] = useState<MarketingTrackerFilter[]>([]);
    const [sort, setSort] = useState<MarketingTrackerSort | null>(null);
    const [analysisColumnId, setAnalysisColumnId] = useState<string>('');
    const [analysisOpen, setAnalysisOpen] = useState(false);
    const [metricsOpen, setMetricsOpen] = useState(false);
    const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState | null>(null);
    const [deleteConfirmLoading, setDeleteConfirmLoading] = useState(false);
    const pendingFocusRowId = useRef<string | null>(null);
    const pendingFocusColumnKey = useRef<string | null>(null);
    const phantomPromotedRowId = useRef<string | null>(null);
    const saveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
    const pendingCellSaves = useRef<
        Map<string, { rowId: string; columnKey: string; value: MarketingTrackerCellValue }>
    >(new Map());
    const rowPatchChains = useRef<Map<string, Promise<void>>>(new Map());
    const inflightCellSaves = useRef(0);
    const [unsavedCount, setUnsavedCount] = useState(0);
    const widthSaveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
    const rowCreatePromises = useRef<Map<string, Promise<string>>>(new Map());
    const resolvedRowIds = useRef<Map<string, string>>(new Map());
    const rowClientKeys = useRef<Map<string, string>>(new Map());
    const sheetCreatePromises = useRef<Map<string, Promise<string>>>(new Map());
    const coldCallDirtyRef = useRef(false);

    const refreshUnsavedCount = useCallback(() => {
        setUnsavedCount(
            pendingCellSaves.current.size +
                inflightCellSaves.current +
                rowCreatePromises.current.size +
                (coldCallDirtyRef.current ? 1 : 0)
        );
    }, []);

    const loadTracker = useCallback(async (sheetId?: string | null, options?: { initial?: boolean }) => {
        const isInitial = options?.initial ?? false;
        if (isInitial) setInitialLoading(true);
        else setSheetLoading(true);
        setError(null);
        try {
            const queryParam = sheetId ? `?sheet_id=${encodeURIComponent(sheetId)}` : '';
            const response = await adminFetch(`/api/admin/marketing-tracker${queryParam}`);
            const payload = (await response.json()) as {
                sheets?: RawTrackerRecord[];
                activeSheetId?: string | null;
                active_sheet_id?: string | null;
                columns?: RawTrackerRecord[];
                rows?: RawTrackerRecord[];
                error?: string;
                detail?: string;
            };
            if (!response.ok) {
                throw new Error(payload.error || payload.detail || 'Failed to load marketing tracker');
            }
            const nextActiveSheetId = payload.activeSheetId ?? payload.active_sheet_id ?? null;
            setSheets((payload.sheets ?? []).map(normalizeTrackerSheet));
            setActiveSheetId(nextActiveSheetId);
            setColumns(
                filterTrackerColumnsForSheet(
                    (payload.columns ?? []).map((col) =>
                        normalizeTrackerColumn(col, nextActiveSheetId ?? '')
                    ),
                    nextActiveSheetId
                )
            );
            setRows(
                (payload.rows ?? []).map((row) =>
                    normalizeTrackerRow(row, nextActiveSheetId ?? '')
                )
            );
            setHiddenColumnIds(new Set());
            setFilters([]);
            setSort(null);
            setAnalysisColumnId('');
        } catch (loadError: unknown) {
            const message = loadError instanceof Error ? loadError.message : 'Failed to load marketing tracker';
            setError(message);
        } finally {
            if (isInitial) setInitialLoading(false);
            else setSheetLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadTracker(null, { initial: true });
    }, [loadTracker]);

    useEffect(() => {
        phantomPromotedRowId.current = null;
    }, [activeSheetId, query]);

    const resolveSheetId = useCallback(async (sheetId: string): Promise<string> => {
        if (!isLocalId(sheetId)) return sheetId;
        const pending = sheetCreatePromises.current.get(sheetId);
        if (!pending) return sheetId;
        return pending;
    }, []);

    const resolveRowId = useCallback(async (rowId: string): Promise<string> => {
        if (!isLocalId(rowId)) return rowId;
        const mapped = resolvedRowIds.current.get(rowId);
        if (mapped) return mapped;
        const pending = rowCreatePromises.current.get(rowId);
        if (!pending) return rowId;
        return pending;
    }, []);

    const patchCell = useCallback(
        async (rowId: string, columnKey: string, value: MarketingTrackerCellValue) => {
            if (!canWriteCatalog) return;
            const resolvedRowId = await resolveRowId(rowId);
            const prev = rowPatchChains.current.get(resolvedRowId) ?? Promise.resolve();
            const run = prev
                .catch(() => undefined)
                .then(async () => {
                    inflightCellSaves.current += 1;
                    refreshUnsavedCount();
                    try {
                        const response = await adminFetch(`/api/admin/marketing-tracker/rows/${resolvedRowId}`,
                            {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ values: { [columnKey]: value } }),
                            }
                        );
                        const payload = (await response.json()) as {
                            row?: RawTrackerRecord;
                            id?: string;
                            error?: string;
                            detail?: string;
                        };
                        if (!response.ok) {
                            throw new Error(payload.error || payload.detail || 'Failed to save cell');
                        }
                        const rawSaved =
                            payload.row ??
                            (payload.id ? (payload as unknown as RawTrackerRecord) : null);
                        if (rawSaved) {
                            const saved = normalizeTrackerRow(rawSaved, activeSheetId ?? '');
                            setRows((current) =>
                                current.map((row) => {
                                    if (row.id !== rowId && row.id !== resolvedRowId) return row;
                                    return {
                                        ...saved,
                                        values: { ...saved.values, ...row.values },
                                    };
                                })
                            );
                        }
                    } finally {
                        inflightCellSaves.current = Math.max(0, inflightCellSaves.current - 1);
                        refreshUnsavedCount();
                    }
                });
            rowPatchChains.current.set(resolvedRowId, run);
            await run;
        },
        [canWriteCatalog, refreshUnsavedCount, resolveRowId]
    );

    const flushPendingSaves = useCallback(async () => {
        const pending = [...pendingCellSaves.current.values()];
        for (const timer of saveTimers.current.values()) clearTimeout(timer);
        saveTimers.current.clear();
        pendingCellSaves.current.clear();
        refreshUnsavedCount();

        await Promise.all(
            pending.map(({ rowId, columnKey, value }) =>
                patchCell(rowId, columnKey, value).catch((saveError: unknown) => {
                    const message =
                        saveError instanceof Error ? saveError.message : 'Failed to save cell';
                    setError(message);
                })
            )
        );

        const creates = [...rowCreatePromises.current.values()];
        if (creates.length > 0) {
            await Promise.allSettled(creates);
        }
        refreshUnsavedCount();
    }, [patchCell, refreshUnsavedCount]);

    async function handleSelectSheet(sheetId: string) {
        if (sheetId === activeSheetId || isLocalId(sheetId)) return;
        if (unsavedCount > 0) {
            await flushPendingSaves();
            if (
                coldCallDirtyRef.current &&
                !window.confirm('Cold call draft is not saved to the database. Switch sheet anyway?')
            ) {
                return;
            }
        }
        setQuery('');
        void loadTracker(sheetId);
    }

    useEffect(() => {
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (unsavedCount <= 0) return;
            void flushPendingSaves();
            event.preventDefault();
            event.returnValue = '';
        };
        const onHidden = () => {
            if (unsavedCount > 0) void flushPendingSaves();
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        window.addEventListener('pagehide', onHidden);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') onHidden();
        });
        return () => {
            window.removeEventListener('beforeunload', onBeforeUnload);
            window.removeEventListener('pagehide', onHidden);
        };
    }, [flushPendingSaves, unsavedCount]);

    useEffect(() => {
        if (!pendingFocusRowId.current) return;
        const rowId = pendingFocusRowId.current;
        const columnKey = pendingFocusColumnKey.current;
        const rowRoot = document.querySelector<HTMLElement>(`[data-row-id="${rowId}"]`);
        const active = document.activeElement;
        if (rowRoot && active instanceof HTMLElement && rowRoot.contains(active)) {
            pendingFocusRowId.current = null;
            pendingFocusColumnKey.current = null;
            return;
        }
        const columnSelector = columnKey
            ? `[data-cell-key="${columnKey}"]`
            : '[data-first-cell="true"]';
        const cell = document.querySelector<HTMLElement>(
            `[data-row-id="${rowId}"] ${columnSelector} input, [data-row-id="${rowId}"] ${columnSelector} textarea`
        );
        cell?.focus();
        if (phantomPromotedRowId.current === rowId) {
            phantomPromotedRowId.current = null;
        }
        pendingFocusRowId.current = null;
        pendingFocusColumnKey.current = null;
    }, [rows]);

    useEffect(() => {
        setHiddenColumnIds((current) => {
            const valid = new Set(
                [...current].filter((id) => columns.some((column) => column.id === id))
            );
            if (columns.length > 0 && valid.size >= columns.length) {
                valid.delete(columns[0].id);
            }
            if (
                valid.size === current.size &&
                [...valid].every((id) => current.has(id))
            ) {
                return current;
            }
            return valid;
        });
        setFilters((current) => {
            const next = current.filter((filter) =>
                columns.some((column) => column.key === filter.columnKey)
            );
            return next.length === current.length ? current : next;
        });
        setSort((current) =>
            current && columns.some((column) => column.id === current.columnId) ? current : null
        );
        setAnalysisColumnId((current) => {
            if (columns.some((column) => column.id === current)) return current;
            return columns.find((column) => column.key === 'assignee')?.id ?? columns[0]?.id ?? '';
        });
    }, [columns]);

    const visibleColumns = useMemo(
        () => columns.filter((column) => !hiddenColumnIds.has(column.id)),
        [columns, hiddenColumnIds]
    );
    const displayedColumns = visibleColumns.length > 0 ? visibleColumns : columns;

    const filteredRows = useMemo(() => {
        const matched = filterTrackerRows(rows, columns, query, filters);
        const sortColumn = sort
            ? columns.find((column) => column.id === sort.columnId) ?? null
            : null;
        return sortTrackerRows(matched, sortColumn, sort?.direction ?? 'asc');
    }, [rows, columns, query, filters, sort]);

    const displayRows = useMemo(() => {
        if (columns.length === 0 || query.trim() || filters.length > 0) return filteredRows;
        const phantomRow: MarketingTrackerRow = {
            id: PHANTOM_ROW_ID,
            sheet_id: activeSheetId ?? '',
            position: rows.length + 1,
            values: {},
            created_at: '',
            updated_at: '',
        };
        return [...filteredRows, phantomRow];
    }, [filteredRows, columns.length, query, filters.length, activeSheetId, rows.length]);

    const getRowClientKey = useCallback((rowId: string) => {
        return rowClientKeys.current.get(rowId) ?? rowId;
    }, []);
    const analytics = useMemo(() => computeSheetAnalytics(filteredRows), [filteredRows]);
    const activeSheetName = sheets.find((sheet) => sheet.id === activeSheetId)?.name ?? null;
    const metricsLoading = initialLoading || sheetLoading;

    const stickyColumnKey =
        displayedColumns.find((column) => column.key === 'business_name')?.key ??
        displayedColumns[0]?.key ??
        null;

    const handleToggleColumnVisibility = useCallback(
        (columnId: string) => {
            setHiddenColumnIds((current) => {
                const next = new Set(current);
                if (next.has(columnId)) {
                    next.delete(columnId);
                    return next;
                }
                const visibleRemaining = columns.filter(
                    (column) => column.id !== columnId && !next.has(column.id)
                ).length;
                if (visibleRemaining === 0) return current;
                next.add(columnId);
                return next;
            });
        },
        [columns]
    );

    const handleShowAllColumns = useCallback(() => {
        setHiddenColumnIds(new Set());
    }, []);

    const handleToggleBreakdownFilter = useCallback(
        (column: MarketingTrackerColumn, item: MarketingTrackerBreakdownItem) => {
            setFilters((current) => {
                const isActive = current.some(
                    (filter) =>
                        filter.columnKey === column.key &&
                        trackerFilterMatchesBreakdown(filter, column, item)
                );
                if (isActive) {
                    return current.filter(
                        (filter) =>
                            !(
                                filter.columnKey === column.key &&
                                trackerFilterMatchesBreakdown(filter, column, item)
                            )
                    );
                }
                return [
                    ...current.filter((filter) => filter.columnKey !== column.key),
                    filterForBreakdownValue(column, item),
                ];
            });
        },
        []
    );

    const handleExportCsv = useCallback(() => {
        if (filteredRows.length === 0 || displayedColumns.length === 0) return;
        const csv = buildTrackerCsv(displayedColumns, filteredRows);
        const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const safeSheetName = (activeSheetName ?? 'marketing-tracker')
            .trim()
            .replace(/[^a-z0-9]+/gi, '-')
            .replace(/^-+|-+$/g, '')
            .toLowerCase();
        const link = document.createElement('a');
        link.href = url;
        link.download = `${safeSheetName || 'marketing-tracker'}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }, [activeSheetName, displayedColumns, filteredRows]);

    const columnWidths = useMemo(() => {
        const widths = new Map<string, number>();
        for (const column of columns) {
            widths.set(column.id, resolveColumnWidthPx(column));
        }
        return widths;
    }, [columns]);

    const saveColumnWidth = useCallback(async (columnId: string, widthPx: number) => {
        if (!canWriteCatalog) return;
        if (isLocalId(columnId)) return;
        const response = await adminFetch(`/api/admin/marketing-tracker/columns/${columnId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ width_px: widthPx }),
        });
        const payload = (await response.json().catch(() => null)) as {
            column?: RawTrackerRecord;
            id?: string;
            error?: string;
            detail?: string;
        } | null;
        if (!response.ok) {
            throw new Error(payload?.error || payload?.detail || 'Failed to save column width');
        }
        const rawColumn =
            payload?.column ??
            (payload?.id ? (payload as unknown as RawTrackerRecord) : null);
        if (rawColumn) {
            const savedColumn = normalizeTrackerColumn(rawColumn, activeSheetId ?? '');
            setColumns((current) =>
                current.map((column) => (column.id === columnId ? savedColumn : column))
            );
        }
    }, [canWriteCatalog]);

    const handleColumnResize = useCallback(
        (columnId: string, widthPx: number, persist = false) => {
            if (!canWriteCatalog) return;
            setColumns((current) =>
                current.map((column) =>
                    column.id === columnId ? { ...column, width_px: widthPx } : column
                )
            );

            if (!persist) return;

            const existing = widthSaveTimers.current.get(columnId);
            if (existing) clearTimeout(existing);

            widthSaveTimers.current.set(
                columnId,
                setTimeout(() => {
                    void saveColumnWidth(columnId, widthPx).catch((saveError: unknown) => {
                        const message =
                            saveError instanceof Error ? saveError.message : 'Failed to save column width';
                        setError(message);
                    });
                    widthSaveTimers.current.delete(columnId);
                }, 300)
            );
        },
        [canWriteCatalog, saveColumnWidth]
    );

    const insertRowAfter = useCallback(
        (
            afterRowId: string | null,
            initialValues?: Record<string, MarketingTrackerCellValue>,
            focusColumnKey?: string,
            options?: { atStart?: boolean }
        ): string => {
            if (!canWriteCatalog) return '';
            if (!activeSheetId) return '';
            setError(null);

            const atStart = options?.atStart === true;
            const tempId = createLocalId();
            const now = new Date().toISOString();
            rowClientKeys.current.set(tempId, tempId);
            let insertPosition = rows.length + 1;
            let insertIndex = rows.length;

            if (atStart) {
                insertPosition = 1;
                insertIndex = 0;
            } else if (afterRowId) {
                const afterIndex = rows.findIndex((row) => row.id === afterRowId);
                if (afterIndex >= 0) {
                    insertPosition = rows[afterIndex].position + 1;
                    insertIndex = afterIndex + 1;
                }
            }

            const optimisticRow: MarketingTrackerRow = {
                id: tempId,
                sheet_id: activeSheetId,
                position: insertPosition,
                values: initialValues ?? {},
                created_at: now,
                updated_at: now,
            };

            setRows((current) => {
                const next = current.map((row) =>
                    row.position >= insertPosition ? { ...row, position: row.position + 1 } : row
                );
                next.splice(insertIndex, 0, optimisticRow);
                return [...next].sort((left, right) => left.position - right.position);
            });

            pendingFocusRowId.current = tempId;
            pendingFocusColumnKey.current =
                focusColumnKey ?? columns[0]?.key ?? null;

            const createPromise = (async () => {
                const sheetId = await resolveSheetId(activeSheetId);
                const body: { sheet_id: string; after_row_id?: string; at_start?: boolean } = {
                    sheet_id: sheetId,
                };
                if (atStart) {
                    body.at_start = true;
                } else if (afterRowId) {
                    const resolvedAfterId = await resolveRowId(afterRowId);
                    if (!isLocalId(resolvedAfterId)) {
                        body.after_row_id = resolvedAfterId;
                    }
                }

                const response = await adminFetch('/api/admin/marketing-tracker/rows', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        sheetId,
                        values: {},
                    }),
                });
                const payload = (await response.json()) as {
                    row?: RawTrackerRecord;
                    id?: string;
                    error?: string;
                    detail?: string;
                };
                const rawCreated =
                    payload.row ?? (payload.id ? (payload as unknown as RawTrackerRecord) : null);
                if (!response.ok || !rawCreated) {
                    throw new Error(payload.error || payload.detail || 'Failed to add row');
                }

                let savedRow = normalizeTrackerRow(rawCreated, sheetId);
                if (initialValues && Object.keys(initialValues).length > 0) {
                    const patchResponse = await adminFetch(`/api/admin/marketing-tracker/rows/${savedRow.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ values: initialValues }),
                    });
                    const patchPayload = (await patchResponse.json()) as {
                        row?: RawTrackerRecord;
                        id?: string;
                        error?: string;
                        detail?: string;
                    };
                    const rawPatched =
                        patchPayload.row ??
                        (patchPayload.id ? (patchPayload as unknown as RawTrackerRecord) : null);
                    if (!patchResponse.ok || !rawPatched) {
                        throw new Error(patchPayload.error || patchPayload.detail || 'Failed to save row');
                    }
                    savedRow = normalizeTrackerRow(rawPatched, sheetId);
                }

                setRows((current) =>
                    [...current.map((row) =>
                        row.id === tempId ? mergeSavedRowWithLocalValues(savedRow, row) : row
                    )].sort((left, right) => left.position - right.position)
                );
                resolvedRowIds.current.set(tempId, savedRow.id);
                rowClientKeys.current.set(savedRow.id, rowClientKeys.current.get(tempId) ?? tempId);
                if (pendingFocusRowId.current === tempId) {
                    pendingFocusRowId.current = savedRow.id;
                }
                if (phantomPromotedRowId.current === tempId) {
                    phantomPromotedRowId.current = savedRow.id;
                }
                setMobileExpandRowId((current) => (current === tempId ? savedRow.id : current));
                return savedRow.id;
            })();

            rowCreatePromises.current.set(tempId, createPromise);
            void createPromise.catch((addError: unknown) => {
                if (phantomPromotedRowId.current === tempId) {
                    phantomPromotedRowId.current = null;
                }
                setMobileExpandRowId((current) => (current === tempId ? null : current));
                setRows((current) =>
                    current
                        .filter((row) => row.id !== tempId)
                        .map((row, index) => ({ ...row, position: index + 1 }))
                );
                const message = addError instanceof Error ? addError.message : 'Failed to add row';
                setError(message);
            }).finally(() => {
                rowCreatePromises.current.delete(tempId);
            });

            return tempId;
        },
        [canWriteCatalog, activeSheetId, columns, rows, resolveRowId, resolveSheetId]
    );

    const applyRowCellSave = useCallback(
        (rowId: string, columnKey: string, value: MarketingTrackerCellValue) => {
            if (!canWriteCatalog) return;
            setRows((current) =>
                current.map((row) =>
                    row.id === rowId
                        ? { ...row, values: { ...row.values, [columnKey]: value } }
                        : row
                )
            );

            const timerKey = cellSaveTimerKey(rowId, columnKey);
            pendingCellSaves.current.set(timerKey, { rowId, columnKey, value });
            refreshUnsavedCount();

            const existing = saveTimers.current.get(timerKey);
            if (existing) clearTimeout(existing);

            saveTimers.current.set(
                timerKey,
                setTimeout(() => {
                    pendingCellSaves.current.delete(timerKey);
                    saveTimers.current.delete(timerKey);
                    refreshUnsavedCount();
                    void patchCell(rowId, columnKey, value).catch((saveError: unknown) => {
                        const message =
                            saveError instanceof Error ? saveError.message : 'Failed to save cell';
                        setError(message);
                    });
                }, 400)
            );
        },
        [canWriteCatalog, patchCell, refreshUnsavedCount]
    );

    const scheduleSave = useCallback(
        (rowId: string, columnKey: string, value: MarketingTrackerCellValue) => {
            if (isPhantomRowId(rowId)) {
                const promotedRowId = phantomPromotedRowId.current;
                if (promotedRowId) {
                    applyRowCellSave(promotedRowId, columnKey, value);
                    return;
                }

                const isEmpty = value === null || value === '' || value === false;
                if (isEmpty) return;

                const tempId = insertRowAfter(
                    rows.length > 0 ? rows[rows.length - 1].id : null,
                    { [columnKey]: value },
                    columnKey
                );
                if (tempId) phantomPromotedRowId.current = tempId;
                return;
            }

            applyRowCellSave(rowId, columnKey, value);
        },
        [applyRowCellSave, insertRowAfter, rows]
    );

    useEffect(() => {
        setMobileAddMode(readMobileAddLeadMode());
        setMobileAddModeReady(true);
    }, []);

    function handleMobileAddModeChange(mode: MobileAddLeadMode) {
        setMobileAddMode(mode);
        writeMobileAddLeadMode(mode);
    }

    function handleAddMobileLead() {
        if (!canWriteCatalog || columns.length === 0) return;
        if (mobileAddMode === 'cold_call') {
            setMobileAddFlowOpen(true);
            return;
        }
        const newId = insertRowAfter(null, undefined, undefined, { atStart: true });
        if (!newId) return;
        setMobileExpandRowId(newId);
    }

    function handleCreateColdCallLead(
        values: Record<string, MarketingTrackerCellValue>
    ): Promise<string> {
        if (!canWriteCatalog || columns.length === 0) {
            return Promise.reject(new Error('Cannot save lead'));
        }
        const tempId = insertRowAfter(null, values, undefined, { atStart: true });
        const pending = rowCreatePromises.current.get(tempId);
        if (!pending) return Promise.reject(new Error('Failed to start save'));
        refreshUnsavedCount();
        return pending.then(
            (id) => {
                rowCreatePromises.current.delete(tempId);
                coldCallDirtyRef.current = false;
                refreshUnsavedCount();
                return id;
            },
            (err: unknown) => {
                rowCreatePromises.current.delete(tempId);
                refreshUnsavedCount();
                throw err;
            }
        );
    }

    const handleColdCallDirtyChange = useCallback(
        (dirty: boolean) => {
            coldCallDirtyRef.current = dirty;
            refreshUnsavedCount();
        },
        [refreshUnsavedCount]
    );

    async function handleDeleteRow(rowId: string) {
        if (!canWriteCatalog) return;
        if (isPhantomRowId(rowId)) return;
        setError(null);

        if (isLocalId(rowId)) {
            setRows((current) => current.filter((row) => row.id !== rowId));
            rowCreatePromises.current.delete(rowId);
            return;
        }

        try {
            const response = await adminFetch(`/api/admin/marketing-tracker/rows/${rowId}`, { method: 'DELETE' });
            const payload = (await response.json().catch(() => null)) as { error?: string; detail?: string } | null;
            if (!response.ok) throw new Error(payload?.error || payload?.detail || 'Failed to delete row');
            setRows((current) => current.filter((row) => row.id !== rowId));
        } catch (deleteError: unknown) {
            const message = deleteError instanceof Error ? deleteError.message : 'Failed to delete row';
            setError(message);
        }
    }

    function requestDeleteRow(rowId: string) {
        if (isPhantomRowId(rowId)) return;
        setDeleteConfirm({
            kind: 'row',
            id: rowId,
            title: 'Delete row?',
            description: 'This row will be permanently removed from the sheet.',
        });
    }

    async function handleDeleteColumn(columnId: string) {
        if (!canWriteCatalog) return;
        const column = columns.find((candidate) => candidate.id === columnId);
        if (!column) return;
        setError(null);

        if (isLocalId(columnId)) {
            setColumns((current) => current.filter((candidate) => candidate.id !== columnId));
            return;
        }

        const previousColumns = columns;
        const previousRows = rows;
        setColumns((current) => current.filter((candidate) => candidate.id !== columnId));
        setRows((current) =>
            current.map((row) => ({
                ...row,
                values: stripColumnKeyFromValues(row.values, column.key),
            }))
        );

        try {
            const response = await adminFetch(`/api/admin/marketing-tracker/columns/${columnId}`, {
                method: 'DELETE',
            });
            const payload = (await response.json().catch(() => null)) as { error?: string; detail?: string } | null;
            if (!response.ok) throw new Error(payload?.error || payload?.detail || 'Failed to delete column');
        } catch (deleteError: unknown) {
            setColumns(previousColumns);
            setRows(previousRows);
            const message = deleteError instanceof Error ? deleteError.message : 'Failed to delete column';
            setError(message);
        }
    }

    function requestDeleteColumn(columnId: string) {
        const column = columns.find((candidate) => candidate.id === columnId);
        if (!column) return;
        setDeleteConfirm({
            kind: 'column',
            id: columnId,
            title: `Delete "${column.label}"?`,
            description: 'All values in this column will be permanently removed.',
        });
    }

    function startColumnEdit(columnId: string) {
        if (!canWriteCatalog) return;
        const column = columns.find((candidate) => candidate.id === columnId);
        if (!column) return;
        setError(null);
        setEditingColumnId(column.id);
        setEditingColumnLabel(column.label);
        setEditingColumnType(column.column_type);
        setEditingColumnOptions(formatDropdownOptionsInput(column.options));
    }

    function cancelColumnEdit() {
        if (editingColumnSaving) return;
        setEditingColumnId(null);
        setEditingColumnLabel('');
        setEditingColumnOptions('');
    }

    async function handleSaveColumnEdit() {
        if (!canWriteCatalog || !editingColumnId) return;
        const column = columns.find((candidate) => candidate.id === editingColumnId);
        if (!column) {
            cancelColumnEdit();
            return;
        }
        const label = editingColumnLabel.trim();
        if (!label) {
            setError('Column name is required');
            return;
        }
        const nextType = editingColumnType;
        const nextOptions =
            nextType === 'dropdown' ? parseDropdownOptionsInput(editingColumnOptions) : [];
        if (nextType === 'dropdown') {
            const optionsError = validateDropdownOptions(nextOptions);
            if (optionsError) {
                setError(optionsError);
                return;
            }
        }
        const optionsChanged =
            nextType === 'dropdown' &&
            (nextOptions.length !== column.options.length ||
                nextOptions.some((option, index) => option !== column.options[index]));
        if (label === column.label && nextType === column.column_type && !optionsChanged) {
            setEditingColumnId(null);
            return;
        }

        const typeChanged = nextType !== column.column_type;
        if ((typeChanged || optionsChanged) && unsavedCount > 0) {
            await flushPendingSaves();
        }
        const previousColumns = columns;
        const previousRows = rows;
        setError(null);
        setEditingColumnSaving(true);
        setColumns((current) =>
            current.map((candidate) =>
                candidate.id === column.id
                    ? { ...candidate, label, column_type: nextType, options: nextOptions }
                    : candidate
            )
        );
        if (typeChanged) {
            setRows((current) =>
                current.map((row) => ({
                    ...row,
                    values: stripColumnKeyFromValues(row.values, column.key),
                }))
            );
        } else if (optionsChanged) {
            setRows((current) =>
                current.map((row) => ({
                    ...row,
                    values: pruneDropdownOptionValues(row.values, column.key, nextOptions),
                }))
            );
        }

        try {
            if (isLocalId(column.id)) {
                setEditingColumnId(null);
                setEditingColumnLabel('');
                setEditingColumnOptions('');
                return;
            }
            const response = await adminFetch(`/api/admin/marketing-tracker/columns/${column.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ label, columnType: nextType, options: nextOptions }),
            });
            const payload = (await response.json().catch(() => null)) as {
                column?: RawTrackerRecord;
                id?: string;
                error?: string;
                detail?: string;
            } | null;
            const rawColumn =
                payload?.column ??
                (payload?.id ? (payload as unknown as RawTrackerRecord) : null);
            if (!response.ok || !rawColumn) {
                throw new Error(
                    payload?.error || payload?.detail || 'Failed to update column'
                );
            }
            const savedColumn = normalizeTrackerColumn(rawColumn, activeSheetId ?? '');
            setColumns((current) =>
                current.map((candidate) => (candidate.id === column.id ? savedColumn : candidate))
            );
            setEditingColumnId(null);
            setEditingColumnLabel('');
            setEditingColumnOptions('');
        } catch (updateError: unknown) {
            setColumns(previousColumns);
            setRows(previousRows);
            const message =
                updateError instanceof Error ? updateError.message : 'Failed to update column';
            setError(message);
        } finally {
            setEditingColumnSaving(false);
        }
    }

    function startSheetRename(sheetId: string, currentName: string) {
        setEditingSheetId(sheetId);
        setEditingSheetName(currentName);
    }

    function cancelSheetRename() {
        setEditingSheetId(null);
        setEditingSheetName('');
    }

    async function commitSheetRename(sheetId: string) {
        if (!canWriteCatalog) return;
        const trimmed = editingSheetName.trim();
        const sheet = sheets.find((candidate) => candidate.id === sheetId);
        if (!sheet) {
            cancelSheetRename();
            return;
        }
        if (!trimmed || trimmed === sheet.name) {
            cancelSheetRename();
            return;
        }

        setError(null);
        const previousName = sheet.name;
        setSheets((current) =>
            current.map((candidate) =>
                candidate.id === sheetId ? { ...candidate, name: trimmed } : candidate
            )
        );
        cancelSheetRename();

        if (isLocalId(sheetId)) return;

        try {
            const response = await adminFetch(`/api/admin/marketing-tracker/sheets/${sheetId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: trimmed }),
            });
            const payload = (await response.json()) as {
                sheet?: RawTrackerRecord;
                id?: string;
                error?: string;
                detail?: string;
            };
            const rawSheet =
                payload.sheet ?? (payload.id ? (payload as unknown as RawTrackerRecord) : null);
            if (!response.ok || !rawSheet) {
                throw new Error(payload.error || payload.detail || 'Failed to rename sheet');
            }
            const savedSheet = normalizeTrackerSheet(rawSheet);
            setSheets((current) =>
                current.map((candidate) => (candidate.id === sheetId ? savedSheet : candidate))
            );
        } catch (renameError: unknown) {
            setSheets((current) =>
                current.map((candidate) =>
                    candidate.id === sheetId ? { ...candidate, name: previousName } : candidate
                )
            );
            const message = renameError instanceof Error ? renameError.message : 'Failed to rename sheet';
            setError(message);
        }
    }

    async function handleDeleteSheet(sheetId: string) {
        if (!canWriteCatalog) return;
        if (sheets.length <= 1) {
            setError('Cannot delete the last sheet');
            return;
        }
        const sheet = sheets.find((candidate) => candidate.id === sheetId);
        if (!sheet) return;
        setError(null);

        if (isLocalId(sheetId)) {
            setSheets((current) => {
                const remaining = current.filter((candidate) => candidate.id !== sheetId);
                if (activeSheetId === sheetId) {
                    const fallback = remaining[0];
                    setActiveSheetId(fallback?.id ?? null);
                    setColumns([]);
                    setRows([]);
                    if (fallback) void loadTracker(fallback.id);
                }
                return remaining;
            });
            sheetCreatePromises.current.delete(sheetId);
            return;
        }

        const previousSheets = sheets;
        const wasActive = activeSheetId === sheetId;
        const remaining = sheets.filter((candidate) => candidate.id !== sheetId);
        const fallback = remaining[0];

        setSheets(remaining);
        if (wasActive && fallback) {
            setActiveSheetId(fallback.id);
            void loadTracker(fallback.id);
        } else if (wasActive) {
            setActiveSheetId(null);
            setColumns([]);
            setRows([]);
        }

        try {
            const response = await adminFetch(`/api/admin/marketing-tracker/sheets/${sheetId}`, {
                method: 'DELETE',
            });
            const payload = (await response.json().catch(() => null)) as { error?: string; detail?: string } | null;
            if (!response.ok) throw new Error(payload?.error || payload?.detail || 'Failed to delete sheet');
        } catch (deleteError: unknown) {
            setSheets(previousSheets);
            if (wasActive) {
                setActiveSheetId(sheetId);
                void loadTracker(sheetId);
            }
            const message = deleteError instanceof Error ? deleteError.message : 'Failed to delete sheet';
            setError(message);
        }
    }

    function requestDeleteSheet(sheetId: string) {
        if (sheets.length <= 1) {
            setError('Cannot delete the last sheet');
            return;
        }
        const sheet = sheets.find((candidate) => candidate.id === sheetId);
        if (!sheet) return;
        setDeleteConfirm({
            kind: 'sheet',
            id: sheetId,
            title: `Delete "${sheet.name}"?`,
            description: 'This sheet and all of its columns and rows will be permanently removed.',
        });
    }

    async function confirmDelete() {
        if (!deleteConfirm || deleteConfirmLoading) return;
        setDeleteConfirmLoading(true);
        try {
            if (deleteConfirm.kind === 'row') {
                await handleDeleteRow(deleteConfirm.id);
            } else if (deleteConfirm.kind === 'column') {
                await handleDeleteColumn(deleteConfirm.id);
            } else {
                await handleDeleteSheet(deleteConfirm.id);
            }
            setDeleteConfirm(null);
        } finally {
            setDeleteConfirmLoading(false);
        }
    }

    function handleAddColumn() {
        if (!canWriteCatalog) return;
        if (!activeSheetId) return;
        const label = newColumnLabel.trim();
        if (!label) {
            setError('Column name is required');
            return;
        }

        const columnType = normalizeColumnType(newColumnType);
        if (!columnType) {
            setError('Invalid column type');
            return;
        }
        const columnOptions =
            columnType === 'dropdown' ? parseDropdownOptionsInput(newColumnOptions) : [];
        if (columnType === 'dropdown') {
            const optionsError = validateDropdownOptions(columnOptions);
            if (optionsError) {
                setError(optionsError);
                return;
            }
        }
        const columnTypeParam = newColumnType;

        setError(null);
        const tempId = createLocalId();
        const now = new Date().toISOString();
        const optimisticColumn: MarketingTrackerColumn = {
            id: tempId,
            sheet_id: activeSheetId,
            key: nextUniqueColumnKey(columns, slugifyColumnLabel(label)),
            label,
            column_type: columnType,
            position: columns.length + 1,
            is_system: false,
            width_px: null,
            options: columnOptions,
            created_at: now,
        };

        setColumns((current) => [...current, optimisticColumn]);
        setNewColumnLabel('');
        setNewColumnType('text');
        setNewColumnOptions('');
        setAddColumnOpen(false);

        void (async () => {
            try {
                const sheetId = await resolveSheetId(activeSheetId);
                const response = await adminFetch('/api/admin/marketing-tracker/columns', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        sheetId,
                        key: optimisticColumn.key,
                        label,
                        columnType: columnTypeParam,
                        options: columnOptions,
                    }),
                });
                const payload = (await response.json()) as {
                    column?: RawTrackerRecord;
                    id?: string;
                    error?: string;
                    detail?: string;
                };
                const rawColumn =
                    payload.column ??
                    (payload.id ? (payload as unknown as RawTrackerRecord) : null);
                if (!response.ok || !rawColumn) {
                    throw new Error(payload.error || payload.detail || 'Failed to add column');
                }
                const savedColumn = normalizeTrackerColumn(rawColumn, sheetId);
                setColumns((current) =>
                    current.map((column) => (column.id === tempId ? savedColumn : column))
                );
                if (savedColumn.key !== optimisticColumn.key) {
                    setRows((current) =>
                        current.map((row) => {
                            if (!(optimisticColumn.key in row.values)) return row;
                            const nextValues = { ...row.values };
                            const movedValue = nextValues[optimisticColumn.key];
                            delete nextValues[optimisticColumn.key];
                            return {
                                ...row,
                                values: { ...nextValues, [savedColumn.key]: movedValue },
                            };
                        })
                    );
                }
            } catch (addError: unknown) {
                setColumns((current) => current.filter((column) => column.id !== tempId));
                const message = addError instanceof Error ? addError.message : 'Failed to add column';
                setError(message);
            }
        })();
    }

    function handleAddSheet() {
        if (!canWriteCatalog) return;
        const name = newSheetName.trim() || `Sheet ${sheets.length + 1}`;
        setError(null);

        const tempSheetId = createLocalId();
        const now = new Date().toISOString();
        const optimisticSheet: MarketingTrackerSheet = {
            id: tempSheetId,
            name,
            position: sheets.length + 1,
            created_at: now,
        };

        setSheets((current) => [...current, optimisticSheet]);
        setActiveSheetId(tempSheetId);
        setColumns([]);
        setRows([]);
        setQuery('');
        setHiddenColumnIds(new Set());
        setFilters([]);
        setSort(null);
        setAnalysisColumnId('');
        setNewSheetName('');
        setAddSheetOpen(false);

        const createPromise = (async () => {
            const response = await adminFetch('/api/admin/marketing-tracker/sheets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
            const payload = (await response.json()) as {
                sheet?: RawTrackerRecord;
                id?: string;
                columns?: RawTrackerRecord[];
                rows?: RawTrackerRecord[];
                error?: string;
                detail?: string;
            };
            const rawSheet =
                payload.sheet ?? (payload.id ? (payload as unknown as RawTrackerRecord) : null);
            if (!response.ok || !rawSheet) {
                throw new Error(payload.error || payload.detail || 'Failed to add sheet');
            }
            const savedSheet = normalizeTrackerSheet(rawSheet);

            setSheets((current) =>
                current.map((sheet) => (sheet.id === tempSheetId ? savedSheet : sheet))
            );
            setActiveSheetId((current) => (current === tempSheetId ? savedSheet.id : current));
            if (payload.columns || payload.rows) {
                setColumns((current) => {
                    const pendingLocal = current.filter(
                        (column) => column.sheet_id === tempSheetId
                    );
                    if (pendingLocal.length > 0) {
                        return current.map((column) =>
                            column.sheet_id === tempSheetId
                                ? { ...column, sheet_id: savedSheet.id }
                                : column
                        );
                    }
                    return filterTrackerColumnsForSheet(
                        (payload.columns ?? []).map((c) =>
                            normalizeTrackerColumn(c, savedSheet.id)
                        ),
                        savedSheet.id
                    );
                });
                setRows((current) => {
                    const pendingLocal = current.filter((row) => row.sheet_id === tempSheetId);
                    if (pendingLocal.length > 0) {
                        return current.map((row) =>
                            row.sheet_id === tempSheetId
                                ? { ...row, sheet_id: savedSheet.id }
                                : row
                        );
                    }
                    return (payload.rows ?? [])
                        .map((r) => normalizeTrackerRow(r, savedSheet.id))
                        .filter((row) => !savedSheet.id || row.sheet_id === savedSheet.id);
                });
            } else {
                void loadTracker(savedSheet.id);
            }
            return savedSheet.id;
        })();

        sheetCreatePromises.current.set(tempSheetId, createPromise);
        void createPromise.catch((addError: unknown) => {
            setSheets((current) => {
                const remaining = current.filter((sheet) => sheet.id !== tempSheetId);
                setActiveSheetId((activeId) => {
                    if (activeId !== tempSheetId) return activeId;
                    const fallback = remaining[0];
                    if (fallback) void loadTracker(fallback.id);
                    return fallback?.id ?? null;
                });
                if (remaining.length === 0) {
                    setColumns([]);
                    setRows([]);
                }
                return remaining;
            });
            const message = addError instanceof Error ? addError.message : 'Failed to add sheet';
            setError(message);
        }).finally(() => {
            sheetCreatePromises.current.delete(tempSheetId);
        });
    }

    function handleOpenCsvImport() {
        if (!canWriteCatalog || csvImporting) return;
        setError(null);
        if (csvFileInputRef.current) {
            csvFileInputRef.current.value = '';
            csvFileInputRef.current.click();
        }
    }

    async function handleCsvFileChange(event: React.ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
            const text = await file.text();
            const parsed = parseTrackerCsv(text);
            setCsvImportProgress('');
            setCsvImportPreview({
                fileName: file.name,
                sheetName: defaultTrackerSheetNameFromFile(file.name),
                parsed,
            });
        } catch (parseError: unknown) {
            const message =
                parseError instanceof Error ? parseError.message : 'Could not read CSV file';
            setError(`CSV import failed: ${message}`);
        }
    }

    async function handleRunCsvImport() {
        if (!canWriteCatalog || !csvImportPreview || csvImporting) return;
        const sheetName =
            csvImportPreview.sheetName.trim() || `Sheet ${sheets.length + 1}`;
        const { columns: importColumns, rows: importRows } = csvImportPreview.parsed;
        setCsvImporting(true);
        setCsvImportProgress('Creating sheet…');
        setError(null);
        let createdSheetId: string | null = null;

        try {
            const sheetResponse = await adminFetch('/api/admin/marketing-tracker/sheets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: sheetName }),
            });
            const sheetPayload = (await sheetResponse.json()) as {
                sheet?: RawTrackerRecord;
                id?: string;
                error?: string;
                detail?: string;
            };
            const rawSheet =
                sheetPayload.sheet ??
                (sheetPayload.id ? (sheetPayload as unknown as RawTrackerRecord) : null);
            if (!sheetResponse.ok || !rawSheet) {
                throw new Error(
                    sheetPayload.error || sheetPayload.detail || 'Failed to create sheet'
                );
            }
            const savedSheet = normalizeTrackerSheet(rawSheet);
            createdSheetId = savedSheet.id;

            const keyMap = new Map<string, string>();
            for (let index = 0; index < importColumns.length; index += 1) {
                const importColumn = importColumns[index];
                setCsvImportProgress(
                    `Creating column ${index + 1} of ${importColumns.length}…`
                );
                const columnResponse = await adminFetch('/api/admin/marketing-tracker/columns', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        sheetId: savedSheet.id,
                        key: importColumn.key,
                        label: importColumn.label,
                        columnType: importColumn.column_type,
                        options: importColumn.options,
                    }),
                });
                const columnPayload = (await columnResponse.json()) as {
                    column?: RawTrackerRecord;
                    id?: string;
                    key?: string;
                    error?: string;
                    detail?: string;
                };
                const rawColumn =
                    columnPayload.column ??
                    (columnPayload.id ? (columnPayload as unknown as RawTrackerRecord) : null);
                if (!columnResponse.ok || !rawColumn) {
                    throw new Error(
                        columnPayload.error ||
                            columnPayload.detail ||
                            `Failed to create column "${importColumn.label}"`
                    );
                }
                const savedKey =
                    typeof rawColumn.key === 'string' && rawColumn.key
                        ? rawColumn.key
                        : importColumn.key;
                keyMap.set(importColumn.key, savedKey);
            }

            const mappedRows = importRows.map((row) => {
                const values: Record<string, MarketingTrackerCellValue> = {};
                for (const [key, value] of Object.entries(row)) {
                    values[keyMap.get(key) ?? key] = value;
                }
                return values;
            });

            const batchSize = 8;
            for (let start = 0; start < mappedRows.length; start += batchSize) {
                const batch = mappedRows.slice(start, start + batchSize);
                const end = Math.min(start + batch.length, mappedRows.length);
                setCsvImportProgress(`Importing rows ${start + 1}–${end} of ${mappedRows.length}…`);
                const results = await Promise.allSettled(
                    batch.map(async (values) => {
                        const rowResponse = await adminFetch(
                            '/api/admin/marketing-tracker/rows',
                            {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ sheetId: savedSheet.id, values }),
                            }
                        );
                        const rowPayload = (await rowResponse.json().catch(() => ({}))) as {
                            error?: string;
                            detail?: string;
                        };
                        if (!rowResponse.ok) {
                            throw new Error(
                                rowPayload.error || rowPayload.detail || 'Failed to create row'
                            );
                        }
                    })
                );
                const failed = results.find(
                    (result): result is PromiseRejectedResult => result.status === 'rejected'
                );
                if (failed) {
                    const reason = failed.reason;
                    throw reason instanceof Error ? reason : new Error('Failed to import row');
                }
            }

            await loadTracker(savedSheet.id);
            setCsvImportPreview(null);
        } catch (importError: unknown) {
            let rollbackFailed = false;
            if (createdSheetId) {
                try {
                    const deleteResponse = await adminFetch(
                        `/api/admin/marketing-tracker/sheets/${createdSheetId}`,
                        { method: 'DELETE' }
                    );
                    if (!deleteResponse.ok) rollbackFailed = true;
                } catch {
                    rollbackFailed = true;
                }
            }
            await loadTracker(rollbackFailed ? createdSheetId : null);
            setCsvImportPreview(null);
            const message =
                importError instanceof Error ? importError.message : 'Failed to import CSV';
            setError(
                rollbackFailed
                    ? `CSV import failed after creating a partial sheet: ${message}`
                    : `CSV import failed: ${message}`
            );
        } finally {
            setCsvImporting(false);
            setCsvImportProgress('');
        }
    }

    const editingColumn = editingColumnId
        ? columns.find((column) => column.id === editingColumnId) ?? null
        : null;
    const editingColumnTypeChanged =
        editingColumn !== null && editingColumnType !== editingColumn.column_type;

    return (
        <>
            <AdminShell wide>
                <div className="pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-14">
                <AdminPageHeader
                    title="Marketing Tracker"
                    description="Spreadsheet-style outreach tracker for Zemen Service marketing leads."
                    breadcrumbs={[
                        { label: 'Admin', href: '/admin/dashboard' },
                        { label: 'Marketing Tracker' },
                    ]}
                />

                <SheetMetricsSection
                    sheetName={activeSheetName}
                    loading={metricsLoading}
                    analytics={analytics}
                    allRowsCount={rows.length}
                    open={metricsOpen}
                    onToggle={() => setMetricsOpen((current) => !current)}
                    columns={columns}
                    analysisColumnId={analysisColumnId}
                    onAnalysisColumnChange={setAnalysisColumnId}
                    rows={filteredRows}
                    activeFilters={filters}
                    onToggleBreakdownFilter={handleToggleBreakdownFilter}
                    breakdownPanelOpen={analysisOpen}
                    onBreakdownPanelOpen={() => setAnalysisOpen(true)}
                    onBreakdownPanelClose={() => setAnalysisOpen(false)}
                />

                <div className="mb-4 w-full max-w-md sm:max-w-md">
                    <AdminSearchInput
                        value={query}
                        onChange={setQuery}
                        placeholder="Search leads…"
                    />
                </div>

                {error ? <AdminErrorAlert message={error} /> : null}
                {unsavedCount > 0 ? (
                    <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        Saving… don’t leave this page yet ({unsavedCount} pending).
                    </div>
                ) : null}

                {initialLoading ? (
                    <div className="flex items-center justify-center rounded-xl border border-border bg-card p-8">
                        <AdminLoadingRow label="Loading marketing tracker..." />
                    </div>
                ) : (
                    <>
                        <TrackerToolbar
                            columns={columns}
                            hiddenColumnIds={hiddenColumnIds}
                            onToggleColumn={handleToggleColumnVisibility}
                            onShowAllColumns={handleShowAllColumns}
                            filters={filters}
                            onChangeFilters={setFilters}
                            sort={sort}
                            onChangeSort={setSort}
                            resultCount={filteredRows.length}
                            totalCount={rows.length}
                            onExportCsv={handleExportCsv}
                            onImportCsv={canWriteCatalog ? handleOpenCsvImport : undefined}
                        />

                        <input
                            ref={csvFileInputRef}
                            type="file"
                            accept=".csv,text/csv"
                            className="hidden"
                            onChange={(event) => void handleCsvFileChange(event)}
                        />

                        {canWriteCatalog ? (
                            <div className="mb-3 space-y-3 md:hidden">
                                {mobileAddModeReady ? (
                                    <MobileAddLeadModePicker
                                        mode={mobileAddMode}
                                        onChange={handleMobileAddModeChange}
                                    />
                                ) : null}
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        className="h-11 flex-[1.4]"
                                        disabled={columns.length === 0}
                                        onClick={handleAddMobileLead}
                                    >
                                        <Plus className="mr-1.5 h-4 w-4" />
                                        Add lead
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="h-11 flex-1"
                                        onClick={() => setAddColumnOpen(true)}
                                    >
                                        <Plus className="mr-1.5 h-4 w-4" />
                                        Column
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="h-11 flex-1"
                                        onClick={() => setAddSheetOpen(true)}
                                    >
                                        <Plus className="mr-1.5 h-4 w-4" />
                                        Sheet
                                    </Button>
                                </div>
                            </div>
                        ) : null}

                        {canWriteCatalog && mobileAddMode === 'cold_call' ? (
                            <MobileColdCallLeadFlow
                                open={mobileAddFlowOpen}
                                sheetId={activeSheetId}
                                onClose={() => setMobileAddFlowOpen(false)}
                                columns={columns}
                                rows={rows}
                                onCreate={handleCreateColdCallLead}
                                onDirtyChange={handleColdCallDirtyChange}
                            />
                        ) : null}

                        <div className={cn(sheetLoading && 'pointer-events-none opacity-60')}>
                            <MobileLeadCards
                                columns={displayedColumns}
                                rows={filteredRows}
                                titleKey={stickyColumnKey}
                                canWrite={canWriteCatalog}
                                expandRowId={mobileExpandRowId}
                                onChange={scheduleSave}
                                onDeleteRow={requestDeleteRow}
                                onAddLead={handleAddMobileLead}
                                rowKey={getRowClientKey}
                            />
                        </div>

                        <div className="relative hidden max-h-[calc(100vh-18rem)] min-h-90 flex-col overflow-hidden rounded-lg border border-border bg-card md:flex">
                            <div
                                className={cn(
                                    'relative min-h-0 flex-1 overflow-x-auto overflow-y-auto overscroll-contain',
                                    sheetLoading && 'pointer-events-none opacity-60'
                                )}
                            >
                            <table className="min-w-full table-fixed border-collapse text-sm">
                                <colgroup>
                                    <col style={{ width: ROW_GUTTER_PX }} />
                                    {displayedColumns.map((column) => {
                                        const widthPx = columnWidths.get(column.id) ?? resolveColumnWidthPx(column);
                                        return <col key={column.id} style={{ width: widthPx }} />;
                                    })}
                                    <col style={{ width: 32 }} />
                                </colgroup>
                                <thead className="sticky top-0 z-20 bg-muted">
                                    <tr>
                                        <th
                                            className="sticky left-0 z-50 overflow-hidden border-b border-r border-border/60 bg-muted"
                                            style={{
                                                width: ROW_GUTTER_PX,
                                                minWidth: ROW_GUTTER_PX,
                                                maxWidth: ROW_GUTTER_PX,
                                            }}
                                        />
                                        {displayedColumns.map((column) => (
                                            <ColumnHeader
                                                key={column.id}
                                                column={column}
                                                widthPx={columnWidths.get(column.id) ?? resolveColumnWidthPx(column)}
                                                isSticky={column.key === stickyColumnKey}
                                                onResize={handleColumnResize}
                                                onEdit={
                                                    canWriteCatalog
                                                        ? (columnId) => startColumnEdit(columnId)
                                                        : undefined
                                                }
                                                onDelete={
                                                    canWriteCatalog
                                                        ? (columnId) => requestDeleteColumn(columnId)
                                                        : undefined
                                                }
                                            />
                                        ))}
                                        <th className="border-b border-border/60 bg-muted px-1 py-2">
                                            {canWriteCatalog ? (
                                            <button
                                                type="button"
                                                aria-label="Add column"
                                                onClick={() => setAddColumnOpen(true)}
                                                className={gridIconButtonClassName}
                                            >
                                                <Plus className="h-4 w-4" />
                                            </button>
                                            ) : null}
                                        </th>
                                        <th className="border-b border-border/60 bg-muted" aria-hidden />
                                    </tr>
                                </thead>
                                <tbody>
                                    {columns.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} className="px-4 py-12 text-center text-sm text-muted-foreground">
                                                Empty sheet — use + to add a column
                                            </td>
                                        </tr>
                                    ) : (
                                        displayRows.map((row) => {
                                            const isPhantom = isPhantomRowId(row.id);
                                            const dataRowIndex = filteredRows.findIndex(
                                                (candidate) => candidate.id === row.id
                                            );
                                            const rowNumber =
                                                isPhantom || dataRowIndex < 0
                                                    ? ''
                                                    : String(dataRowIndex + 1);

                                            return (
                                                <tr key={getRowClientKey(row.id)} data-row-id={row.id} className="group">
                                                    <td
                                                        className="sticky left-0 z-20 overflow-hidden border-b border-r border-border/60 bg-muted px-1 py-1 text-center text-xs tabular-nums text-muted-foreground group-hover:bg-muted"
                                                        style={{
                                                            width: ROW_GUTTER_PX,
                                                            minWidth: ROW_GUTTER_PX,
                                                            maxWidth: ROW_GUTTER_PX,
                                                        }}
                                                    >
                                                        <div className="flex flex-col items-center gap-0.5">
                                                            <span className="leading-none">{rowNumber}</span>
                                                            {!isPhantom && canWriteCatalog ? (
                                                                <button
                                                                    type="button"
                                                                    aria-label="Insert row below"
                                                                    onClick={() => insertRowAfter(row.id)}
                                                                    className={cn(
                                                                        gridIconButtonClassName,
                                                                        'h-5 w-5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100'
                                                                    )}
                                                                >
                                                                    <Plus className="h-3 w-3" />
                                                                </button>
                                                            ) : null}
                                                        </div>
                                                    </td>
                                                    {displayedColumns.map((column, columnIndex) => {
                                                        const isBusinessNameColumn =
                                                            column.key === stickyColumnKey;
                                                        const widthPx =
                                                            columnWidths.get(column.id) ??
                                                            resolveColumnWidthPx(column);
                                                        return (
                                                            <td
                                                                key={`${getRowClientKey(row.id)}-${column.id}`}
                                                                style={{
                                                                    width: widthPx,
                                                                    minWidth: widthPx,
                                                                    maxWidth: widthPx,
                                                                    ...(isBusinessNameColumn
                                                                        ? { left: ROW_GUTTER_PX }
                                                                        : {}),
                                                                }}
                                                                className={cn(
                                                                    'overflow-hidden border-b border-r border-border/60 align-top',
                                                                    isBusinessNameColumn &&
                                                                        'sticky z-10 bg-muted group-hover:bg-muted',
                                                                    !isBusinessNameColumn &&
                                                                        'group-hover:bg-muted/30'
                                                                )}
                                                            >
                                                                <div
                                                                    className="min-w-0 overflow-hidden"
                                                                    data-cell-key={column.key}
                                                                    data-first-cell={
                                                                        columnIndex === 0 ? 'true' : undefined
                                                                    }
                                                                >
                                                                    <TrackerCellEditor
                                                                        column={column}
                                                                        value={row.values[column.key] ?? null}
                                                                        onChange={(value) =>
                                                                            scheduleSave(row.id, column.key, value)
                                                                        }
                                                                        filled={isBusinessNameColumn}
                                                                        readOnly={!canWriteCatalog}
                                                                    />
                                                                </div>
                                                            </td>
                                                        );
                                                    })}
                                                    <td className="border-b border-border/60 px-1 py-1 text-center">
                                                        {!isPhantom && canWriteCatalog ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => requestDeleteRow(row.id)}
                                                                aria-label="Delete row"
                                                                className={cn(
                                                                    gridIconButtonClassName,
                                                                    'opacity-100 hover:bg-destructive/10 hover:text-destructive md:opacity-0 md:group-hover:opacity-100'
                                                                )}
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </button>
                                                        ) : null}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                            </div>
                        </div>
                    </>
                )}

                <Dialog
                    open={csvImportPreview !== null}
                    onClose={() => {
                        if (!csvImporting) setCsvImportPreview(null);
                    }}
                >
                    <DialogHeader className="mb-4 px-4 pt-4">
                        <DialogTitle>Import CSV</DialogTitle>
                    </DialogHeader>
                    <DialogBody className="space-y-4 px-4">
                        {csvImportPreview ? (
                            <>
                                <div className="space-y-2">
                                    <Label htmlFor="csv-sheet-name">New sheet name</Label>
                                    <Input
                                        id="csv-sheet-name"
                                        value={csvImportPreview.sheetName}
                                        onChange={(event) =>
                                            setCsvImportPreview((current) =>
                                                current
                                                    ? {
                                                          ...current,
                                                          sheetName: event.target.value,
                                                      }
                                                    : current
                                            )
                                        }
                                        disabled={csvImporting}
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        {csvImportPreview.fileName} ·{' '}
                                        {csvImportPreview.parsed.rows.length} rows ·{' '}
                                        {csvImportPreview.parsed.columns.length} columns
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <p className="text-sm font-medium text-foreground">
                                        Columns to create
                                    </p>
                                    <ul className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-border p-2 text-xs">
                                        {csvImportPreview.parsed.columns.map((column) => (
                                            <li
                                                key={column.key}
                                                className="flex items-start justify-between gap-3"
                                            >
                                                <span className="min-w-0 truncate font-medium text-foreground">
                                                    {column.label}
                                                </span>
                                                <span className="shrink-0 text-muted-foreground">
                                                    {columnTypeLabel(column.column_type)}
                                                    {column.column_type === 'dropdown'
                                                        ? ` · ${column.options.length} options`
                                                        : ''}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                                {csvImporting && csvImportProgress ? (
                                    <p className="text-sm text-muted-foreground">
                                        {csvImportProgress}
                                    </p>
                                ) : null}
                            </>
                        ) : null}
                    </DialogBody>
                    <DialogFooter className="px-4 pb-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCsvImportPreview(null)}
                            disabled={csvImporting}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void handleRunCsvImport()}
                            disabled={csvImporting || !csvImportPreview}
                        >
                            {csvImporting ? 'Importing…' : 'Import sheet'}
                        </Button>
                    </DialogFooter>
                </Dialog>

                <Dialog open={addColumnOpen} onClose={() => setAddColumnOpen(false)}>
                    <DialogHeader className="mb-4 px-4 pt-4">
                        <DialogTitle>Add column</DialogTitle>
                    </DialogHeader>
                    <DialogBody className="space-y-4 px-4">
                        <div className="space-y-2">
                            <Label htmlFor="column-label">Column name</Label>
                            <Input
                                id="column-label"
                                value={newColumnLabel}
                                onChange={(event) => setNewColumnLabel(event.target.value)}
                                placeholder="e.g. Status"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="column-type">Type</Label>
                            <AdminDropdownSelect
                                id="column-type"
                                value={newColumnType}
                                options={[
                                    { value: 'text', label: 'Text' },
                                    { value: 'dropdown', label: 'Dropdown' },
                                    { value: 'boolean', label: 'Yes / No' },
                                    { value: 'date', label: 'Date' },
                                ]}
                                onChange={(value) =>
                                    setNewColumnType(value as MarketingTrackerColumnType)
                                }
                            />
                        </div>
                        {newColumnType === 'dropdown' ? (
                            <DropdownOptionsField
                                id="column-options"
                                value={newColumnOptions}
                                onChange={setNewColumnOptions}
                            />
                        ) : null}
                    </DialogBody>
                    <DialogFooter className="px-4 pb-4">
                        <Button type="button" variant="outline" onClick={() => setAddColumnOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="button" onClick={() => handleAddColumn()}>
                            Add column
                        </Button>
                    </DialogFooter>
                </Dialog>

                <Dialog open={editingColumn !== null} onClose={cancelColumnEdit}>
                    <DialogHeader className="mb-4 px-4 pt-4">
                        <DialogTitle>Edit column</DialogTitle>
                    </DialogHeader>
                    <DialogBody className="space-y-4 px-4">
                        <div className="space-y-2">
                            <Label htmlFor="edit-column-label">Column name</Label>
                            <Input
                                id="edit-column-label"
                                value={editingColumnLabel}
                                onChange={(event) => setEditingColumnLabel(event.target.value)}
                                placeholder="e.g. Status"
                                disabled={editingColumnSaving}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="edit-column-type">Type</Label>
                            <AdminDropdownSelect
                                id="edit-column-type"
                                value={editingColumnType}
                                options={[
                                    { value: 'text', label: 'Text' },
                                    { value: 'dropdown', label: 'Dropdown' },
                                    { value: 'boolean', label: 'Yes / No' },
                                    { value: 'date', label: 'Date' },
                                ]}
                                onChange={(value) =>
                                    setEditingColumnType(value as MarketingTrackerColumnType)
                                }
                                disabled={editingColumnSaving}
                            />
                        </div>
                        {editingColumnType === 'dropdown' ? (
                            <DropdownOptionsField
                                id="edit-column-options"
                                value={editingColumnOptions}
                                onChange={setEditingColumnOptions}
                                disabled={editingColumnSaving}
                            />
                        ) : null}
                        {editingColumnTypeChanged ? (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                                Changing the column type from{' '}
                                <span className="font-medium">
                                    {editingColumn ? columnTypeLabel(editingColumn.column_type) : ''}
                                </span>{' '}
                                to{' '}
                                <span className="font-medium">
                                    {columnTypeLabel(editingColumnType)}
                                </span>{' '}
                                will clear existing values in this column.
                            </div>
                        ) : null}
                    </DialogBody>
                    <DialogFooter className="px-4 pb-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={cancelColumnEdit}
                            disabled={editingColumnSaving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void handleSaveColumnEdit()}
                            disabled={editingColumnSaving || !editingColumnLabel.trim()}
                        >
                            {editingColumnSaving ? 'Saving…' : 'Save changes'}
                        </Button>
                    </DialogFooter>
                </Dialog>

                <Dialog open={addSheetOpen} onClose={() => setAddSheetOpen(false)}>
                    <DialogHeader className="mb-4 px-4 pt-4">
                        <DialogTitle>Add sheet</DialogTitle>
                    </DialogHeader>
                    <DialogBody className="space-y-4 px-4">
                        <div className="space-y-2">
                            <Label htmlFor="sheet-name">Sheet name</Label>
                            <Input
                                id="sheet-name"
                                value={newSheetName}
                                onChange={(event) => setNewSheetName(event.target.value)}
                                placeholder={`Sheet ${sheets.length + 1}`}
                            />
                        </div>
                    </DialogBody>
                    <DialogFooter className="px-4 pb-4">
                        <Button type="button" variant="outline" onClick={() => setAddSheetOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="button" onClick={() => handleAddSheet()}>
                            Add sheet
                        </Button>
                    </DialogFooter>
                </Dialog>

                <Dialog open={deleteConfirm !== null} onClose={() => !deleteConfirmLoading && setDeleteConfirm(null)}>
                    <DialogHeader className="mb-2">
                        <DialogTitle>{deleteConfirm?.title}</DialogTitle>
                    </DialogHeader>
                    <DialogDescription>{deleteConfirm?.description}</DialogDescription>
                    <DialogFooter className="mt-6">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDeleteConfirm(null)}
                            disabled={deleteConfirmLoading}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void confirmDelete()}
                            disabled={deleteConfirmLoading}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {deleteConfirmLoading ? 'Deleting…' : 'Delete'}
                        </Button>
                    </DialogFooter>
                </Dialog>
                </div>

                <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-muted/95 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur-sm lg:left-64">
                    <div className="flex min-w-0 items-end gap-1 overflow-x-auto px-2 [-webkit-overflow-scrolling:touch]">
                        {sheets.map((sheet) => {
                            const isActive = sheet.id === activeSheetId;
                            const isEditing = editingSheetId === sheet.id;
                            return (
                                <div
                                    key={sheet.id}
                                    className={cn(
                                        'group relative flex max-w-[11rem] shrink-0 items-center rounded-t-md border',
                                        canWriteCatalog ? 'pr-16' : 'pr-2',
                                        isActive
                                            ? '-mb-px border-border border-b-card bg-card text-primary'
                                            : 'border-transparent text-muted-foreground hover:bg-muted'
                                    )}
                                >
                                    {isEditing ? (
                                        <input
                                            autoFocus
                                            value={editingSheetName}
                                            onChange={(event) => setEditingSheetName(event.target.value)}
                                            onBlur={() => void commitSheetRename(sheet.id)}
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter') {
                                                    event.preventDefault();
                                                    void commitSheetRename(sheet.id);
                                                }
                                                if (event.key === 'Escape') {
                                                    event.preventDefault();
                                                    cancelSheetRename();
                                                }
                                            }}
                                            onClick={(event) => event.stopPropagation()}
                                            className="h-10 min-w-0 flex-1 rounded-t-md border-0 bg-transparent px-3 text-sm font-medium text-primary outline-none ring-2 ring-ring/40"
                                        />
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => handleSelectSheet(sheet.id)}
                                            onDoubleClick={(event) => {
                                                event.preventDefault();
                                                startSheetRename(sheet.id, sheet.name);
                                            }}
                                            className="min-h-10 min-w-0 flex-1 truncate px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            title="Double-click or tap rename to edit"
                                        >
                                            {sheet.name}
                                        </button>
                                    )}
                                    {canWriteCatalog && isActive && !isEditing ? (
                                        <button
                                            type="button"
                                            aria-label={`Rename ${sheet.name}`}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                startSheetRename(sheet.id, sheet.name);
                                            }}
                                            className={cn(
                                                gridIconButtonClassName,
                                                'absolute right-8 top-1/2 z-10 h-8 w-8 -translate-y-1/2'
                                            )}
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                    ) : null}
                                    {canWriteCatalog && sheets.length > 1 ? (
                                        <button
                                            type="button"
                                            aria-label={`Delete ${sheet.name}`}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                void requestDeleteSheet(sheet.id);
                                            }}
                                            className={cn(
                                                gridIconButtonClassName,
                                                'absolute right-1 top-1/2 z-10 h-8 w-8 -translate-y-1/2 opacity-100 transition-opacity hover:bg-destructive/10 hover:text-destructive md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100'
                                            )}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    ) : null}
                                </div>
                            );
                        })}
                        {canWriteCatalog ? (
                        <button
                            type="button"
                            onClick={() => setAddSheetOpen(true)}
                            className="mb-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label="Add sheet"
                        >
                            <Plus className="h-4 w-4" />
                        </button>
                        ) : null}
                    </div>
                </div>
            </AdminShell>
        </>
    );
}
