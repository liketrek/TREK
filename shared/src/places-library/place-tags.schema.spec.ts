import { collectionCopyToTripRequestSchema } from '../collection/collection.schema';
import {
  PLACES_LIBRARY_TAG_KEYS_MAX,
  placesLibraryBulkTagsRequestSchema,
  placesLibraryEntryTagsRequestSchema,
} from './place-tags.schema';
import { PLACES_LIBRARY_TAGS_MAX, placesLibraryEntrySchema, placesLibraryQuerySchema } from './places-library.schema';

import { describe, expect, it } from 'vitest';

describe('PLC-21 personal place tags contracts', () => {
  it('reads tag_ids from a query string or a list, and refuses what is no id', () => {
    expect(placesLibraryQuerySchema.parse({ tag_ids: '3' }).tag_ids).toEqual([3]);
    expect(placesLibraryQuerySchema.parse({ tag_ids: '3,7' }).tag_ids).toEqual([3, 7]);
    expect(placesLibraryQuerySchema.parse({ tag_ids: [4, 5] }).tag_ids).toEqual([4, 5]);
    for (const bad of ['', '0x5', '1,,2', '1.5', ' 1', '+1', '0', '9007199254740993', [], [1.5], [0]]) {
      expect(placesLibraryQuerySchema.safeParse({ tag_ids: bad }).success).toBe(false);
    }
    const many = Array.from({ length: PLACES_LIBRARY_TAGS_MAX + 1 }, (_, index) => index + 1);
    expect(placesLibraryQuerySchema.safeParse({ tag_ids: many.join(',') }).success).toBe(false);
  });

  it('sets the tags of one entry by its key, an empty list taking all off', () => {
    expect(placesLibraryEntryTagsRequestSchema.parse({ key: 'own:2', tag_ids: [] })).toEqual({
      key: 'own:2',
      tag_ids: [],
    });
    for (const bad of [
      { key: 'tour:1', tag_ids: [] },
      { key: 'trip:1', tag_ids: [1.5] },
      { key: 'trip:1' },
      { key: 'trip:1', tag_ids: [], extra: 1 },
    ]) {
      expect(placesLibraryEntryTagsRequestSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('changes several entries at once, with something to add or remove and never both for one tag', () => {
    expect(placesLibraryBulkTagsRequestSchema.safeParse({ keys: ['trip:1', 'list:2'], add: [3] }).success).toBe(true);
    expect(placesLibraryBulkTagsRequestSchema.safeParse({ keys: ['trip:1'], remove: [3] }).success).toBe(true);
    const keys = Array.from({ length: PLACES_LIBRARY_TAG_KEYS_MAX + 1 }, (_, index) => `trip:${index + 1}`);
    for (const bad of [
      { keys: ['trip:1'] },
      { keys: ['trip:1'], add: [], remove: [] },
      { keys: [], add: [1] },
      { keys, add: [1] },
      { keys: ['trip:1'], add: [1], remove: [1] },
    ]) {
      expect(placesLibraryBulkTagsRequestSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('an entry may carry its tags, and a copy may share personal tags', () => {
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
    expect(placesLibraryEntrySchema.safeParse({ ...entry, tags: [{ id: 1, name: 'Wine', color: null }] }).success).toBe(
      true,
    );
    expect(
      collectionCopyToTripRequestSchema.safeParse({ trip_id: 1, place_ids: [2], personal_tag_ids: [3] }).success,
    ).toBe(true);
    expect(
      collectionCopyToTripRequestSchema.safeParse({ trip_id: 1, place_ids: [2], personal_tag_ids: [1.5] }).success,
    ).toBe(false);
  });
});
