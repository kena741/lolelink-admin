import { describe, expect, it } from 'vitest';
import { sanitizeStorageFilename } from '@/lib/upload';

describe('sanitizeStorageFilename', () => {
    it('removes spaces and non-breaking characters from storage keys', () => {
        expect(
            sanitizeStorageFilename(
                'Screenshot 2026-12-20 at 4.35.19\u202fPM.jpg'
            )
        ).toBe('Screenshot_2026-12-20_at_4.35.19_PM.jpg');
    });

    it('uses a safe fallback when a filename contains no supported characters', () => {
        expect(sanitizeStorageFilename('\u202f\u202f')).toBe('file');
    });
});
