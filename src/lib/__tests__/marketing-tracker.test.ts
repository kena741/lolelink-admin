import { describe, expect, it } from 'vitest';
import {
    buildTrackerCsv,
    cellSaveTimerKey,
    clampColumnWidthPx,
    computeColumnBreakdown,
    computeSheetAnalytics,
    createDefaultFilter,
    defaultTrackerSheetNameFromFile,
    draftHasUnsavedValues,
    filterForBreakdownValue,
    filterNeedsValue,
    filterOperatorsForColumnType,
    filterTrackerColumnsForSheet,
    filterTrackerRows,
    formatDropdownOptionsInput,
    mergeSavedRowWithLocalValues,
    nextUniqueColumnKey,
    normalizeColumnType,
    parseDropdownOptionsInput,
    parseTrackerCsv,
    pruneDropdownOptionValues,
    resolveColumnWidthPx,
    slugifyColumnLabel,
    sortTrackerRows,
    stripColumnKeyFromValues,
    trackerFilterMatchesBreakdown,
    validateDropdownOptions,
    type MarketingTrackerColumn,
    type MarketingTrackerRow,
} from '@/lib/marketing-tracker';

describe('marketing-tracker helpers', () => {
    it('slugifies column labels', () => {
        expect(slugifyColumnLabel('Follow Up Date')).toBe('follow_up_date');
        expect(slugifyColumnLabel('  ')).toBe('column');
    });

    it('normalizes column types', () => {
        expect(normalizeColumnType('yes-no')).toBe('boolean');
        expect(normalizeColumnType('date')).toBe('date');
        expect(normalizeColumnType('dropdown')).toBe('dropdown');
        expect(normalizeColumnType('nope')).toBeNull();
    });

    it('parses, formats, and validates dropdown options', () => {
        expect(parseDropdownOptionsInput(' New\nContacted, New\n\nWon ')).toEqual([
            'New',
            'Contacted',
            'Won',
        ]);
        expect(formatDropdownOptionsInput(['New', 'Won'])).toBe('New\nWon');
        expect(validateDropdownOptions([])).toBe('Add at least one dropdown option');
        expect(validateDropdownOptions(['New', 'Won'])).toBeNull();
        expect(validateDropdownOptions(['x'.repeat(81)])).toContain('at most 80');
    });

    it('prunes dropdown values that are no longer available options', () => {
        const values = { stage: 'Old', note: 'keep' };
        expect(pruneDropdownOptionValues(values, 'stage', ['New', 'Won'])).toEqual({
            note: 'keep',
        });
        expect(pruneDropdownOptionValues(values, 'stage', ['New', 'Old'])).toBe(values);
        expect(pruneDropdownOptionValues({ stage: '' }, 'stage', ['New'])).toEqual({
            stage: '',
        });
    });

    it('scopes columns to the active sheet', () => {
        const columns = [
            { id: 'c1', sheet_id: 's1', key: 'a' },
            { id: 'c2', sheet_id: 's2', key: 'a' },
            { id: 'c3', sheet_id: 's2', key: 'b' },
        ] as MarketingTrackerColumn[];
        expect(filterTrackerColumnsForSheet(columns, 's2').map((c) => c.id)).toEqual([
            'c2',
            'c3',
        ]);
        expect(filterTrackerColumnsForSheet(columns, 's3')).toEqual([]);
    });

    it('parses CSV files into inferred tracker columns and typed rows', () => {
        const csv = '\uFEFFpriority,name,phone,confidence,follow_up_date,contacted,notes\r\n'
            + '1,"Endene, ""Cares""",+251991404044 / +251975657677,High,2026-12-30,Yes,"Line one\nLine two"\r\n'
            + '2,Mogzit,+251902993278,Low,2026-12-31,No,\r\n'
            + '3,Agaz,+251973070436,High,2027-01-02,Yes,Follow up\r\n'
            + ',,,,\r\n';
        const parsed = parseTrackerCsv(csv);
        expect(parsed.columns).toEqual([
            { key: 'priority', label: 'priority', column_type: 'text', options: [] },
            { key: 'name', label: 'name', column_type: 'text', options: [] },
            { key: 'phone', label: 'phone', column_type: 'text', options: [] },
            {
                key: 'confidence',
                label: 'confidence',
                column_type: 'dropdown',
                options: ['High', 'Low'],
            },
            { key: 'follow_up_date', label: 'follow_up_date', column_type: 'date', options: [] },
            { key: 'contacted', label: 'contacted', column_type: 'boolean', options: [] },
            { key: 'notes', label: 'notes', column_type: 'text', options: [] },
        ]);
        expect(parsed.rows).toEqual([
            {
                priority: '1',
                name: 'Endene, "Cares"',
                phone: '+251991404044 / +251975657677',
                confidence: 'High',
                follow_up_date: '2026-12-30',
                contacted: true,
                notes: 'Line one\nLine two',
            },
            {
                priority: '2',
                name: 'Mogzit',
                phone: '+251902993278',
                confidence: 'Low',
                follow_up_date: '2026-12-31',
                contacted: false,
            },
            {
                priority: '3',
                name: 'Agaz',
                phone: '+251973070436',
                confidence: 'High',
                follow_up_date: '2027-01-02',
                contacted: true,
                notes: 'Follow up',
            },
        ]);
    });

    it('deduplicates imported CSV header keys and rejects malformed input', () => {
        const parsed = parseTrackerCsv('Name,,Name\nA,b,C\n');
        expect(parsed.columns.map((column) => column.key)).toEqual([
            'name',
            'column_2',
            'name_2',
        ]);
        expect(() => parseTrackerCsv('')).toThrow('CSV is empty');
        expect(() => parseTrackerCsv('a,b\n"unterminated')).toThrow('unclosed quoted field');
        expect(defaultTrackerSheetNameFromFile('zemen-maid-nanny-leads-100-dec30.csv')).toBe(
            'Zemen Maid Nanny Leads 100 Dec30'
        );
    });

    it('strips deleted column keys from row values', () => {
        expect(stripColumnKeyFromValues({ a: 'x', b: true }, 'a')).toEqual({ b: true });
    });

    it('builds cell save timer keys and detects unsaved draft values', () => {
        expect(cellSaveTimerKey('r1', 'phone')).toBe('r1:phone');
        expect(draftHasUnsavedValues({})).toBe(false);
        expect(draftHasUnsavedValues({ note: '' })).toBe(false);
        expect(draftHasUnsavedValues({ note: 'hi' })).toBe(true);
        expect(draftHasUnsavedValues({ contacted: false })).toBe(true);
    });

    it('keeps typed local values when a temp row is replaced by the saved row', () => {
        const merged = mergeSavedRowWithLocalValues(
            {
                id: 'saved',
                sheet_id: 's1',
                position: 1,
                values: { name: 'Mi' },
                created_at: 'a',
                updated_at: 'a',
            },
            {
                id: 'temp',
                sheet_id: 's1',
                position: 1,
                values: { name: 'Michael', phone: '09' },
                created_at: 'a',
                updated_at: 'a',
            }
        );
        expect(merged.id).toBe('saved');
        expect(merged.values).toEqual({ name: 'Michael', phone: '09' });
    });

    it('resolves and clamps column widths', () => {
        expect(resolveColumnWidthPx({ key: 'phone', width_px: null })).toBe(160);
        expect(resolveColumnWidthPx({ key: 'note', width_px: null })).toBe(280);
        expect(resolveColumnWidthPx({ key: 'phone', width_px: 40 })).toBe(80);
        expect(clampColumnWidthPx(900)).toBe(800);
    });

    it('computes per-sheet analytics including assignee performance', () => {
        const analytics = computeSheetAnalytics([
            {
                id: '1',
                sheet_id: 's1',
                position: 1,
                values: { assignee: 'Hana', contacted: true, onboarded: false, are_trainers: true },
                created_at: '',
                updated_at: '',
            },
            {
                id: '2',
                sheet_id: 's1',
                position: 2,
                values: { assignee: 'Hana', contacted: true, onboarded: true },
                created_at: '',
                updated_at: '',
            },
            {
                id: '3',
                sheet_id: 's1',
                position: 3,
                values: { contacted: false },
                created_at: '',
                updated_at: '',
            },
        ]);

        expect(analytics.total).toBe(3);
        expect(analytics.contacted).toBe(2);
        expect(analytics.onboarded).toBe(1);
        expect(analytics.trainers).toBe(1);
        expect(analytics.unassigned).toBe(1);
        expect(analytics.contactRate).toBe(67);
        expect(analytics.assignees[0]).toMatchObject({
            assignee: 'Hana',
            leads: 2,
            contacted: 2,
            onboarded: 1,
            contactRate: 100,
            onboardRate: 50,
        });
    });

    it('generates a unique column key within a sheet', () => {
        const columns = [{ key: 'status' }, { key: 'status_2' }];
        expect(nextUniqueColumnKey(columns, 'status')).toBe('status_3');
        expect(nextUniqueColumnKey(columns, 'owner')).toBe('owner');
    });

    it('returns type-appropriate filter operators', () => {
        expect(filterOperatorsForColumnType('boolean').map((item) => item.value)).toEqual([
            'is_true',
            'is_false',
            'is_empty',
            'not_empty',
        ]);
        expect(filterOperatorsForColumnType('date').map((item) => item.value)).toContain('before');
        expect(filterNeedsValue('is_true')).toBe(false);
        expect(filterNeedsValue('contains')).toBe(true);
    });
});

