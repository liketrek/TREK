// FE-STORE-COLUNION-001 to FE-STORE-COLUNION-003: the places of several lists, each place once.
import type { CollectionPlace } from '@trek/shared';
import { describe, expect, it } from 'vitest';

import { copiesOf, distinctPlaces } from './collectionUnion';

const saved = (id: number, over: Partial<CollectionPlace> = {}): CollectionPlace => ({
  id,
  collection_id: 1,
  name: `Place ${id}`,
  status: 'idea',
  ...over,
});

describe('distinctPlaces', () => {
  it('FE-STORE-COLUNION-001: copies saved from one trip place are one place, the first one read stands for it', () => {
    const tower = saved(9, { collection_id: 1, name: 'Belem Tower', source_trip_id: 1, source_place_id: 1 });
    const again = saved(10, { collection_id: 2, name: 'Belem Tower', source_trip_id: 1, source_place_id: 1 });
    const other = saved(11, { collection_id: 2, source_trip_id: 1, source_place_id: 2 });
    expect(distinctPlaces([tower, again, other])).toEqual([tower, other]);
  });

  it('FE-STORE-COLUNION-002: saved places of no trip stay apart, even under one name', () => {
    const a = saved(1, { name: 'Senso-ji' });
    const b = saved(2, { collection_id: 2, name: 'Senso-ji' });
    expect(distinctPlaces([a, b])).toEqual([a, b]);
    expect(distinctPlaces([])).toEqual([]);
  });

  it('FE-STORE-COLUNION-003: each saved place knows every copy of its place, and a lone one only itself', () => {
    const tower = saved(9, { source_place_id: 1 });
    const again = saved(10, { collection_id: 2, source_place_id: 1 });
    const lone = saved(11);
    const copies = copiesOf([tower, again, lone]);
    expect(copies.get(9)).toEqual([9, 10]);
    expect(copies.get(10)).toEqual([9, 10]);
    expect(copies.get(11)).toEqual([11]);
  });
});
