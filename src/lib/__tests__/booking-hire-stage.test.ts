import { describe, expect, it } from 'vitest';
import {
    hireStageUpdatePatch,
    isTestingOverdue,
    resolveHireStage,
    testingCountdownLabel,
    testingWindowFrom,
} from '@/lib/booking-hire-stage';

describe('booking-hire-stage', () => {
    it('resolves stored stage first', () => {
        expect(resolveHireStage({ hire_stage: 'hired', status: 'pending' })).toBe('hired');
    });

    it('backfills from status when hire_stage null', () => {
        expect(resolveHireStage({ hire_stage: null, status: 'completed' })).toBe('hired');
        expect(resolveHireStage({ hire_stage: null, status: 'hold' })).toBe('testing');
        expect(resolveHireStage({ hire_stage: null, status: 'pending' })).toBe('upcoming');
        expect(resolveHireStage({ hire_stage: null, status: 'cancelled' })).toBe('cancelled');
        expect(resolveHireStage({ hire_stage: null, status: 'declined' })).toBe('cancelled');
        expect(resolveHireStage({ hire_stage: null, status: 'rejected' })).toBe('cancelled');
    });

    it('sets 2-day testing window when entering testing without dates', () => {
        const patch = hireStageUpdatePatch('testing', {});
        expect(patch.hire_stage).toBe('testing');
        expect(typeof patch.testing_started_at).toBe('string');
        expect(typeof patch.testing_ends_at).toBe('string');
        const start = Date.parse(String(patch.testing_started_at));
        const end = Date.parse(String(patch.testing_ends_at));
        expect(end - start).toBe(2 * 24 * 60 * 60 * 1000);
    });

    it('keeps existing testing window', () => {
        const patch = hireStageUpdatePatch('testing', {
            testing_started_at: '2026-01-01T00:00:00.000Z',
            testing_ends_at: '2026-01-03T00:00:00.000Z',
        });
        expect(patch).toEqual({ hire_stage: 'testing' });
    });

    it('does not write hire_cancelled_from for active stages', () => {
        expect(hireStageUpdatePatch('upcoming', {})).toEqual({ hire_stage: 'upcoming' });
        expect(hireStageUpdatePatch('hired', {})).toEqual({ hire_stage: 'hired' });
    });

    it('records the prior active stage when cancelling', () => {
        expect(hireStageUpdatePatch('cancelled', { hire_stage: 'testing' })).toEqual({
            hire_stage: 'cancelled',
            hire_cancelled_from: 'testing',
        });
    });

    it('detects overdue testing', () => {
        const { testing_ends_at } = testingWindowFrom(new Date('2020-01-01T00:00:00.000Z'));
        expect(isTestingOverdue(testing_ends_at, Date.parse('2020-01-10T00:00:00.000Z'))).toBe(true);
        expect(isTestingOverdue(testing_ends_at, Date.parse('2020-01-01T12:00:00.000Z'))).toBe(false);
    });

    it('labels overdue with day count', () => {
        expect(
            testingCountdownLabel('2026-12-07T00:00:00.000Z', Date.parse('2026-12-10T12:00:00.000Z'))
        ).toBe('3d overdue');
        expect(
            testingCountdownLabel('2026-12-10T12:00:00.000Z', Date.parse('2026-12-10T13:00:00.000Z'))
        ).toBe('1d overdue');
    });
});
