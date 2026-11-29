/**
 * The pure half of the personal tags on "All places" (PLC-21): what an
 * entry's tags are read from, which rows belong to which entry, and where a
 * new tag is put.
 */
import type { LibraryEntryTagRow } from '../../../../src/db/repositories/PlacesLibrary.repository';
import {
  assignmentOf,
  tagsByEntry,
  tagTargetsOf,
  uniqueIds,
} from '../../../../src/nest/places-library/place-tags.helpers';
import type { EntryRows } from '../../../../src/nest/places-library/places-library.helpers';

import { describe, expect, it } from 'vitest';

const entry = (anchor: number, parts: { identity?: number; trips?: number[]; saved?: number[] }): EntryRows =>
  ({
    anchor,
    identity: parts.identity === undefined ? null : { id: parts.identity },
    trips: (parts.trips ?? []).map((id) => ({ id })),
    saved: (parts.saved ?? []).map((id) => ({ id })),
    linked: new Set<string>(),
  }) as unknown as EntryRows;

const row = (id: number, name: string, on: Partial<LibraryEntryTagRow>): LibraryEntryTagRow => ({
  id,
  name,
  color: null,
  user_place_id: null,
  merged_into_id: null,
  place_id: null,
  collection_place_id: null,
  ...on,
});

describe('place-tags helpers', () => {
  it('PTAGH-001: the targets of entries are their own places, trip places and saved places', () => {
    expect(
      tagTargetsOf([entry(23, { identity: 5, trips: [1], saved: [2] }), entry(9, { trips: [2], saved: [3, 4] })]),
    ).toEqual({
      identityIds: [5],
      placeIds: [1, 2],
      collectionPlaceIds: [2, 3, 4],
    });
  });

  it('PTAGH-002: each entry gets the tags on its own place, a merged one, and its uses, once each', () => {
    const own = entry(23, { identity: 5, trips: [1] });
    const trip = entry(9, { trips: [2], saved: [7] });
    const rows = [
      row(1, 'A', { user_place_id: 5 }),
      row(1, 'A', { place_id: 1 }),
      row(2, 'B', { user_place_id: 6, merged_into_id: 5 }),
      row(3, 'C', { collection_place_id: 7 }),
      row(4, 'D', { user_place_id: 8 }),
      row(5, 'E', { place_id: 99 }),
    ];
    expect(tagsByEntry([own, trip], rows)).toEqual([
      [
        { id: 1, name: 'A', color: null },
        { id: 2, name: 'B', color: null },
      ],
      [{ id: 3, name: 'C', color: null }],
    ]);
    expect(tagsByEntry([trip], [row(4, 'D', { user_place_id: 8 })])).toEqual([[]]);
  });

  it('PTAGH-003: a new tag goes on the own place, else the trip place or saved place the entry is', () => {
    expect(assignmentOf(5 * 4 + 3, 9)).toEqual({
      tag_id: 9,
      user_place_id: 5,
      place_id: null,
      collection_place_id: null,
    });
    expect(assignmentOf(6 * 4 + 1, 9)).toEqual({
      tag_id: 9,
      user_place_id: null,
      place_id: 6,
      collection_place_id: null,
    });
    expect(assignmentOf(7 * 4 + 2, 9)).toEqual({
      tag_id: 9,
      user_place_id: null,
      place_id: null,
      collection_place_id: 7,
    });
    expect(uniqueIds([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
  });
});
