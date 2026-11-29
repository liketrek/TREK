/**
 * The pure halves of "All places": entry keys, the cursor, votes and how an
 * entry is put together from its rows.
 */
import type {
  LibraryCollectionPlaceRow,
  LibraryTripPlaceRow,
} from '../../../../src/db/repositories/PlacesLibrary.repository';
import {
  decodeLibraryCursor,
  encodeLibraryCursor,
  entryKey,
  entryOf,
  groupBy,
  ratingOf,
  rowsByAnchor,
} from '../../../../src/nest/places-library/places-library.helpers';

import { describe, expect, it } from 'vitest';

const facts = {
  address: null,
  lat: 1,
  lng: 2,
  image_url: null,
  updated_at: '2026-11-01 10:00:00',
  description: null,
  website: null,
  phone: null,
  category_id: 3,
  category_name: 'Food',
  category_color: '#f00',
  category_icon: null,
};
const trip: LibraryTripPlaceRow = {
  ...facts,
  id: 10,
  trip_id: 5,
  name: 'Café',
  trip_title: 'Alps',
  trip_start: null,
  trip_end: null,
  trip_owner_id: 1,
};
const saved = (id: number, grouped: number | null, extra: Partial<LibraryCollectionPlaceRow> = {}) =>
  ({
    ...facts,
    id,
    collection_id: 4,
    collection_name: 'Food',
    status: 'odd-status',
    name: `Saved ${id}`,
    grouped_place_id: grouped,
    category_id: null,
    category_name: null,
    ...extra,
  }) satisfies LibraryCollectionPlaceRow;

const access = { canEditTrip: () => true, canEditList: () => false };

describe('places-library helpers', () => {
  it('names an entry by its trip place, else by its saved place', () => {
    expect(entryKey(10)).toBe('trip:10');
    expect(entryKey(-4)).toBe('list:4');
  });

  it('hands out a cursor that only its own sort reads back', () => {
    const cursor = encodeLibraryCursor('name', { anchor_key: -4, sort_name: 'café', sort_time: '2026' });
    expect(decodeLibraryCursor('name', cursor)).toEqual({ value: 'café', key: -4 });
    expect(decodeLibraryCursor('updated', cursor)).toBeNull();
    const byTime = encodeLibraryCursor('updated', { anchor_key: 3, sort_name: 'x', sort_time: '2026-01-01' });
    expect(decodeLibraryCursor('updated', byTime)).toEqual({ value: '2026-01-01', key: 3 });
    expect(decodeLibraryCursor('name', '%%%')).toBeNull();
    expect(decodeLibraryCursor('name', Buffer.from('{"a":1}').toString('base64url'))).toBeNull();
  });

  it('sums the votes and finds the user’s own', () => {
    expect(ratingOf([], 1)).toEqual({ average: null, count: 0, mine: null });
    const rows = [
      { target_id: 1, user_id: 1, rating: 5 },
      { target_id: 1, user_id: 2, rating: 2 },
    ];
    expect(ratingOf(rows, 1)).toEqual({ average: 3.5, count: 2, mine: 5 });
    expect(ratingOf(rows, 9)).toEqual({ average: 3.5, count: 2, mine: null });
  });

  it('puts an entry together from its rows, the trip place leading', () => {
    const rows = rowsByAnchor([10, -7, -99, 42], [trip], [saved(6, 10, { image_url: '/u/6.jpg' }), saved(7, null)]);
    expect(rows.map((row) => row.anchor)).toEqual([10, -7]);
    const [first, second] = rows;
    if (!first || !second) throw new Error('expected two entries');
    const grouped = entryOf(first, access);
    expect(grouped).toMatchObject({
      key: 'trip:10',
      name: 'Café',
      category: { id: 3, name: 'Food', color: '#f00', icon: null },
      image_url: '/u/6.jpg',
    });
    expect(grouped.origins).toEqual([
      expect.objectContaining({ kind: 'trip', can_edit: true, read_only: false }),
      expect.objectContaining({ kind: 'list', collection_place_id: 6, status: 'idea', can_edit: false }),
    ]);
    const alone = entryOf(second, access);
    expect(alone).toMatchObject({ key: 'list:7', name: 'Saved 7', category: null, image_url: null });
  });

  it('groups rows by a numeric field in order', () => {
    const groups = groupBy([{ k: 1 }, { k: 2 }, { k: 1 }], (row) => row.k);
    expect([...groups.entries()]).toEqual([
      [1, [{ k: 1 }, { k: 1 }]],
      [2, [{ k: 2 }]],
    ]);
  });
});
