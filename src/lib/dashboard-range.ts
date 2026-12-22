export type DashboardRange = 'today' | '7d' | '30d' | 'all';

export interface DashboardRangeWindow {
    start: Date;
    end: Date;
}

function startOfDay(date: Date): Date {
    const next = new Date(date);
    next.setHours(0, 0, 0, 0);
    return next;
}

/**
 * Calendar-day window shared by stat filtering and chart buckets:
 * today = [today, tomorrow), 7d = [today-6, tomorrow), 30d = [today-29, tomorrow).
 */
export function getDashboardRangeWindow(
    range: DashboardRange,
    now: Date = new Date()
): DashboardRangeWindow | null {
    if (range === 'all') return null;
    const start = startOfDay(now);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    if (range === 'today') return { start, end };

    const days = range === '7d' ? 7 : 30;
    start.setDate(start.getDate() - (days - 1));
    return { start, end };
}

export function parseDashboardRange(value: string | null | undefined): DashboardRange | null {
    const normalized = (value ?? '').trim().toLowerCase();
    if (normalized === 'today' || normalized === '7d' || normalized === '30d' || normalized === 'all') {
        return normalized;
    }
    return null;
}

/** Matches dashboard payout-health date window (paymentDate || createdDate). */
export function isDateInDashboardRange(
    dateString: string | null | undefined,
    range: DashboardRange,
    now: Date = new Date()
): boolean {
    if (range === 'all') return true;
    if (!dateString) return false;
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return false;

    const window = getDashboardRangeWindow(range, now);
    if (!window) return true;
    return date >= window.start && date < window.end;
}

export function dashboardRangeLabel(range: DashboardRange): string {
    if (range === 'today') return 'Today';
    if (range === '7d') return 'Last 7 days';
    if (range === '30d') return 'Last 30 days';
    return 'All time';
}
