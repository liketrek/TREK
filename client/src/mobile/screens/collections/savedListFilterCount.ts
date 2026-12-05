import type { useCollections } from '../../../pages/collections/useCollections';

export function savedListFilterCount(c: ReturnType<typeof useCollections>) {
  return [
    c.statusFilter !== 'all',
    c.categoryFilter !== 'all',
    !c.isAllSaved && c.labelFilter.length > 0,
    c.ratingFilter !== 'all',
  ].filter(Boolean).length;
}
