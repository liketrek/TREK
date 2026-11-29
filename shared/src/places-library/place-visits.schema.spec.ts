import {
  placeMediaResponseSchema,
  placeVisitSchema,
  placeVisitsForPlaceQuerySchema,
  placeVisitsListQuerySchema,
  placeVisitTripVisitedResponseSchema,
} from './place-visits.schema';
import * as contract from './place-visits.schema';
import { placesLibraryEntrySchema } from './places-library.schema';

import { describe, expect, it } from 'vitest';

describe('place visit contracts (D7/PLC-10 to PLC-23)', () => {
  it('PVS-001: visits are only read: no request schema to confirm, correct, leave or delete one', () => {
    const requests = Object.keys(contract).filter((name) => /RequestSchema$/.test(name));
    expect(requests).toEqual([]);
  });

  it('PVS-002: the query ids read digits and refuse other spellings', () => {
    expect(placeVisitsForPlaceQuerySchema.parse({ kind: 'list', id: '9' })).toEqual({ kind: 'list', id: 9 });
    expect(placeVisitsForPlaceQuerySchema.safeParse({ kind: 'own', id: '9' }).success).toBe(false);
    expect(placeVisitsForPlaceQuerySchema.safeParse({ kind: 'trip', id: '0x5' }).success).toBe(false);
    expect(placeVisitsListQuerySchema.parse({ trip_id: '3', limit: '10', offset: '0' })).toEqual({
      trip_id: 3,
      limit: 10,
      offset: 0,
    });
    expect(placeVisitsListQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(placeVisitsListQuerySchema.safeParse({ limit: '201' }).success).toBe(false);
    expect(placeVisitsListQuerySchema.safeParse({ extra: '1' }).success).toBe(false);
  });

  it('PVS-003: a visit is a day at a trip place, with its trip, day and participants', () => {
    const visit = {
      visited_on: '2026-07-01',
      visited_time: '09:30',
      trip: { id: 1, title: 'Alps' },
      place_id: 3,
      day_id: 7,
      day_number: 2,
      name: 'Café',
      participants: [{ id: 1, username: 'ana', avatar_url: null }],
    };
    expect(placeVisitSchema.parse(visit)).toEqual(visit);
    expect(placeVisitSchema.safeParse({ ...visit, trip: null }).success).toBe(false);
    expect(placeVisitSchema.safeParse({ ...visit, day_id: null }).success).toBe(false);
    expect(
      placeVisitTripVisitedResponseSchema.safeParse({
        place_ids: [3],
        places: [{ place_id: 3, visit_count: 0, last_visit: '2026-07-01' }],
      }).success,
    ).toBe(false);
  });

  it('PVS-004: the media and the additive entry fields', () => {
    expect(
      placeMediaResponseSchema.parse({
        images: [
          { kind: 'list', image_url: '/u/1.jpg', collection_id: 1, collection_name: 'Food', collection_place_id: 2 },
        ],
        journey_photos: [],
        files: [],
      }).images,
    ).toHaveLength(1);
    const entry = {
      key: 'trip:1',
      name: 'Café',
      address: null,
      lat: null,
      lng: null,
      category: null,
      image_url: null,
      updated_at: null,
      origins: [
        {
          kind: 'trip',
          trip_id: 1,
          trip_title: 'Alps',
          trip_start: null,
          trip_end: null,
          place_id: 1,
          can_edit: true,
          read_only: false,
        },
      ],
    };
    expect(placesLibraryEntrySchema.safeParse(entry).success).toBe(true);
    expect(placesLibraryEntrySchema.safeParse({ ...entry, visit_count: 2, last_visit: '2026-07-01' }).success).toBe(
      true,
    );
  });
});
