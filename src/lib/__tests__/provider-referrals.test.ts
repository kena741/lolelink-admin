import { describe, expect, it } from 'vitest';
import { countReferralsByProvider } from '../provider-referrals';

describe('countReferralsByProvider', () => {
    it('counts referred providers per referrer and ignores self-links', () => {
        expect(
            countReferralsByProvider([
                { id: 'a', referred_by: null },
                { id: 'b', referred_by: 'a' },
                { id: 'c', referred_by: 'a' },
                { id: 'd', referred_by: 'b' },
                { id: 'e', referred_by: 'e' },
            ])
        ).toEqual({ a: 2, b: 1 });
    });
});
