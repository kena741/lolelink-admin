export const CYCLE_REMINDER_OFFSETS = [15, 10, 5, 3, 2, 0] as const;

export type CycleReminderOffset = (typeof CYCLE_REMINDER_OFFSETS)[number];

export interface CycleReminderLogEntry {
    sentAt: string;
    channel: 'sms' | 'push' | 'both';
    adminId?: string | null;
}

export type CycleReminderLog = Partial<Record<string, CycleReminderLogEntry>>;

export function daysUntilPeriodEnd(periodEndIso: string, now = new Date()): number | null {
    const end = Date.parse(periodEndIso);
    if (!Number.isFinite(end)) return null;
    const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const endDate = new Date(end);
    const startOfEnd = Date.UTC(
        endDate.getUTCFullYear(),
        endDate.getUTCMonth(),
        endDate.getUTCDate()
    );
    return Math.round((startOfEnd - startOfToday) / 86_400_000);
}

export function activeReminderOffset(daysLeft: number | null): CycleReminderOffset | null {
    if (daysLeft === null) return null;
    return (CYCLE_REMINDER_OFFSETS as readonly number[]).includes(daysLeft)
        ? (daysLeft as CycleReminderOffset)
        : null;
}

export function reminderLabel(offset: number): string {
    if (offset === 0) return 'Final day';
    return `${offset} days before`;
}

/** True when the deployed API does not expose the cycle-reminder routes yet. */
export function isCycleRemindersUnavailableStatus(status: number): boolean {
    return status === 404 || status === 405 || status === 422;
}
