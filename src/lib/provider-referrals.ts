export interface ProviderReferralRow {
    id: string;
    referred_by?: string | null;
}

export function countReferralsByProvider(
    providers: ProviderReferralRow[]
): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const provider of providers) {
        const referrerId = (provider.referred_by ?? '').trim();
        if (!referrerId || referrerId === provider.id) continue;
        counts[referrerId] = (counts[referrerId] ?? 0) + 1;
    }
    return counts;
}

export interface ReferralAnalytics {
    totalProviders: number;
    /** Providers whose referred_by points at an existing provider. */
    linkedCount: number;
    /** Providers with no referrer at all. */
    unlinkedCount: number;
    /** Providers whose referred_by id no longer exists (deleted referrer). */
    missingReferrerCount: number;
    /** Distinct providers who referred at least one other provider. */
    activeReferrerCount: number;
    /** linkedCount / totalProviders, one decimal. */
    referralRatePercent: number;
    /** Referrers ranked by referral count (existing providers only). */
    topReferrers: Array<{ referrerId: string; count: number; sharePercent: number }>;
}

export function buildReferralAnalytics(
    providers: ProviderReferralRow[],
    topLimit = 5
): ReferralAnalytics {
    const knownIds = new Set<string>();
    for (const provider of providers) {
        if (provider.id) knownIds.add(provider.id);
    }

    let linkedCount = 0;
    let unlinkedCount = 0;
    let missingReferrerCount = 0;
    for (const provider of providers) {
        const referrerId = (provider.referred_by ?? '').trim();
        if (!referrerId || referrerId === provider.id) {
            unlinkedCount += 1;
        } else if (knownIds.has(referrerId)) {
            linkedCount += 1;
        } else {
            missingReferrerCount += 1;
        }
    }

    const counts = countReferralsByProvider(providers);
    const topReferrers = Object.entries(counts)
        .filter(([referrerId]) => knownIds.has(referrerId))
        .map(([referrerId, count]) => ({
            referrerId,
            count,
            sharePercent:
                linkedCount > 0 ? Math.round((count / linkedCount) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.count - a.count || a.referrerId.localeCompare(b.referrerId))
        .slice(0, topLimit);

    return {
        totalProviders: providers.length,
        linkedCount,
        unlinkedCount,
        missingReferrerCount,
        activeReferrerCount: Object.keys(counts).filter((id) => knownIds.has(id)).length,
        referralRatePercent:
            providers.length > 0
                ? Math.round((linkedCount / providers.length) * 1000) / 10
                : 0,
        topReferrers,
    };
}

/**
 * True when setting `candidateReferrerId` as the referrer of `providerId`
 * would loop back on itself (a → b → a). Walks the referrer's own
 * referred_by chain; the visited set also stops on pre-existing loops.
 */
export function wouldCreateReferralCycle(
    providers: ProviderReferralRow[],
    providerId: string,
    candidateReferrerId: string
): boolean {
    const candidate = candidateReferrerId.trim();
    if (!candidate) return false;
    if (candidate === providerId) return true;

    const referredById = new Map<string, string>();
    for (const provider of providers) {
        const referrerId = (provider.referred_by ?? '').trim();
        if (provider.id && referrerId && referrerId !== provider.id) {
            referredById.set(provider.id, referrerId);
        }
    }

    const visited = new Set<string>();
    let cursor: string | undefined = candidate;
    while (cursor) {
        if (cursor === providerId) return true;
        if (visited.has(cursor)) return false;
        visited.add(cursor);
        cursor = referredById.get(cursor);
    }
    return false;
}
