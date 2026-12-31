export type MarketingTrackerColumnType = 'text' | 'boolean' | 'date' | 'dropdown';

export const MAX_TRACKER_DROPDOWN_OPTIONS = 50;
export const MAX_TRACKER_OPTION_LENGTH = 80;

export const MIN_COLUMN_WIDTH_PX = 80;
export const MAX_COLUMN_WIDTH_PX = 800;
export const DEFAULT_COLUMN_WIDTH_PX = 160;
export const DEFAULT_NOTE_COLUMN_WIDTH_PX = 280;

export interface MarketingTrackerSheet {
    id: string;
    name: string;
    position: number;
    created_at: string;
}

export interface MarketingTrackerColumn {
    id: string;
    sheet_id: string;
    key: string;
    label: string;
    column_type: MarketingTrackerColumnType;
    position: number;
    is_system: boolean;
    width_px: number | null;
    options: string[];
    created_at: string;
}

export interface MarketingTrackerRow {
    id: string;
    sheet_id: string;
    position: number;
    values: Record<string, string | boolean | null>;
    created_at: string;
    updated_at: string;
}

export type MarketingTrackerCellValue = string | boolean | null;

export const DEFAULT_SHEET_COLUMNS: Array<{
    key: string;
    label: string;
    column_type: MarketingTrackerColumnType;
    position: number;
    is_system: boolean;
    options?: string[];
}> = [
    { key: 'business_name', label: 'Business Name', column_type: 'text', position: 1, is_system: true },
    { key: 'business_type', label: 'Business Type', column_type: 'text', position: 2, is_system: true },
    { key: 'are_trainers', label: 'Are Trainers?', column_type: 'boolean', position: 3, is_system: true },
    { key: 'address', label: 'Address', column_type: 'text', position: 4, is_system: true },
    { key: 'phone', label: 'Phone', column_type: 'text', position: 5, is_system: true },
    { key: 'assignee', label: 'Assignee', column_type: 'text', position: 6, is_system: true },
    { key: 'contact_date', label: 'Contact Date', column_type: 'date', position: 7, is_system: true },
    { key: 'follow_up_date', label: 'Follow Up Date', column_type: 'date', position: 8, is_system: true },
    { key: 'point_of_contact', label: 'Point of Contact', column_type: 'text', position: 9, is_system: true },
    { key: 'contacted', label: 'Contacted', column_type: 'boolean', position: 10, is_system: true },
    { key: 'onboarded', label: 'Onboarded', column_type: 'boolean', position: 11, is_system: true },
    { key: 'coupon', label: 'Coupon', column_type: 'text', position: 12, is_system: true },
    { key: 'note', label: 'Note', column_type: 'text', position: 13, is_system: true },
];

export function slugifyColumnLabel(label: string): string {
    const slug = label
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return slug || 'column';
}

export interface TrackerCsvColumnImport {
    key: string;
    label: string;
    column_type: MarketingTrackerColumnType;
    options: string[];
}

export interface TrackerCsvImport {
    columns: TrackerCsvColumnImport[];
    rows: Array<Record<string, MarketingTrackerCellValue>>;
}

