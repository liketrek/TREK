/**
 * The pure half of the copies in step (place-copies.helpers.ts): the facts of
 * a copy, what an edit changed, what a copy does not hold yet, and which
 * copies an edit follows onto.
 */
import type {
  LibraryCollectionPlaceRow,
  LibraryTripPlaceRow,
} from '../../../../src/db/repositories/PlacesLibrary.repository';
import {
  changesOf,
  copyTargetsOf,
  factsOf,
  ownChangesOf,
} from '../../../../src/nest/places-library/place-copies.helpers';
import type { EntryRows } from '../../../../src/nest/places-library/places-library.helpers';

import { describe, expect, it } from 'vitest';

const base = {
  name: 'Café',
  address: null,
  lat: 48.2,
  lng: 16.3,
  image_url: null,
  updated_at: null,
  description: null,
  website: null,
  phone: null,
  google_place_id: null,
  google_ftid: null,
  osm_id: null,
  category_id: 1,
  category_name: 'Food',
  category_color: null,
  category_icon: null,
};
const trip = (id: number, tripId: number): LibraryTripPlaceRow => ({
  ...base,
  id,
  trip_id: tripId,
  trip_title: 'Alps',
  trip_start: null,
  trip_end: null,
  trip_owner_id: 1,
});
const saved = (id: number, collectionId: number): LibraryCollectionPlaceRow => ({
  ...base,
  id,
  collection_id: collectionId,
  collection_name: 'Food',
  status: 'want',
});
const entry = (trips: LibraryTripPlaceRow[], lists: LibraryCollectionPlaceRow[]): EntryRows => ({
  anchor: 1,
  identity: null,
  trips,
  saved: lists,
  linked: new Set(),
});

describe('place-copies helpers', () => {
  it('reads the general facts of a copy and nothing else', () => {
    expect(factsOf(trip(3, 9))).toEqual({
      name: 'Café',
      description: null,
      address: null,
      lat: 48.2,
      lng: 16.3,
      category_id: 1,
      image_url: null,
      website: null,
      phone: null,
    });
  });

  it('names the facts an edit changed, with their value after', () => {
    const before = factsOf(trip(3, 9));
    expect(changesOf(before, { ...before, name: 'Central', lat: 48.21, description: null })).toEqual({
      name: 'Central',
      lat: 48.21,
    });
    expect(changesOf(before, before)).toEqual({});
  });

  it('keeps of the changes only what a copy does not hold already', () => {
    const facts = { ...factsOf(saved(20, 5)), name: 'Central' };
    expect(ownChangesOf({ name: 'Central', phone: '+43' }, facts)).toEqual({ phone: '+43' });
    expect(ownChangesOf({ image_url: null }, facts)).toEqual({});
  });

  it('follows onto every other copy the editor may edit, of the kinds the edit reaches', () => {
    const rows = entry([trip(3, 9), trip(4, 10)], [saved(20, 5), saved(21, 6)]);
    const all = { trips: true, lists: true, canEditTrip: () => true, canEditList: () => true };
    expect(copyTargetsOf(rows, { fromList: 0, id: 3 }, all).map((t) => [t.kind, t.containerId, t.placeId])).toEqual([
      ['trip', 10, 4],
      ['list', 5, 20],
      ['list', 6, 21],
    ]);
    const some = { ...all, canEditTrip: () => false, canEditList: (row: LibraryCollectionPlaceRow) => row.id !== 21 };
    expect(copyTargetsOf(rows, { fromList: 1, id: 20 }, some)).toEqual([]);
    expect(copyTargetsOf(rows, { fromList: 1, id: 21 }, some).map((t) => t.placeId)).toEqual([20]);
    expect(copyTargetsOf(rows, { fromList: 0, id: 3 }, { ...all, lists: false }).map((t) => t.placeId)).toEqual([4]);
    expect(copyTargetsOf(rows, { fromList: 1, id: 20 }, { ...all, trips: false }).map((t) => t.placeId)).toEqual([21]);
  });
});
