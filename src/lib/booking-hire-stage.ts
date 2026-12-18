/** Ops hire pipeline on booked_service (Looking stays on job_request). */

export const HIRE_STAGES = ['upcoming', 'testing', 'hired', 'cancelled'] as const;
export type HireStage = (typeof HIRE_STAGES)[number];

/** Active pipeline stages (excludes cancelled). */
export const ACTIVE_HIRE_STAGES = ['upcoming', 'testing', 'hired'] as const;
export type ActiveHireStage = (typeof ACTIVE_HIRE_STAGES)[number];

export const HIRE_STAGE_LABELS: Record<HireStage, string> = {
    upcoming: 'Upcoming',
    testing: 'Testing',
    hired: 'Hired',
    cancelled: 'Cancelled',
};

export function isActiveHireStage(value: unknown): value is ActiveHireStage {
    return (
        typeof value === 'string' &&
        (ACTIVE_HIRE_STAGES as readonly string[]).includes(value)
    );
}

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
    if (status === 'cancelled' || status === 'declined' || status === 'rejected') {
        return 'cancelled';
    }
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
        hire_stage?: string | null;
        hire_cancelled_from?: string | null;
        testing_started_at?: string | null;
        testing_ends_at?: string | null;
    }
): Record<string, unknown> {
    if (next === 'cancelled') {
        const from = isActiveHireStage(existing?.hire_stage)
            ? existing.hire_stage
            : 'upcoming';
        return { hire_stage: 'cancelled', hire_cancelled_from: from };
    }
    if (next === 'testing') {
        const hasWindow =
            Boolean(existing?.testing_started_at) && Boolean(existing?.testing_ends_at);
        // Only cancelled writes the optional hire_cancelled_from column, so older
        // databases without that migration can still move between active stages.
        return hasWindow
            ? { hire_stage: 'testing' as const }
            : { hire_stage: 'testing' as const, ...testingWindowFrom() };
    }
    return { hire_stage: next };
}

/** Stage to restore when leaving cancelled. */
export function restoreHireStageFrom(cancelledFrom: unknown): ActiveHireStage {
    return isActiveHireStage(cancelledFrom) ? cancelledFrom : 'upcoming';
}
