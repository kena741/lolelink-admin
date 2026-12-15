import { describe, expect, it } from 'vitest';
import {
    buildReferralAnalytics,
    countReferralsByProvider,
    wouldCreateReferralCycle,
} from '../provider-referrals';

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

describe('buildReferralAnalytics', () => {
    it('separates linked, unlinked and missing-referrer providers', () => {
        const analytics = buildReferralAnalytics([
            { id: 'a', referred_by: null },
            { id: 'b', referred_by: 'a' },
            { id: 'c', referred_by: 'a' },
            { id: 'd', referred_by: 'ghost' },
            { id: 'e', referred_by: 'e' },
        ]);

        expect(analytics.totalProviders).toBe(5);
        expect(analytics.linkedCount).toBe(2);
        expect(analytics.unlinkedCount).toBe(2);
        expect(analytics.missingReferrerCount).toBe(1);
        expect(analytics.activeReferrerCount).toBe(1);
        expect(analytics.referralRatePercent).toBe(40);
        expect(analytics.topReferrers).toEqual([
            { referrerId: 'a', count: 2, sharePercent: 100 },
        ]);
    });

    it('handles an empty provider list', () => {
        const analytics = buildReferralAnalytics([]);
        expect(analytics.totalProviders).toBe(0);
        expect(analytics.referralRatePercent).toBe(0);
        expect(analytics.topReferrers).toEqual([]);
    });
});

describe('wouldCreateReferralCycle', () => {
    const providers = [
        { id: 'a', referred_by: null },
        { id: 'b', referred_by: 'a' },
        { id: 'c', referred_by: 'b' },
    ];

    it('flags a self-referral', () => {
        expect(wouldCreateReferralCycle(providers, 'a', 'a')).toBe(true);
    });

    it('flags an indirect loop (a referred by its own descendant)', () => {
        expect(wouldCreateReferralCycle(providers, 'a', 'c')).toBe(true);
    });

    it('allows a normal link and clearing the referrer', () => {
        expect(wouldCreateReferralCycle(providers, 'c', 'a')).toBe(false);
        expect(wouldCreateReferralCycle(providers, 'c', '')).toBe(false);
    });

    it('does not hang on a pre-existing loop', () => {
        const looped = [
            { id: 'x', referred_by: 'y' },
            { id: 'y', referred_by: 'x' },
            { id: 'z', referred_by: null },
        ];
        expect(wouldCreateReferralCycle(looped, 'z', 'x')).toBe(false);
    });
});
