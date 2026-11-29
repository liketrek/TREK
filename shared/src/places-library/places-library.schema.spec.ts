import {
  PLACES_LIBRARY_PAGE_MAX,
  placesLibraryDetailRequestSchema,
  placesLibraryDetailResponseSchema,
  placesLibraryPageResponseSchema,
  placesLibraryQuerySchema,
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
          rating,
          days: [{ day_id: 1, day_number: 1, date: '2026-07-01', title: null, time: '09:00', end_time: null }],
          has_accommodation: false,
          has_reservation: true,
        },
        { kind: 'list', collection_place_id: 40, info, notes: null, labels: [], rating },
      ],
    };
    expect(placesLibraryDetailResponseSchema.parse(detail)).toEqual(detail);
  });
});
