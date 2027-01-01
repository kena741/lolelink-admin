import { describe, expect, it } from 'vitest';
import { isCycleRemindersUnavailableStatus } from '@/lib/cycle-reminders';

describe('isCycleRemindersUnavailableStatus', () => {
    it('treats missing routes and bad-UUID routing as unavailable', () => {
        expect(isCycleRemindersUnavailableStatus(404)).toBe(true);
        expect(isCycleRemindersUnavailableStatus(422)).toBe(true);
    });

    it('keeps real server and auth errors as errors', () => {
        expect(isCycleRemindersUnavailableStatus(500)).toBe(false);
        expect(isCycleRemindersUnavailableStatus(401)).toBe(false);
    });
});
