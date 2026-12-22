import { describe, expect, it } from 'vitest';
import { fetchAllSupabaseRows, type SupabasePageResult } from '@/lib/supabase-pagination';

describe('fetchAllSupabaseRows', () => {
    it('pages through results until an empty page even when the server caps page size', async () => {
        const source = Array.from({ length: 25 }, (_, index) => ({ id: index }));
        const seenRanges: Array<[number, number]> = [];

        const result = await fetchAllSupabaseRows<{ id: number }>(
            () => ({
                range: async (from, to): Promise<SupabasePageResult<{ id: number }>> => {
                    seenRanges.push([from, to]);
                    // Simulate PostgREST max-rows=7 even though caller asked for 10.
                    const pageSize = Math.min(7, to - from + 1);
                    return {
                        data: source.slice(from, from + pageSize),
                        error: null,
                    };
                },
            }),
            10
        );

        expect(result.error).toBeNull();
        expect(result.data?.map((row) => row.id)).toEqual(source.map((row) => row.id));
        expect(seenRanges.at(-1)?.[0]).toBe(25);
    });

    it('returns rows fetched so far alongside the error', async () => {
        let call = 0;
        const result = await fetchAllSupabaseRows<{ id: number }>(
            () => ({
                range: async () => {
                    call += 1;
                    if (call === 1) return { data: [{ id: 1 }, { id: 2 }], error: null };
                    return { data: null, error: { message: 'boom' } };
                },
            }),
            2
        );

        expect(result).toEqual({
            data: [{ id: 1 }, { id: 2 }],
            error: { message: 'boom' },
        });
    });
});
