/**
 * The payouts API can return withdrawal rows without the provider name or bank
 * details. Fill the gaps from endpoints the admin already uses. Values stored on
 * the withdrawal itself are never overwritten.
 */
type Row = Record<string, unknown>;

export interface PayoutBankDetails {
    bankName?: string;
    bankCode?: string;
    accountNumber?: string;
    holderName?: string;
    swiftCode?: string;
    branchCity?: string;
    branchCountry?: string;
}

export interface EnrichablePayout {
    providerId: string;
    provider_name?: string;
    bankDetails?: PayoutBankDetails | null;
}

/** Returns the parsed JSON body, or null when the request fails. */
export type GetJson = (path: string) => Promise<{ data?: unknown } | null>;

function text(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function personName(row: Row): string | undefined {
    const full = [text(row.firstName ?? row.first_name), text(row.lastName ?? row.last_name)]
        .filter(Boolean)
        .join(' ');
    return full || text(row.name) || text(row.companyName);
}

/** Use the saved account only if it is the account on the request (or the request has none). */
function fillBank(current: PayoutBankDetails, saved: Row): PayoutBankDetails {
    const digits = (value?: string) => (value ?? '').replace(/\s+/g, '');
    const savedAccount = text(saved.accountNumber);
    const sameAccount = current.accountNumber
        ? digits(current.accountNumber) === digits(savedAccount)
        : !current.bankName;
    if (!sameAccount) return current;
    return {
        ...current,
        bankName: current.bankName ?? text(saved.bankName),
        bankCode: current.bankCode ?? text(saved.method_code),
        accountNumber: current.accountNumber ?? savedAccount,
        holderName: current.holderName ?? text(saved.holderName),
        swiftCode: current.swiftCode ?? text(saved.swiftCode),
        branchCity: current.branchCity ?? text(saved.branchCity),
        branchCountry: current.branchCountry ?? text(saved.branchCountry),
    };
}

export async function enrichPayoutRequests<T extends EnrichablePayout>(
    requests: T[],
    getJson: GetJson
): Promise<T[]> {
    const names = new Map<string, string>();

    if (requests.some((r) => !r.provider_name)) {
        const list = (await getJson('/api/admin/providers?includeArchived=true'))?.data;
        for (const row of Array.isArray(list) ? (list as Row[]) : []) {
            const name = personName(row);
            if (!name) continue;
            for (const key of [row.id, row.userId, row.user_id]) {
                const id = text(key);
                if (id) names.set(id, name);
            }
        }
    }

    // Customer withdrawals store the customer id in providerId.
    const unnamed = [
        ...new Set(
            requests
                .filter((r) => !r.provider_name && r.providerId && !names.has(r.providerId))
                .map((r) => r.providerId)
        ),
    ];
    await Promise.all(
        unnamed.map(async (id) => {
            const data = (await getJson(`/api/admin/customers/${encodeURIComponent(id)}`))?.data;
            const name = data ? personName(data as Row) : undefined;
            if (name) names.set(id, `${name} (customer)`);
        })
    );

    const needsBank = (r: T) => !r.bankDetails?.bankName || !r.bankDetails?.accountNumber;
    const bankIds = [...new Set(requests.filter(needsBank).map((r) => r.providerId).filter(Boolean))];
    const banks = new Map<string, Row>();
    await Promise.all(
        bankIds.map(async (id) => {
            const data = (await getJson(`/api/admin/providers/${encodeURIComponent(id)}/bank-details`))?.data;
            if (data) banks.set(id, data as Row);
        })
    );

    return requests.map((r) => {
        const saved = banks.get(r.providerId);
        return {
            ...r,
            provider_name: r.provider_name || names.get(r.providerId),
            bankDetails: saved && needsBank(r) ? fillBank(r.bankDetails ?? {}, saved) : r.bankDetails,
        };
    });
}
