import {
  PLACES_LIBRARY_PAGE_MAX,
  PLACES_LIBRARY_TAG_NAME_MAX,
  PLACES_LIBRARY_TAGS_MAX,
  joinLibraryTagNames,
  placesLibraryDetailRequestSchema,
  placesLibraryDetailResponseSchema,
  placesLibraryPageResponseSchema,
  placesLibraryQuerySchema,
  placesLibraryRateRequestSchema,
  placesLibraryRateResponseSchema,
  placesLibraryRateToolInputSchema,
  placesLibraryUnrateQuerySchema,
} from './places-library.schema';

import { describe, expect, it } from 'vitest';

const tripOrigin = {
  kind: 'trip',
  trip_id: 5,
  trip_title: 'Alps',
  trip_start: '2026-07-01',
  trip_end: null,
  place_id: 12,
  can_edit: true,
  read_only: false,
} as const;
const listOrigin = {
  kind: 'list',
  collection_id: 3,
  collection_name: 'Food',
  collection_place_id: 40,
  status: 'want',
  can_edit: false,
} as const;
const entry = {
  key: 'trip:12',
  name: 'Café Central',
  address: null,
  lat: 48.2,
  lng: 16.36,
  category: { id: 1, name: 'Food', color: '#f00', icon: null },
  image_url: null,
  updated_at: '2026-11-01 10:00:00',
  origins: [tripOrigin, listOrigin],
  tags: [
    { name: 'Coffee', color: '#111111' },
    { name: 'View', color: null },
  ],
};