const MAX_TRACKER_IMPORT_ROWS = 5000;
const CSV_BOOLEAN_VALUES = new Set(['yes', 'no', 'true', 'false']);
const CSV_DATE_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseCsvRows(input: string): string[][] {
    const text = input.replace(/^\uFEFF/, '');
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let inQuotes = false;

    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (inQuotes) {
            if (char === '"') {
                if (text[index + 1] === '"') {
                    field += '"';
                    index += 1;
                } else {
                    inQuotes = false;
                }
            } else {
                field += char;
            }
            continue;
        }

        if (char === '"' && field === '') {
            inQuotes = true;
        } else if (char === ',') {
            row.push(field);
            field = '';
        } else if (char === '\n' || char === '\r') {
            if (char === '\r' && text[index + 1] === '\n') index += 1;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else {
            field += char;
        }
    }

    if (inQuotes) {
        throw new Error('CSV has an unclosed quoted field');
    }
    if (field !== '' || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

function inferCsvColumn(
    label: string,
    values: string[],
    key: string
): TrackerCsvColumnImport {
    const normalizedLabel = label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    const headerSuggestsDate = normalizedLabel
        .split('_')
        .some((token) => ['date', 'dob', 'birthday', 'deadline'].includes(token));
    const isBoolean =
        values.length > 0 &&
        values.every((value) => CSV_BOOLEAN_VALUES.has(value.toLowerCase()));
    const isDate =
        !isBoolean &&
        (headerSuggestsDate ||
            (values.length > 0 && values.every((value) => CSV_DATE_VALUE_PATTERN.test(value))));
    const uniqueValues = [...new Set(values)];
    const isDropdown =
        !isBoolean &&
        !isDate &&
        uniqueValues.length > 0 &&
        uniqueValues.length <= 20 &&
        values.length > uniqueValues.length &&
        uniqueValues.every((value) => value.length <= MAX_TRACKER_OPTION_LENGTH);

    if (isBoolean) {
        return { key, label, column_type: 'boolean', options: [] };
    }
    if (isDate) {
        return { key, label, column_type: 'date', options: [] };
    }
    if (isDropdown) {
        return { key, label, column_type: 'dropdown', options: uniqueValues };
    }
    return { key, label, column_type: 'text', options: [] };
}

export function parseTrackerCsv(input: string): TrackerCsvImport {
    const parsedRows = parseCsvRows(input);
    const headerIndex = parsedRows.findIndex((row) =>
        row.some((cell) => cell.trim() !== '')
    );
    if (headerIndex < 0) {
        throw new Error('CSV is empty');
    }

    const headerRow = parsedRows[headerIndex];
    const labels = headerRow.map((cell, index) => cell.trim() || `Column ${index + 1}`);
    const dataRows = parsedRows
        .slice(headerIndex + 1)
        .filter((row) => row.some((cell) => cell.trim() !== ''));
    if (dataRows.length > MAX_TRACKER_IMPORT_ROWS) {
        throw new Error(`CSV has too many rows (max ${MAX_TRACKER_IMPORT_ROWS})`);
    }

    dataRows.forEach((row, rowIndex) => {
        if (row.slice(labels.length).some((cell) => cell.trim() !== '')) {
            throw new Error(`CSV row ${headerIndex + rowIndex + 2} has more cells than headers`);
        }
    });

    const usedKeys = new Set<string>();
    const columns = labels.map((label, columnIndex) => {
        const baseKey = slugifyColumnLabel(label);
        let key = baseKey;
        let suffix = 2;
        while (usedKeys.has(key)) {
            key = `${baseKey}_${suffix}`;
            suffix += 1;
        }
        usedKeys.add(key);
        const values = dataRows
            .map((row) => (row[columnIndex] ?? '').trim())
            .filter((value) => value !== '');
        return inferCsvColumn(label, values, key);
    });

    const rows = dataRows.map((row) => {
        const values: Record<string, MarketingTrackerCellValue> = {};
        columns.forEach((column, columnIndex) => {
            const raw = (row[columnIndex] ?? '').trim();
            if (!raw) return;
            if (column.column_type === 'boolean') {
                values[column.key] = raw === 'true' || raw.toLowerCase() === 'yes';
            } else {
                values[column.key] = raw;
            }
        });
        return values;
    });

    return { columns, rows };
}

export function defaultTrackerSheetNameFromFile(fileName: string): string {
    const base = fileName
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!base) return 'Imported sheet';
    return base.replace(/\b\w/g, (character) => character.toUpperCase());
}

export function normalizeColumnType(value: string): MarketingTrackerColumnType | null {
    if (value === 'text' || value === 'yes-no' || value === 'boolean' || value === 'dropdown') {
        return value === 'yes-no' ? 'boolean' : (value as MarketingTrackerColumnType);
    }
    if (value === 'date') return 'date';
    return null;
}

export function parseDropdownOptionsInput(input: string): string[] {
    const seen = new Set<string>();
    const options: string[] = [];
    for (const part of input.split(/[\n,]+/)) {
        const option = part.trim();
        if (!option || seen.has(option)) continue;
        seen.add(option);
        options.push(option);
    }
    return options;
}

export function formatDropdownOptionsInput(options: string[]): string {
    return options.join('\n');
}

export function validateDropdownOptions(options: string[]): string | null {
    if (options.length === 0) return 'Add at least one dropdown option';
    if (options.length > MAX_TRACKER_DROPDOWN_OPTIONS) {
        return `A dropdown column can have at most ${MAX_TRACKER_DROPDOWN_OPTIONS} options`;
    }
    if (options.some((option) => option.length > MAX_TRACKER_OPTION_LENGTH)) {
        return `Each dropdown option must be at most ${MAX_TRACKER_OPTION_LENGTH} characters`;
    }
    return null;
}

export function pruneDropdownOptionValues(
    values: Record<string, MarketingTrackerCellValue>,
    columnKey: string,
    options: string[]
): Record<string, MarketingTrackerCellValue> {
    if (!(columnKey in values)) return values;
    const raw = values[columnKey];
    if (raw === null || raw === undefined || raw === '') return values;
    if (typeof raw === 'string' && options.includes(raw)) return values;
    return stripColumnKeyFromValues(values, columnKey);
}

export function filterTrackerColumnsForSheet(
    columns: MarketingTrackerColumn[],
    sheetId: string | null | undefined
): MarketingTrackerColumn[] {
    if (!sheetId) return columns;
    return columns.filter(
        (column) => !column.sheet_id || column.sheet_id === sheetId
    );
}

export function stripColumnKeyFromValues(
    values: Record<string, MarketingTrackerCellValue>,
    key: string
): Record<string, MarketingTrackerCellValue> {
    const next = { ...values };
    delete next[key];
    return next;
}

export function mergeSavedRowWithLocalValues(
    savedRow: MarketingTrackerRow,
    localRow: MarketingTrackerRow
): MarketingTrackerRow {
    return {
        ...savedRow,
        values: { ...savedRow.values, ...localRow.values },
    };
}

export function clampColumnWidthPx(width: number): number {
    return Math.min(MAX_COLUMN_WIDTH_PX, Math.max(MIN_COLUMN_WIDTH_PX, Math.round(width)));
}

export function resolveColumnWidthPx(column: Pick<MarketingTrackerColumn, 'key' | 'width_px'>): number {
    if (typeof column.width_px === 'number' && Number.isFinite(column.width_px)) {
        return clampColumnWidthPx(column.width_px);
    }
    if (column.key === 'note') return DEFAULT_NOTE_COLUMN_WIDTH_PX;
    return DEFAULT_COLUMN_WIDTH_PX;
}

export interface AssigneePerformance {
    assignee: string;
    leads: number;
    contacted: number;
    onboarded: number;
    contactRate: number;
    onboardRate: number;
}

export interface SheetAnalytics {
    total: number;
    contacted: number;
    onboarded: number;
    pendingContact: number;
    trainers: number;
    unassigned: number;
    contactRate: number;
    onboardRate: number;
    assignees: AssigneePerformance[];
}

export function computeSheetAnalytics(rows: MarketingTrackerRow[]): SheetAnalytics {
    let contacted = 0;
    let onboarded = 0;
    let trainers = 0;
    let unassigned = 0;
    const assigneeMap = new Map<string, { leads: number; contacted: number; onboarded: number }>();

    for (const row of rows) {
        const values = row.values;
        if (values.contacted === true) contacted += 1;
        if (values.onboarded === true) onboarded += 1;
        if (values.are_trainers === true) trainers += 1;

        const assigneeValue = values.assignee;
        const assignee =
            typeof assigneeValue === 'string' && assigneeValue.trim()
                ? assigneeValue.trim()
                : 'Unassigned';
        if (assignee === 'Unassigned') unassigned += 1;

        const entry = assigneeMap.get(assignee) ?? { leads: 0, contacted: 0, onboarded: 0 };
        entry.leads += 1;
        if (values.contacted === true) entry.contacted += 1;
        if (values.onboarded === true) entry.onboarded += 1;
        assigneeMap.set(assignee, entry);
    }

    const total = rows.length;
    const assignees = [...assigneeMap.entries()]
        .map(([assignee, stats]) => ({
            assignee,
            leads: stats.leads,
            contacted: stats.contacted,
            onboarded: stats.onboarded,
            contactRate: stats.leads > 0 ? Math.round((stats.contacted / stats.leads) * 100) : 0,
            onboardRate: stats.leads > 0 ? Math.round((stats.onboarded / stats.leads) * 100) : 0,
        }))
        .sort((left, right) => right.leads - left.leads || left.assignee.localeCompare(right.assignee));

    return {
        total,
        contacted,
        onboarded,
        pendingContact: total - contacted,
        trainers,
        unassigned,
        contactRate: total > 0 ? Math.round((contacted / total) * 100) : 0,
        onboardRate: total > 0 ? Math.round((onboarded / total) * 100) : 0,
        assignees,
    };
}

export function createLocalId(): string {
    return `local-${crypto.randomUUID()}`;
}

export function nextUniqueColumnKey(
    columns: Array<Pick<MarketingTrackerColumn, 'key'>>,
    baseKey: string
): string {
    const existing = new Set(columns.map((column) => column.key));
    if (!existing.has(baseKey)) return baseKey;
    let suffix = 2;
    while (existing.has(`${baseKey}_${suffix}`)) suffix += 1;
    return `${baseKey}_${suffix}`;
}

export function isLocalId(id: string): boolean {
    return id.startsWith('local-');
}

export const PHANTOM_ROW_ID = 'phantom-row';

export function isPhantomRowId(id: string): boolean {
    return id === PHANTOM_ROW_ID;
}

export function cellSaveTimerKey(rowId: string, columnKey: string): string {
    return `${rowId}:${columnKey}`;
}

/** True when a cold-call / cell draft still has something that should hit the DB. */
export function draftHasUnsavedValues(
    values: Record<string, MarketingTrackerCellValue>
): boolean {
    for (const value of Object.values(values)) {
        if (value === false) return true;
        if (value === null || value === undefined || value === '') continue;
        return true;
    }
    return false;
}

export type MarketingTrackerFilterOperator =
    | 'contains'
    | 'equals'
    | 'not_equals'
    | 'is_true'
    | 'is_false'
    | 'on'
    | 'before'
    | 'after'
    | 'is_empty'
    | 'not_empty';

export interface MarketingTrackerFilter {
    id: string;
    columnKey: string;
    operator: MarketingTrackerFilterOperator;
    value?: string;
}

export type MarketingTrackerSortDirection = 'asc' | 'desc';

export interface MarketingTrackerSort {
    columnId: string;
    direction: MarketingTrackerSortDirection;
}

export interface MarketingTrackerBreakdownItem {
    value: string;
    label: string;
    count: number;
    share: number;
}

const FILTER_OPERATORS_BY_TYPE: Record<
    MarketingTrackerColumnType,
    MarketingTrackerFilterOperator[]
> = {
    text: ['contains', 'equals', 'not_equals', 'is_empty', 'not_empty'],
    boolean: ['is_true', 'is_false', 'is_empty', 'not_empty'],
    date: ['on', 'before', 'after', 'is_empty', 'not_empty'],
    dropdown: ['equals', 'not_equals', 'is_empty', 'not_empty'],
};

const FILTER_OPERATOR_LABELS: Record<MarketingTrackerFilterOperator, string> = {
    contains: 'Contains',
    equals: 'Equals',
    not_equals: 'Does not equal',
    is_true: 'Is yes',
    is_false: 'Is no',
    on: 'On',
    before: 'Before',
    after: 'After',
    is_empty: 'Is empty',
    not_empty: 'Is not empty',
};

const COLUMN_TYPE_LABELS: Record<MarketingTrackerColumnType, string> = {
    text: 'Text',
    boolean: 'Yes / No',
    date: 'Date',
    dropdown: 'Dropdown',
};

export function columnTypeLabel(type: MarketingTrackerColumnType): string {
    return COLUMN_TYPE_LABELS[type];
}

export function filterOperatorsForColumnType(
    type: MarketingTrackerColumnType
): Array<{ value: MarketingTrackerFilterOperator; label: string }> {
    return FILTER_OPERATORS_BY_TYPE[type].map((operator) => ({
        value: operator,
        label: FILTER_OPERATOR_LABELS[operator],
    }));
}

export function filterOperatorLabel(operator: MarketingTrackerFilterOperator): string {
    return FILTER_OPERATOR_LABELS[operator];
}

export function filterNeedsValue(operator: MarketingTrackerFilterOperator): boolean {
    return !['is_true', 'is_false', 'is_empty', 'not_empty'].includes(operator);
}

export function createDefaultFilter(
    column: MarketingTrackerColumn,
    id: string = createLocalId()
): MarketingTrackerFilter {
    const defaultOperator = FILTER_OPERATORS_BY_TYPE[column.column_type][0];
    return {
        id,
        columnKey: column.key,
        operator: defaultOperator,
        value: filterNeedsValue(defaultOperator) ? '' : undefined,
    };
}

function isEmptyCellValue(value: MarketingTrackerCellValue | undefined): boolean {
    if (value === null || value === undefined) return true;
    if (typeof value === 'string') return value.trim() === '';
    return false;
}

function rowMatchesFilter(
    row: MarketingTrackerRow,
    column: MarketingTrackerColumn,
    filter: MarketingTrackerFilter
): boolean {
    const raw = row.values[column.key];
    const empty = isEmptyCellValue(raw);

    switch (filter.operator) {
        case 'is_empty':
            return empty;
        case 'not_empty':
            return !empty;
        case 'is_true':
            return raw === true;
        case 'is_false':
            return raw === false;
        default:
            break;
    }

    if (empty) return false;

    if (column.column_type === 'date') {
        const cellDate = String(raw).slice(0, 10);
        const targetDate = (filter.value ?? '').trim().slice(0, 10);
        if (!targetDate) return true;
        if (filter.operator === 'on') return cellDate === targetDate;
        if (filter.operator === 'before') return cellDate < targetDate;
        if (filter.operator === 'after') return cellDate > targetDate;
        return true;
    }

    const cellText = String(raw).trim().toLowerCase();
    const targetText = (filter.value ?? '').trim().toLowerCase();
    if (filter.operator === 'equals' && targetText) return cellText === targetText;
    if (filter.operator === 'not_equals' && targetText) return cellText !== targetText;
    if (filter.operator === 'contains' && targetText) return cellText.includes(targetText);
    return true;
}

export function filterTrackerRows(
    rows: MarketingTrackerRow[],
    columns: MarketingTrackerColumn[],
    query: string,
    filters: MarketingTrackerFilter[]
): MarketingTrackerRow[] {
    const normalizedQuery = query.trim().toLowerCase();
    const columnByKey = new Map(columns.map((column) => [column.key, column]));

    return rows.filter((row) => {
        if (normalizedQuery) {
            const matchesQuery = columns.some((column) =>
                cellDisplayText(row.values[column.key]).toLowerCase().includes(normalizedQuery)
            );
            if (!matchesQuery) return false;
        }

        for (const filter of filters) {
            const column = columnByKey.get(filter.columnKey);
            if (!column) continue;
            if (!rowMatchesFilter(row, column, filter)) return false;
        }

        return true;
    });
}

function compareCellValues(
    left: MarketingTrackerCellValue | undefined,
    right: MarketingTrackerCellValue | undefined,
    columnType: MarketingTrackerColumnType
): number {
    if (columnType === 'boolean') {
        return Number(left === true) - Number(right === true);
    }
    if (columnType === 'date') {
        return String(left).localeCompare(String(right));
    }
    return String(left).localeCompare(String(right), undefined, {
        numeric: true,
        sensitivity: 'base',
    });
}

export function sortTrackerRows(
    rows: MarketingTrackerRow[],
    column: MarketingTrackerColumn | null | undefined,
    direction: MarketingTrackerSortDirection
): MarketingTrackerRow[] {
    if (!column) return rows;
    const directionMultiplier = direction === 'desc' ? -1 : 1;

    return [...rows].sort((left, right) => {
        const leftValue = left.values[column.key];
        const rightValue = right.values[column.key];
        const leftEmpty = isEmptyCellValue(leftValue);
        const rightEmpty = isEmptyCellValue(rightValue);

        // Empty cells always sort last so completed leads stay easy to scan.
        if (leftEmpty && rightEmpty) return 0;
        if (leftEmpty) return 1;
        if (rightEmpty) return -1;

        const comparison = compareCellValues(leftValue, rightValue, column.column_type);
        return comparison * directionMultiplier;
    });
}

export function computeColumnBreakdown(
    rows: MarketingTrackerRow[],
    column: MarketingTrackerColumn
): MarketingTrackerBreakdownItem[] {
    const buckets = new Map<string, { label: string; count: number }>();

    for (const row of rows) {
        const raw = row.values[column.key];
        let key: string;
        let label: string;

        if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
            key = '__empty__';
            label = column.key === 'assignee' ? 'Unassigned' : 'Not set';
        } else if (column.column_type === 'boolean') {
            key = raw === true ? 'true' : 'false';
            label = raw === true ? 'Yes' : 'No';
        } else {
            label = String(raw).trim();
            key = label.toLowerCase();
        }

        const existing = buckets.get(key);
        if (existing) existing.count += 1;
        else buckets.set(key, { label, count: 1 });
    }

    const total = rows.length;
    return [...buckets.entries()]
        .map(([key, bucket]) => ({
            value: key,
            label: bucket.label,
            count: bucket.count,
            share: total > 0 ? Math.round((bucket.count / total) * 100) : 0,
        }))
        .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
}

