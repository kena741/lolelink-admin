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
