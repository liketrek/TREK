/**
 * The pure half of the tags on "All places" (PLC-21): how an entry gathers the tags of its trip places
 * and saved places, how the tags of each trip or list are grouped, and which
 * tags an origin offers.
 */
import {
  entryTagsOf,
  offeredTags,
  tagsByOwner,
} from '../../../../src/nest/places-library/library-tags.helpers';
import type { EntryRows } from '../../../../src/nest/places-library/places-library.helpers';

import { describe, expect, it } from 'vitest';

/** An entry with the trip places and saved places of these ids; only their ids are read. */
const entryOf = (placeIds: number[], savedIds: number[]): EntryRows =>
  ({
    anchor: 0,
    identity: null,
    trips: placeIds.map((id) => ({ id })),
    saved: savedIds.map((id) => ({ id })),
    linked: new Set<string>(),
  }) as unknown as EntryRows;

describe('entryTagsOf', () => {
  it('LIBTAG-H-010: gathers the tags of every use, a name once whatever its case, sorted by name', () => {
    const tripTags = [
      { place_id: 1, id: 10, name: 'View', color: '#00aa00' },
      { place_id: 2, id: 11, name: 'Other trip', color: null },
    ];
    const labels = [
      { collection_place_id: 5, id: 20, name: 'coffee', color: '#553311' },
      { collection_place_id: 5, id: 21, name: ' view ', color: '#0000aa' },
      { collection_place_id: 6, id: 22, name: 'Elsewhere', color: null },
      { collection_place_id: 5, id: 23, name: '  ', color: null },
    ];
    expect(entryTagsOf([entryOf([1], [5]), entryOf([], [6]), entryOf([3], [])], tripTags, labels)).toEqual([
      [
        { name: 'coffee', color: '#553311' },
        { name: 'View', color: '#00aa00' },
      ],
      [{ name: 'Elsewhere', color: null }],
      [],
    ]);
  });
});

describe('tagsByOwner', () => {
  it('LIBTAG-H-020: groups the tags by the trip or list that owns them, in their order', () => {
    const grouped = tagsByOwner([
      { owner_id: 1, id: 10, name: 'A', color: null },
      { owner_id: 2, id: 11, name: 'B', color: '#111111' },
      { owner_id: 1, id: 12, name: 'C', color: null },
    ]);
    expect(grouped.get(1)).toEqual([
      { id: 10, name: 'A', color: null },
      { id: 12, name: 'C', color: null },
    ]);
    expect(grouped.get(2)).toEqual([{ id: 11, name: 'B', color: '#111111' }]);
    expect(grouped.get(3)).toBeUndefined();
  });
});

describe('offeredTags', () => {
  it('LIBTAG-H-030: offers the owned tags, then a tag the place carries that is none of them, each once', () => {
    const owned = [
      { id: 10, name: 'A', color: null },
      { id: 12, name: 'C', color: null },
    ];
    const assigned = [
      { id: 12, name: 'C', color: null },
      { id: 30, name: 'Mine', color: '#222222' },
    ];
    expect(offeredTags(owned, assigned)).toEqual([...owned, { id: 30, name: 'Mine', color: '#222222' }]);
    expect(offeredTags(owned, [])).toEqual(owned);
    expect(offeredTags([], assigned)).toEqual(assigned);
  });
});
