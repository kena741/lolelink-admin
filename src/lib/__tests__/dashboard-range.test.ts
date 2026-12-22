import { describe, expect, it } from 'vitest';
import {
    getDashboardRangeWindow,
    isDateInDashboardRange,
} from '@/lib/dashboard-range';

describe('dashboard-range', () => {
    it('includes recent dates in 30d window and excludes older', () => {
        const now = new Date();
        const recent = new Date(now);
        recent.setDate(now.getDate() - 5);
        const old = new Date(now);
        old.setDate(now.getDate() - 40);

        expect(isDateInDashboardRange(recent.toISOString(), '30d')).toBe(true);
        expect(isDateInDashboardRange(old.toISOString(), '30d')).toBe(false);
        expect(isDateInDashboardRange(old.toISOString(), 'all')).toBe(true);
    });

    it('uses inclusive calendar windows that match dashboard chart buckets', () => {
        const now = new Date(2026, 11, 18, 15, 30, 0);
        const sevenDay = getDashboardRangeWindow('7d', now);
        const thirtyDay = getDashboardRangeWindow('30d', now);

        expect(sevenDay?.start).toEqual(new Date(2026, 11, 12, 0, 0, 0));
        expect(sevenDay?.end).toEqual(new Date(2026, 11, 19, 0, 0, 0));
        expect(thirtyDay?.start).toEqual(new Date(2026, 10, 19, 0, 0, 0));
        expect(thirtyDay?.end).toEqual(new Date(2026, 11, 19, 0, 0, 0));

        // Today's activity must be included in 30d, and day 31 excluded.
        expect(isDateInDashboardRange(new Date(2026, 11, 18, 23, 59).toISOString(), '30d', now)).toBe(true);
        expect(isDateInDashboardRange(new Date(2026, 10, 19, 0, 0).toISOString(), '30d', now)).toBe(true);
        expect(isDateInDashboardRange(new Date(2026, 10, 18, 23, 59).toISOString(), '30d', now)).toBe(false);
        expect(isDateInDashboardRange(new Date(2026, 11, 12, 0, 0).toISOString(), '7d', now)).toBe(true);
        expect(isDateInDashboardRange(new Date(2026, 11, 11, 23, 59).toISOString(), '7d', now)).toBe(false);
    });

    it('treats today as the local calendar day', () => {
        const now = new Date(2026, 11, 18, 1, 0, 0);
        expect(isDateInDashboardRange(new Date(2026, 11, 18, 0, 1).toISOString(), 'today', now)).toBe(true);
        expect(isDateInDashboardRange(new Date(2026, 11, 17, 23, 59).toISOString(), 'today', now)).toBe(false);
    });
});
