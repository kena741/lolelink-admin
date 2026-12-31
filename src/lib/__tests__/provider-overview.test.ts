import { describe, expect, it } from 'vitest';
import {
    HIRE_STATE_DESCRIPTIONS,
    HIRE_STATE_LABELS,
    summarizeHires,
    summarizeServices,
} from '@/lib/provider-overview';

describe('summarizeHires', () => {
    const row = (id: string, status: string, hireStage?: string) => ({ id, providerId: 'p', status, hireStage });

    it('takes the strongest current state and counts finished jobs separately', () => {
        const { p } = summarizeHires([row('1', 'pending'), row('2', 'admin_paid'), row('3', 'accepted', 'hired'), row('4', 'completed')]);
        expect(p.state).toBe('hired');
        expect(p.engagements.map((e) => e.state)).toEqual(['hired', 'on_job', 'requested']);
        expect(p.completed).toBe(1);
    });

    it('ignores dead bookings and does not treat a completed job as a hire', () => {
        const { p } = summarizeHires([
            row('1', 'cancelled', 'hired'),
            row('2', 'rejected'),
            row('3', 'completed'),
            row('4', 'completed', 'hired'),
        ]);
        expect(p.state).toBe('available');
        expect(p.completed).toBe(2);
    });

    it('recognises legacy booking status names', () => {
        const { p } = summarizeHires([row('1', 'on_going'), row('2', 'hold')]);
        expect(p.engagements.map((e) => e.state)).toEqual(['trial', 'on_job']);
    });

    it('uses pending hire stages for dedicated hired and awaiting states', () => {
        const { p } = summarizeHires([
            row('1', 'pending', 'hired'),
            row('2', 'pending', 'upcoming'),
        ]);
        expect(p.state).toBe('hired');
        expect(p.engagements.map((e) => e.state)).toEqual(['hired', 'requested']);
    });
});

describe('hire state labels', () => {
    it('keeps Hired distinct from On a job', () => {
        expect(HIRE_STATE_LABELS.hired).toBe('Hired');
        expect(HIRE_STATE_LABELS.on_job).toBe('On a job');
        expect(HIRE_STATE_DESCRIPTIONS.hired).toMatch(/hire pipeline/i);
        expect(HIRE_STATE_DESCRIPTIONS.on_job).toMatch(/not been marked Hired/i);
    });
});

describe('summarizeServices', () => {
    it('groups subcategories and splits live from pending', () => {
        const base = { providerId: 'p', categoryName: 'Home', status: true };
        const { p } = summarizeServices([
            { ...base, subCategoryName: 'Cleaning', approved: true },
            { ...base, subCategoryName: 'Cooking', approved: false },
            { ...base, subCategoryName: 'Cleaning', approved: true, status: false },
            { ...base, subCategoryName: 'Cleaning', approved: true, isArchived: true },
        ]);
        expect(p).toMatchObject({
            live: 1,
            pending: 1,
            paused: 1,
            categories: [{ name: 'Home', subCategories: ['Cleaning', 'Cooking'] }],
        });
    });
});