describe('marketing tracker analysis helpers', () => {
    const columns: MarketingTrackerColumn[] = [
        {
            id: 'c-name',
            sheet_id: 's1',
            key: 'business_name',
            label: 'Business Name',
            column_type: 'text',
            position: 1,
            is_system: true,
            width_px: null,
            created_at: '',
        },
        {
            id: 'c-assignee',
            sheet_id: 's1',
            key: 'assignee',
            label: 'Assignee',
            column_type: 'text',
            position: 2,
            is_system: true,
            width_px: null,
            created_at: '',
        },
        {
            id: 'c-contacted',
            sheet_id: 's1',
            key: 'contacted',
            label: 'Contacted',
            column_type: 'boolean',
            position: 3,
            is_system: true,
            width_px: null,
            created_at: '',
        },
        {
            id: 'c-date',
            sheet_id: 's1',
            key: 'follow_up_date',
            label: 'Follow Up Date',
            column_type: 'date',
            position: 4,
            is_system: true,
            width_px: null,
            created_at: '',
        },
    ];
    const rows: MarketingTrackerRow[] = [
        {
            id: 'r1',
            sheet_id: 's1',
            position: 1,
            values: {
                business_name: 'Alpha Cafe',
                assignee: 'Hana',
                contacted: true,
                follow_up_date: '2026-07-10',
            },
            created_at: '',
            updated_at: '',
        },
        {
            id: 'r2',
            sheet_id: 's1',
            position: 2,
            values: {
                business_name: 'Beta Bakery',
                assignee: 'Admas',
                contacted: false,
                follow_up_date: '2026-07-05',
            },
            created_at: '',
            updated_at: '',
        },
        {
            id: 'r3',
            sheet_id: 's1',
            position: 3,
            values: { business_name: 'Gamma Grill' },
            created_at: '',
            updated_at: '',
        },
    ];

    it('filters rows by query, text, boolean, date, and emptiness', () => {
        expect(filterTrackerRows(rows, columns, 'bakery', []).map((row) => row.id)).toEqual(['r2']);
        expect(
            filterTrackerRows(rows, columns, '', [
                { id: 'f1', columnKey: 'assignee', operator: 'equals', value: 'hana' },
                { id: 'f2', columnKey: 'contacted', operator: 'is_true' },
            ]).map((row) => row.id)
        ).toEqual(['r1']);
        expect(
            filterTrackerRows(rows, columns, '', [
                { id: 'f1', columnKey: 'follow_up_date', operator: 'after', value: '2026-07-06' },
            ]).map((row) => row.id)
        ).toEqual(['r1']);
        expect(
            filterTrackerRows(rows, columns, '', [
                { id: 'f1', columnKey: 'assignee', operator: 'is_empty' },
            ]).map((row) => row.id)
        ).toEqual(['r3']);
    });

    it('sorts non-empty values while keeping empty cells last', () => {
        const assigneeColumn = columns[1];
        const contactedColumn = columns[2];
        expect(
            sortTrackerRows(rows, assigneeColumn, 'asc').map((row) => row.id)
        ).toEqual(['r2', 'r1', 'r3']);
        expect(
            sortTrackerRows(rows, assigneeColumn, 'desc').map((row) => row.id)
        ).toEqual(['r1', 'r2', 'r3']);
        expect(
            sortTrackerRows(rows, contactedColumn, 'desc').map((row) => row.id)
        ).toEqual(['r1', 'r2', 'r3']);
    });

    it('computes column breakdowns and converts them into filters', () => {
        const assigneeColumn = columns[1];
        const breakdown = computeColumnBreakdown(rows, assigneeColumn);
        const hanaItem = breakdown.find((item) => item.label === 'Hana');
        expect(hanaItem).toMatchObject({ count: 1, share: 33 });
        expect(breakdown.find((item) => item.value === '__empty__')).toMatchObject({
            label: 'Unassigned',
            count: 1,
        });

        const filter = filterForBreakdownValue(assigneeColumn, hanaItem!, 'filter-1');
        expect(filter).toEqual({
            id: 'filter-1',
            columnKey: 'assignee',
            operator: 'equals',
            value: 'Hana',
        });
        expect(trackerFilterMatchesBreakdown(filter, assigneeColumn, hanaItem!)).toBe(true);

        const contactedColumn = columns[2];
        const booleanItem = { value: 'true', label: 'Yes', count: 1, share: 33 };
        const booleanFilter = filterForBreakdownValue(contactedColumn, booleanItem);
        expect(booleanFilter).toMatchObject({ operator: 'is_true' });
        expect(booleanFilter.value).toBeUndefined();
    });

    it('creates default filters from a column and builds CSV output', () => {
        const defaultFilter = createDefaultFilter(columns[2], 'filter-2');
        expect(defaultFilter).toEqual({
            id: 'filter-2',
            columnKey: 'contacted',
            operator: 'is_true',
            value: undefined,
        });

        const csv = buildTrackerCsv(columns.slice(0, 3), [
            {
                id: 'r1',
                sheet_id: 's1',
                position: 1,
                values: {
                    business_name: 'Cafe, "Alpha"',
                    assignee: 'Hana',
                    contacted: true,
                },
                created_at: '',
                updated_at: '',
            },
        ]);
        expect(csv).toBe(
            'Business Name,Assignee,Contacted\r\n"Cafe, ""Alpha""",Hana,Yes'
        );
    });
});
