import {
  tripCollectionLayerResponseSchema,
  tripCollectionLinkRequestSchema,
  tripCollectionLinksResponseSchema,
} from './trip-collections.schema';

import { describe, expect, it } from 'vitest';

describe('trip collection contracts (PLC-15/PLC-16)', () => {
  it('links one list by its id and nothing else', () => {
    expect(tripCollectionLinkRequestSchema.parse({ collection_id: 3 })).toEqual({ collection_id: 3 });
    for (const body of [
      {},
      { collection_id: '3' },
      { collection_id: 0 },
      { collection_id: 1.5 },
      { collection_id: 1, x: 1 },
    ]) {
      expect(tripCollectionLinkRequestSchema.safeParse(body).success).toBe(false);
    }
  });

  it('describes the links and the map layer', () => {
    const links = {
      links: [
        {
          collection_id: 3,
          name: 'Food',
          color: null,
          role: 'viewer',
          place_count: 2,
          linked_by: null,
          created_at: null,
        },
      ],
      can_link: false,
    };
    expect(tripCollectionLinksResponseSchema.parse(links)).toEqual(links);
    expect(
      tripCollectionLinksResponseSchema.safeParse({ ...links, links: [{ ...links.links[0], role: 'guest' }] }).success,
    ).toBe(false);
    const place = {
      id: 1,
      collection_id: 3,
      name: 'Café',
      lat: 1,
      lng: 2,
      category: null,
      status: 'want',
      in_trip: true,
      trip_place_id: 9,
    };
    expect(tripCollectionLayerResponseSchema.parse({ places: [place] })).toEqual({ places: [place] });
    expect(tripCollectionLayerResponseSchema.safeParse({ places: [{ ...place, lat: null }] }).success).toBe(false);
  });
});
