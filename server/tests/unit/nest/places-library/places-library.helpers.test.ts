/**
 * The pure halves of "All places": entry keys, the cursor, votes and how an
 * entry is put together from its rows.
 */
import type {
  LibraryCollectionPlaceRow,
  LibraryIdentityRow,
  LibraryTripPlaceRow,
  LibraryUseRow,
} from '../../../../src/db/repositories/PlacesLibrary.repository';
import {
  anchorOfIdentity,
  anchorOfKey,
  decodeLibraryCursor,
  encodeLibraryCursor,
  entryKey,
  entryOf,
  firstUseOf,
  fromListOf,
  groupBy,
  identityOfAnchor,
  IN_LIST_CHUNK,
  leadOf,
  ratingOf,
  readInChunks,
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
  google_place_id: null,
  google_ftid: null,
  osm_id: null,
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
const saved = (id: number, extra: Partial<LibraryCollectionPlaceRow> = {}) =>
  ({
    ...facts,
    id,
    collection_id: 4,
    collection_name: 'Food',
    status: 'odd-status',
    name: `Saved ${id}`,
    category_id: null,
    category_name: null,
    ...extra,
  }) satisfies LibraryCollectionPlaceRow;

const access = { canEditTrip: () => true, canEditList: () => false };

describe('places-library helpers', () => {
  it('names an entry by its own place, its trip place or its saved place, and reads the key back', () => {
    expect(entryKey(10 * 4 + 1)).toBe('trip:10');
    expect(entryKey(4 * 4 + 2)).toBe('list:4');
    expect(entryKey(anchorOfIdentity(7))).toBe('own:7');
    expect(anchorOfKey('trip:10')).toBe(41);
    expect(anchorOfKey('list:4')).toBe(18);
    expect(anchorOfKey('own:7')).toBe(31);
    for (const bad of ['trip:0', 'trip:01', 'place:3', 'own:', 'own:1e3', 'list:99999999999999999']) {
      expect(anchorOfKey(bad)).toBeNull();
    }
    expect(identityOfAnchor(31)).toBe(7);
    expect(identityOfAnchor(41)).toBeNull();
    expect(fromListOf('trip')).toBe(0);
    expect(fromListOf('list')).toBe(1);
  });

  it('hands out a cursor that only its own sort reads back', () => {
    const cursor = encodeLibraryCursor('name', {
      anchor_key: -4,
      sort_name: 'café',
      sort_time: '2026',
      sort_rating: 0,
    });
    expect(decodeLibraryCursor('name', cursor)).toEqual({ value: 'café', key: -4 });
    expect(decodeLibraryCursor('updated', cursor)).toBeNull();
    const byTime = encodeLibraryCursor('updated', {
      anchor_key: 3,
      sort_name: 'x',
      sort_time: '2026-01-01',
      sort_rating: 0,
    });
    expect(decodeLibraryCursor('updated', byTime)).toEqual({ value: '2026-01-01', key: 3 });
    const byVotes = encodeLibraryCursor('rating', {
      anchor_key: 5,
      sort_name: 'x',
      sort_time: '',
      sort_rating: 4_500_000,
    });
    expect(decodeLibraryCursor('rating', byVotes)).toEqual({ value: '4500000', key: 5 });
    expect(decodeLibraryCursor('name', byVotes)).toBeNull();
    // A rating cursor carries a whole score, nothing else.
    const forged = Buffer.from(JSON.stringify(['rating', '4.5 OR 1', 5])).toString('base64url');
    expect(decodeLibraryCursor('rating', forged)).toBeNull();
    expect(decodeLibraryCursor('name', '%%%')).toBeNull();
    expect(decodeLibraryCursor('name', Buffer.from('{"a":1}').toString('base64url'))).toBeNull();
  });

  it('sums the votes and finds the user’s own', () => {
    expect(ratingOf([], 1)).toEqual({ average: null, count: 0, mine: null, votes: [] });
    const rows = [
      { target_id: 1, user_id: 1, rating: 5, username: 'ana', avatar: 'https://idp.example/a.png' },
      { target_id: 1, user_id: 2, rating: 2, username: 'ben', avatar: null },
    ];
    expect(ratingOf(rows, 1)).toEqual({
      average: 3.5,
      count: 2,
      mine: 5,
      votes: [
        { user_id: 1, username: 'ana', avatar_url: 'https://idp.example/a.png', rating: 5 },
        { user_id: 2, username: 'ben', avatar_url: null, rating: 2 },
      ],
    });
    expect(ratingOf(rows, 9)).toMatchObject({ average: 3.5, count: 2, mine: null });
  });

  it('puts an entry together from its rows, the trip place leading', () => {
    const uses: LibraryUseRow[] = [
      { anchor_key: 41, from_list: 0, use_id: 10, linked: false },
      { anchor_key: 41, from_list: 1, use_id: 6, linked: false },
      { anchor_key: 30, from_list: 1, use_id: 7, linked: false },
    ];
    const rows = rowsByAnchor([41, 30, 398, 170], uses, [trip], [saved(6, { image_url: '/u/6.jpg' }), saved(7)], []);
    expect(rows.map((row) => row.anchor)).toEqual([41, 30]);
    const [first, second] = rows;
    if (!first || !second) throw new Error('expected two entries');
    const grouped = entryOf(first, access);
    expect(grouped).toMatchObject({
      key: 'trip:10',
      identity_id: null,
      name: 'Café',
      category: { id: 3, name: 'Food', color: '#f00', icon: null },
      image_url: '/u/6.jpg',
    });
    expect(grouped.origins).toEqual([
      expect.objectContaining({ kind: 'trip', can_edit: true, read_only: false, linked: false }),
      expect.objectContaining({ kind: 'list', collection_place_id: 6, status: 'idea', can_edit: false, linked: false }),
    ]);
    const alone = entryOf(second, access);
    expect(alone).toMatchObject({ key: 'list:7', name: 'Saved 7', category: null, image_url: null });
  });

  it('shows an own place under its own name, with every trip and list origin, and leaves a pruned one out', () => {
    const own: LibraryIdentityRow = {
      id: 5,
      name: 'My café',
      address: 'Somewhere 1',
      lat: 9,
      lng: 8,
      google_place_id: null,
      google_ftid: null,
      osm_id: null,
      updated_at: '2026-11-02 08:00:00',
      category_id: null,
      category_name: null,
      category_color: null,
      category_icon: null,
    };
    const other = { ...trip, id: 11, trip_id: 6, trip_title: 'Rome' };
    const uses: LibraryUseRow[] = [
      { anchor_key: 23, from_list: 0, use_id: 10, linked: true },
      { anchor_key: 23, from_list: 0, use_id: 11, linked: true },
      { anchor_key: 23, from_list: 1, use_id: 6, linked: false },
      { anchor_key: 27, from_list: 1, use_id: 7, linked: true },
    ];
    const rows = rowsByAnchor([23, 27], uses, [trip, other], [saved(6), saved(7)], [own]);
    expect(rows).toHaveLength(1);
    const [only] = rows;
    if (!only) throw new Error('expected one entry');
    expect(leadOf(only)).toBe(own);
    expect(firstUseOf(only)).toBe(trip);
    const shown = entryOf(only, access);
    expect(shown).toMatchObject({ key: 'own:5', identity_id: 5, name: 'My café', lat: 9, category: null });
    expect(shown.origins.map((origin) => [origin.kind, origin.linked])).toEqual([
      ['trip', true],
      ['trip', true],
      ['list', false],
    ]);
  });

  it('groups rows by a numeric field in order', () => {
    const groups = groupBy([{ k: 1 }, { k: 2 }, { k: 1 }], (row) => row.k);
    expect([...groups.entries()]).toEqual([
      [1, [{ k: 1 }, { k: 1 }]],
      [2, [{ k: 2 }]],
    ]);
  });
});

describe('readInChunks', () => {
  it('reads a long id list in blocks and joins the answers in order; nothing for no ids', async () => {
    const ids = Array.from({ length: IN_LIST_CHUNK * 2 + 1 }, (_, index) => index + 1);
    const sizes: number[] = [];
    const rows = await readInChunks(ids, (chunk) => {
      sizes.push(chunk.length);
      return Promise.resolve(chunk.map((id) => ({ id })));
    });
    expect(sizes).toEqual([IN_LIST_CHUNK, IN_LIST_CHUNK, 1]);
    expect(rows.map((row) => row.id)).toEqual(ids);
    let called = false;
    expect(
      await readInChunks([], () => {
        called = true;
        return Promise.resolve([1]);
      }),
    ).toEqual([]);
    expect(called).toBe(false);
  });
});
