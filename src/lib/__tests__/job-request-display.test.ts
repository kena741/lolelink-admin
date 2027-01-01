import { describe, expect, it } from 'vitest';
import { jobRequestColumnVisibility, normalizeJobRequestDisplay } from '@/lib/job-request-display';

describe('normalizeJobRequestDisplay', () => {
    it('reads staging camelCase isPaid and missing service/bids safely', () => {
        expect(
            normalizeJobRequestDisplay({
                id: 'jr-1',
                isPaid: true,
                customerDisplayName: 'Aster',
            })
        ).toEqual({ isPaid: true, serviceName: null, bidCount: null });
    });

    it('keeps legacy serviceModelList, bidList and snake_case is_paid', () => {
        expect(
            normalizeJobRequestDisplay({
                is_paid: true,
                serviceModelList: [{ serviceName: 'Plumbing' }],
                bidList: [{ price: '10' }, { price: '12' }],
            })
        ).toEqual({ isPaid: true, serviceName: 'Plumbing', bidCount: 2 });
    });
});

describe('jobRequestColumnVisibility', () => {
    it('hides Service and Bids columns when staging returns no data', () => {
        expect(
            jobRequestColumnVisibility([
                { serviceName: null, bidCount: null },
                { serviceName: null, bidCount: null },
            ])
        ).toEqual({ service: false, bids: false });
    });

    it('shows columns when legacy rows carry the data', () => {
        expect(
            jobRequestColumnVisibility([{ serviceName: 'Plumbing', bidCount: 0 }])
        ).toEqual({ service: true, bids: true });
    });
});