describe('placesLibraryQuerySchema', () => {
  it('reads the ids and the limit from query strings', () => {
    expect(placesLibraryQuerySchema.parse({ category_id: '4', trip_id: '7', limit: '20', q: '  wien ' })).toEqual({
      category_id: 4,
      trip_id: 7,
      limit: 20,
      q: 'wien',
    });
  });

  it('refuses id spellings the server does not read as ids, and limits past the page size', () => {
    for (const bad of ['0x5', '5e0', '5.0', '-1', '0']) {
      expect(placesLibraryQuerySchema.safeParse({ collection_id: bad }).success).toBe(false);
    }
    expect(placesLibraryQuerySchema.safeParse({ limit: String(PLACES_LIBRARY_PAGE_MAX + 1) }).success).toBe(false);
    expect(placesLibraryQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });

  it('takes only the kinds, sorts and statuses it knows, and no other key', () => {
    expect(placesLibraryQuerySchema.parse({ kind: 'list', sort: 'updated', status: 'visited' })).toEqual({
      kind: 'list',
      sort: 'updated',
      status: 'visited',
    });
    expect(placesLibraryQuerySchema.safeParse({ kind: 'tour' }).success).toBe(false);
    expect(placesLibraryQuerySchema.safeParse({ sort: 'distance' }).success).toBe(false);
    expect(placesLibraryQuerySchema.safeParse({ status: 'maybe' }).success).toBe(false);
    expect(placesLibraryQuerySchema.safeParse({ notes: 'x' }).success).toBe(false);
  });

  it('sorts by the votes and filters by the fewest stars, 1 to 5, from a query string or a number', () => {
    expect(placesLibraryQuerySchema.parse({ sort: 'rating' })).toEqual({ sort: 'rating' });
    expect(placesLibraryQuerySchema.parse({ min_rating: '4' })).toEqual({ min_rating: 4 });
    expect(placesLibraryQuerySchema.parse({ min_rating: 1 })).toEqual({ min_rating: 1 });
    for (const min_rating of ['0', '6', 2.5, '3.5', ' 3', 'x', -1, '']) {
      expect(placesLibraryQuerySchema.safeParse({ min_rating }).success).toBe(false);
    }
  });

  // PLC-21: the tag filter names the tags of the lists and trips, so it takes names, not ids.
  it('reads tag names from a list or from a query string joined by commas, trimmed', () => {
    expect(placesLibraryQuerySchema.parse({ tags: [' Coffee ', 'View'] })).toEqual({ tags: ['Coffee', 'View'] });
    expect(placesLibraryQuerySchema.parse({ tags: 'Coffee, View,,' })).toEqual({ tags: ['Coffee', 'View'] });
    expect(placesLibraryQuerySchema.safeParse({ tag_ids: '3' }).success).toBe(false);
  });

  it('keeps a comma or a backslash inside a name it was joined with', () => {
    const names = ['Food, drinks', 'a\\b', 'View'];
    const joined = joinLibraryTagNames(names);
    expect(joined).toBe('Food\\, drinks,a\\\\b,View');
    expect(placesLibraryQuerySchema.parse({ tags: joined })).toEqual({ tags: names });
  });

  it('refuses a filter naming no tag, too many or a name past the longest a tag has', () => {
    expect(placesLibraryQuerySchema.safeParse({ tags: '' }).success).toBe(false);
    expect(placesLibraryQuerySchema.safeParse({ tags: [' '] }).success).toBe(false);
    const many = Array.from({ length: PLACES_LIBRARY_TAGS_MAX + 1 }, (_, i) => `t${i}`);
    expect(placesLibraryQuerySchema.safeParse({ tags: many }).success).toBe(false);
    expect(placesLibraryQuerySchema.safeParse({ tags: 'x'.repeat(PLACES_LIBRARY_TAG_NAME_MAX + 1) }).success).toBe(
      false,
    );
  });
});

describe('placesLibraryDetailRequestSchema', () => {
  it('names an entry by the kind and id of one of its origins', () => {
    expect(placesLibraryDetailRequestSchema.parse({ kind: 'trip', id: 12 })).toEqual({ kind: 'trip', id: 12 });
    expect(placesLibraryDetailRequestSchema.safeParse({ kind: 'trip', id: 1.5 }).success).toBe(false);
    expect(placesLibraryDetailRequestSchema.safeParse({ kind: 'tour', id: 1 }).success).toBe(false);
  });
});

describe('placesLibraryPageResponseSchema', () => {
  it('describes a page with an entry from a trip and a list', () => {
    const page = { entries: [entry], total: 1, counts: { all: 1, trip: 1, list: 1 }, next_cursor: null };
    expect(placesLibraryPageResponseSchema.parse(page)).toEqual(page);
  });

  it('refuses an entry without an origin or with an origin of an unknown kind', () => {
    const base = { total: 1, counts: { all: 1, trip: 0, list: 1 }, next_cursor: null };
    expect(placesLibraryPageResponseSchema.safeParse({ ...base, entries: [{ ...entry, origins: [] }] }).success).toBe(
      false,
    );
    expect(
      placesLibraryPageResponseSchema.safeParse({
        ...base,
        entries: [{ ...entry, origins: [{ ...listOrigin, kind: 'tour' }] }],
      }).success,
    ).toBe(false);
  });
});

describe('placesLibraryDetailResponseSchema', () => {
  it('keeps what each origin holds apart', () => {
    const info = {
      name: 'Café Central',
      address: null,
      lat: 48.2,
      lng: 16.36,
      description: null,
      website: null,
      phone: null,
      image_url: null,
      category: null,
    };
    const rating = { average: 4.5, count: 2, mine: 5 };
    const detail = {
      entry,
      details: [
        {
          kind: 'trip',
          place_id: 12,
          info,
          notes: 'Book ahead',
          tags: [{ id: 7, name: 'View', color: null }],
          available_tags: [
            { id: 7, name: 'View', color: null },
            { id: 8, name: 'Museum', color: '#222222' },
          ],
          can_edit_tags: true,
          rating,
          days: [{ day_id: 1, day_number: 1, date: '2026-07-01', title: null, time: '09:00', end_time: null }],
          has_accommodation: false,
          has_reservation: true,
        },
        {
          kind: 'list',
          collection_place_id: 40,
          info,
          notes: null,
          labels: [{ id: 3, name: 'Coffee', color: '#111111' }],
          tags: [{ id: 3, name: 'Coffee', color: '#111111' }],
          available_tags: [{ id: 3, name: 'Coffee', color: '#111111' }],
          can_edit_tags: false,
          rating,
        },
      ],
    };
    expect(placesLibraryDetailResponseSchema.parse(detail)).toEqual(detail);
  });

  it('refuses an origin detail without its tags or whether they may be changed', () => {
    const info = {
      name: 'x',
      address: null,
      lat: null,
      lng: null,
      description: null,
      website: null,
      phone: null,
      image_url: null,
      category: null,
    };
    const rating = { average: null, count: 0, mine: null };
    const list = { kind: 'list', collection_place_id: 40, info, notes: null, labels: [], rating };
    expect(placesLibraryDetailResponseSchema.safeParse({ entry, details: [list] }).success).toBe(false);
    const complete = { ...list, tags: [], available_tags: [], can_edit_tags: true };
    expect(placesLibraryDetailResponseSchema.safeParse({ entry, details: [complete] }).success).toBe(true);
  });
});

describe('the vote on an entry', () => {
  it('takes an entry key and 1 to 5 whole stars', () => {
    expect(placesLibraryRateRequestSchema.safeParse({ key: 'trip:12', rating: 5 }).success).toBe(true);
    expect(placesLibraryRateRequestSchema.safeParse({ key: 'own:3', rating: 1 }).success).toBe(true);
    for (const rating of [0, 6, 2.5, '3', null]) {
      expect(placesLibraryRateRequestSchema.safeParse({ key: 'trip:12', rating }).success).toBe(false);
    }
    for (const key of ['trip:0', 'trip:abc', 'place:1', '', 'trip:12 ']) {
      expect(placesLibraryRateRequestSchema.safeParse({ key, rating: 3 }).success).toBe(false);
    }
  });

  it('takes the vote back by key alone, and the tool takes null or nothing for that', () => {
    expect(placesLibraryUnrateQuerySchema.safeParse({ key: 'list:4' }).success).toBe(true);
    expect(placesLibraryUnrateQuerySchema.safeParse({}).success).toBe(false);
    expect(placesLibraryRateToolInputSchema.safeParse({ key: 'list:4' }).success).toBe(true);
    expect(placesLibraryRateToolInputSchema.safeParse({ key: 'list:4', rating: null }).success).toBe(true);
    expect(placesLibraryRateToolInputSchema.safeParse({ key: 'list:4', rating: 7 }).success).toBe(false);
  });

  it('answers the entry rating', () => {
    expect(
      placesLibraryRateResponseSchema.safeParse({ key: 'trip:1', rating: { average: 3.5, count: 2, mine: 4 } }).success,
    ).toBe(true);
    expect(
      placesLibraryRateResponseSchema.safeParse({ key: 'trip:1', rating: { average: null, count: -1, mine: null } })
        .success,
    ).toBe(false);
  });

  it('names the people a rating counts, with their picture, one vote each', () => {
    const votes = [
      { user_id: 2, username: 'ana', avatar_url: '/uploads/avatars/a.png', rating: 5 },
      { user_id: 3, username: 'ben', avatar_url: null, rating: 3 },
    ];
    expect(
      placesLibraryRateResponseSchema.safeParse({ key: 'trip:1', rating: { average: 4, count: 2, mine: 5, votes } })
        .success,
    ).toBe(true);
    expect(
      placesLibraryRateResponseSchema.safeParse({
        key: 'trip:1',
        rating: { average: 4, count: 1, mine: null, votes: [{ user_id: 2, username: 'ana', rating: 4 }] },
      }).success,
    ).toBe(false);
  });
});
