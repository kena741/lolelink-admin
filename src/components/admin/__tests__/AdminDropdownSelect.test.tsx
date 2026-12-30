import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AdminDropdownSelect } from '@/components/admin/AdminDropdownSelect';
import { Dialog, DialogBody } from '@/components/ui/dialog';

describe('AdminDropdownSelect', () => {
    it('renders its options in a body portal when opened inside a dialog', () => {
        const onChange = vi.fn();
        render(
            <Dialog open onClose={() => {}}>
                <DialogBody>
                    <AdminDropdownSelect
                        id="column-type"
                        value="text"
                        options={[
                            { value: 'text', label: 'Text' },
                            { value: 'boolean', label: 'Yes / No' },
                            { value: 'date', label: 'Date' },
                        ]}
                        onChange={onChange}
                    />
                </DialogBody>
            </Dialog>
        );

        fireEvent.click(screen.getByRole('button', { name: /text/i }));

        const listbox = screen.getByRole('listbox');
        expect(listbox.parentElement).toBe(document.body);
        expect(screen.getByRole('option', { name: 'Text' })).toBeTruthy();
        expect(screen.getByRole('option', { name: 'Yes / No' })).toBeTruthy();
        expect(screen.getByRole('option', { name: 'Date' })).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Date' }));
        expect(onChange).toHaveBeenCalledWith('date');
        expect(screen.queryByRole('listbox')).toBeNull();
    });
});
