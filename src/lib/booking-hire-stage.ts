/** Ops hire pipeline on booked_service (Looking stays on job_request). */

export const HIRE_STAGES = ['upcoming', 'testing', 'hired'] as const;
export type HireStage = (typeof HIRE_STAGES)[number];

export const HIRE_STAGE_LABELS: Record<HireStage, string> = {
    upcoming: 'Upcoming',
    testing: 'Testing',
    hired: 'Hired',
};

export const TESTING_WINDOW_DAYS = 2;

export function isHireStage(value: unknown): value is HireStage {
    return typeof value === 'string' && (HIRE_STAGES as readonly string[]).includes(value);
}

export function resolveHireStage(row: {
    hire_stage?: string | null;
    status?: string | null;
}): HireStage {
    if (isHireStage(row.hire_stage)) return row.hire_stage;
    const status = (row.status ?? '').trim().toLowerCase();
    if (status === 'completed') return 'hired';
    if (status === 'hold') return 'testing';
    return 'upcoming';
}

export function testingWindowFrom(now = new Date()): {
    testing_started_at: string;
    testing_ends_at: string;
} {
    const start = new Date(now);
    const end = new Date(now);
    end.setUTCDate(end.getUTCDate() + TESTING_WINDOW_DAYS);
    return {
        testing_started_at: start.toISOString(),
        testing_ends_at: end.toISOString(),
    };
}

export function isTestingOverdue(testingEndsAt: string | null | undefined, now = Date.now()): boolean {
    if (!testingEndsAt) return false;
    const ms = Date.parse(testingEndsAt);
    return Number.isFinite(ms) && ms < now;
}

export function testingCountdownLabel(
    testingEndsAt: string | null | undefined,
    now = Date.now()
): string | null {
    if (!testingEndsAt) return null;
    const ms = Date.parse(testingEndsAt);
    if (!Number.isFinite(ms)) return null;
    const diff = ms - now;
    if (diff <= 0) {
        // ponytail: floor full days; <1d still shows 1d overdue
        const overdueDays = Math.max(1, Math.floor(-diff / (24 * 60 * 60 * 1000)));
        return `${overdueDays}d overdue`;
    }
    const hours = Math.ceil(diff / (60 * 60 * 1000));
    if (hours < 24) return `${hours}h left`;
    const days = Math.ceil(hours / 24);
    return `${days}d left`;
}

/** Build patch when changing hire_stage from the Kanban. */
export function hireStageUpdatePatch(
    next: HireStage,
    existing?: {
        testing_started_at?: string | null;
        testing_ends_at?: string | null;
    }
): Record<string, unknown> {
    if (next === 'testing') {
        const hasWindow =
            Boolean(existing?.testing_started_at) && Boolean(existing?.testing_ends_at);
        if (hasWindow) return { hire_stage: 'testing' };
        return { hire_stage: 'testing', ...testingWindowFrom() };
    }
    return { hire_stage: next };
}
