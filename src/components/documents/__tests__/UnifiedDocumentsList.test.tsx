import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UnifiedDocumentsList, type UnifiedDocumentItem } from '../UnifiedDocumentsList';

const items: UnifiedDocumentItem[] = [
    {
        id: 'v1',
        kind: 'verification',
        title: 'Trade licence',
        statusLabel: 'Pending',
        statusTone: 'amber',
    },
    {
        id: 'r1',
        kind: 'request',
        title: 'National ID',
        statusLabel: 'Awaiting upload',
        statusTone: 'amber',
    },
    {
        id: 's1',
        kind: 'shared',
        title: 'Provider agreement',
        statusLabel: 'Awaiting signed copy',
        statusTone: 'amber',
    },
];

function renderList() {
    const onFilterChange = vi.fn();
    render(
        <UnifiedDocumentsList
            items={items}
            filter="all"
            onFilterChange={onFilterChange}
            counts={{ all: 3, verification: 1, request: 1, shared: 1 }}
            emptyMessage="Nothing here"
        />
    );
    return { onFilterChange };
}

describe('UnifiedDocumentsList', () => {
    it('shows every document kind in one list with filter counts', () => {
        renderList();

        expect(screen.getByText('Trade licence')).not.toBeNull();
        expect(screen.getByText('National ID')).not.toBeNull();
        expect(screen.getByText('Provider agreement')).not.toBeNull();
        expect(screen.getByRole('button', { name: /All\s*3/ })).not.toBeNull();
        expect(screen.getByRole('button', { name: /Verification\s*1/ })).not.toBeNull();
        expect(screen.getByRole('button', { name: /Request\s*1/ })).not.toBeNull();
        expect(screen.getByRole('button', { name: /Shared\s*1/ })).not.toBeNull();
    });

    it('requests the selected filter when a filter chip is clicked', () => {
        const { onFilterChange } = renderList();

        fireEvent.click(screen.getByRole('button', { name: /Request\s*1/ }));

        expect(onFilterChange).toHaveBeenCalledWith('request');
    });

    it('only shows matching kinds when filtered', () => {
        render(
            <UnifiedDocumentsList
                items={items}
                filter="shared"
                onFilterChange={() => {}}
                counts={{ all: 3, verification: 1, request: 1, shared: 1 }}
                emptyMessage="Nothing here"
            />
        );

        expect(screen.getByText('Provider agreement')).not.toBeNull();
        expect(screen.queryByText('Trade licence')).toBeNull();
        expect(screen.queryByText('National ID')).toBeNull();
    });
});
