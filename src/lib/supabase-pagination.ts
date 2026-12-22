export interface SupabasePageResult<T> {
    data: T[] | null;
    error: { message: string } | null;
}

export interface SupabaseRangeQuery<T> {
    range(from: number, to: number): PromiseLike<SupabasePageResult<T>>;
}

/**
 * Supabase/PostgREST silently caps each request (commonly 1000 rows).
 * Page through the full result set so dashboard totals never depend on table size.
 */
export async function fetchAllSupabaseRows<T>(
    buildQuery: () => SupabaseRangeQuery<T>,
    pageSize = 1000
): Promise<SupabasePageResult<T>> {
    const rows: T[] = [];
    let from = 0;

    while (true) {
        const { data, error } = await buildQuery().range(from, from + pageSize - 1);
        if (error) {
            return { data: rows.length > 0 ? rows : null, error };
        }
        const page = data ?? [];
        if (page.length === 0) break;
        rows.push(...page);
        from += page.length;
    }

    return { data: rows, error: null };
}
