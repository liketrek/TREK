import {
  PLACES_LIBRARY_DUPLICATES_PAGE_MAX,
  PLACES_LIBRARY_LINK_MAX_USES,
  placesLibraryDuplicatesQuerySchema,
  placesLibraryDuplicatesResponseSchema,
  placesLibraryLinkRequestSchema,
  placesLibraryMergeRequestSchema,
  placesLibraryPairRequestSchema,
  placesLibraryUndoMergeRequestSchema,
  placesLibraryUnlinkRequestSchema,
} from './place-identity.schema';

import { describe, expect, it } from 'vitest';

const side = {
  key: 'trip:12',
  identity_id: null,
  name: 'Café',
  address: null,
  lat: 1,
  lng: 2,
  category: null,
  google_place_id: 'g',
  google_ftid: null,
  osm_id: null,
  origins: [
    {
      kind: 'trip',
      trip_id: 5,
      trip_title: 'Alps',
      trip_start: null,
      trip_end: null,
      place_id: 12,
      can_edit: true,
      read_only: false,
      linked: false,
    },
  ],
};

describe('place identity contracts (D5/PLC-13)', () => {
  it('takes uses by kind and id, at least one and not too many, nothing else', () => {
    expect(placesLibraryLinkRequestSchema.parse({ uses: [{ kind: 'trip', id: 3 }], identity_id: 4 })).toEqual({
      uses: [{ kind: 'trip', id: 3 }],
      identity_id: 4,
    });
    const tooMany = Array.from({ length: PLACES_LIBRARY_LINK_MAX_USES + 1 }, (_, i) => ({ kind: 'list', id: i + 1 }));
    for (const body of [
      { uses: [] },
      { uses: tooMany },
      { uses: [{ kind: 'tour', id: 1 }] },
      { uses: [{ kind: 'trip', id: '3' }] },
      { uses: [{ kind: 'trip', id: 1.5 }] },
      { uses: [{ kind: 'trip', id: 1 }], extra: 1 },
    ]) {
      expect(placesLibraryLinkRequestSchema.safeParse(body).success).toBe(false);
    }
    expect(placesLibraryUnlinkRequestSchema.safeParse({ kind: 'list', id: 2 }).success).toBe(true);
    expect(placesLibraryUnlinkRequestSchema.safeParse({ kind: 'list', id: 0 }).success).toBe(false);
  });

  it('takes entry keys only in the spelling list_all_places hands out', () => {
    expect(placesLibraryMergeRequestSchema.safeParse({ leading: 'own:3', other: 'list:4' }).success).toBe(true);
    expect(placesLibraryPairRequestSchema.safeParse({ a: 'trip:1', b: 'list:2' }).success).toBe(true);
    for (const key of ['trip:0', 'trip:01', 'place:1', 'trip:1e3', 'trip:', ' trip:1']) {
      expect(placesLibraryMergeRequestSchema.safeParse({ leading: key, other: 'list:4' }).success).toBe(false);
    }
    expect(placesLibraryUndoMergeRequestSchema.safeParse({ merge_id: 2 }).success).toBe(true);
    expect(placesLibraryUndoMergeRequestSchema.safeParse({ merge_id: '2' }).success).toBe(false);
  });

  it('reads the duplicates page query and describes a page', () => {
    expect(placesLibraryDuplicatesQuerySchema.parse({ limit: '5', cursor: 'abc' })).toEqual({
      limit: 5,
      cursor: 'abc',
    });
    expect(
      placesLibraryDuplicatesQuerySchema.safeParse({ limit: String(PLACES_LIBRARY_DUPLICATES_PAGE_MAX + 1) }).success,
    ).toBe(false);
    const page = {
      duplicates: [
        { a: side, b: { ...side, key: 'list:3' }, reasons: ['name_nearby'], differing: [], can_merge: true },
      ],
      next_cursor: null,
    };
    expect(placesLibraryDuplicatesResponseSchema.parse(page)).toEqual(page);
    expect(
      placesLibraryDuplicatesResponseSchema.safeParse({ ...page, duplicates: [{ ...page.duplicates[0], reasons: [] }] })
        .success,
    ).toBe(false);
  });
});
