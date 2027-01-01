import { describe, expect, it } from 'vitest';
import { normalizeService } from '@/features/provider/providerSlice';
import { mapServiceRowToEditServiceModel } from '@/features/service/editServiceSlice';

describe('edit service category fields', () => {
    it('keeps staging category id and name fields for the edit modal selects', () => {
        const [service] = normalizeService([
            {
                id: 'svc-1',
                provider_id: 'prov-1',
                serviceName: 'Pipe repair',
                categoryId: 'cat-1',
                categoryName: 'Home',
                subCategoryId: 'sub-1',
                subCategoryName: 'Plumbing',
            },
        ]);

        expect(service).toMatchObject({
            categoryId: 'cat-1',
            categoryName: 'Home',
            subCategoryId: 'sub-1',
            subCategoryName: 'Plumbing',
        });

        const mapped = mapServiceRowToEditServiceModel(service as unknown as Record<string, unknown>);
        expect(mapped).toMatchObject({
            categoryId: 'cat-1',
            subCategoryId: 'sub-1',
            categoryModel: { id: 'cat-1', categoryName: 'Home' },
            subCategoryModel: { id: 'sub-1', subCategoryName: 'Plumbing' },
        });
    });
});