/** Converts a breakdown bucket back into an exact-match filter. */
export function filterForBreakdownValue(
    column: MarketingTrackerColumn,
    item: MarketingTrackerBreakdownItem,
    id: string = createLocalId()
): MarketingTrackerFilter {
    if (item.value === '__empty__') {
        return { id, columnKey: column.key, operator: 'is_empty' };
    }
    if (column.column_type === 'boolean') {
        return {
            id,
            columnKey: column.key,
            operator: item.value === 'true' ? 'is_true' : 'is_false',
        };
    }
    return {
        id,
        columnKey: column.key,
        operator: column.column_type === 'date' ? 'on' : 'equals',
        value: item.label,
    };
}

export function trackerFilterMatchesBreakdown(
    filter: MarketingTrackerFilter,
    column: MarketingTrackerColumn,
    item: MarketingTrackerBreakdownItem
): boolean {
    if (filter.columnKey !== column.key) return false;
    const derived = filterForBreakdownValue(column, item, filter.id);
    if (derived.operator !== filter.operator) return false;
    if (derived.value === undefined) return true;
    return (filter.value ?? '').trim().toLowerCase() === derived.value.trim().toLowerCase();
}

function escapeCsvValue(value: string): string {
    if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
    return value;
}

export function buildTrackerCsv(
    columns: MarketingTrackerColumn[],
    rows: MarketingTrackerRow[]
): string {
    const header = columns.map((column) => escapeCsvValue(column.label)).join(',');
    const lines = rows.map((row) =>
        columns
            .map((column) => escapeCsvValue(cellDisplayText(row.values[column.key])))
            .join(',')
    );
    return [header, ...lines].join('\r\n');
}

function cellDisplayText(value: MarketingTrackerCellValue | undefined): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
}
