/**
 * tagsToCarry (D9/PLC-21): which tags a copy into a trip brings along per
 * saved place: the list's tags asked for where the place carries them, and
 * the copier's personal tags asked for on every copy, nothing unasked.
 */
import { tagsToCarry } from '../../../src/nest/collections/collections.helpers';

import { describe, expect, it, vi } from 'vitest';

const listTags = [
  { pid: 1, id: 10, name: 'Must', color: '#ff0000' },
  { pid: 2, id: 11, name: 'Later', color: '#00ff00' },
];
const personal = [
  { id: 20, name: 'Wine', color: '#aa0000', trip_id: null },
  { id: 21, name: 'Old', color: null, trip_id: null },
  { id: 22, name: 'Trip tag', color: '#000000', trip_id: 5 },
];

describe('tagsToCarry', () => {
  it('COLL-CARRY-001: reads and brings nothing when nothing is asked for', async () => {
    const lists = { loadTagsByPlaceIds: vi.fn() };
    const mine = vi.fn();
    expect(await tagsToCarry({}, [1, 2], lists, mine)).toBeNull();
    expect(await tagsToCarry({ tag_ids: [], personal_tag_ids: [] }, [1], lists, mine)).toBeNull();
    expect(lists.loadTagsByPlaceIds).not.toHaveBeenCalled();
    expect(mine).not.toHaveBeenCalled();
  });

  it('COLL-CARRY-002: the list tags asked for where a place carries them, the personal ones on every copy', async () => {
    const lists = { loadTagsByPlaceIds: vi.fn().mockResolvedValue(listTags) };
    const mine = vi.fn().mockResolvedValue(personal);
    expect(await tagsToCarry({ tag_ids: [10], personal_tag_ids: [20, 21, 22, 99] }, [1, 2], lists, mine)).toEqual({
      1: [
        { name: 'Must', color: '#ff0000' },
        { name: 'Wine', color: '#aa0000' },
        { name: 'Old', color: '#10b981' },
      ],
      2: [
        { name: 'Wine', color: '#aa0000' },
        { name: 'Old', color: '#10b981' },
      ],
    });
    expect(lists.loadTagsByPlaceIds).toHaveBeenCalledWith([1, 2]);
  });

  it('COLL-CARRY-003: personal tags alone read no list tags', async () => {
    const lists = { loadTagsByPlaceIds: vi.fn() };
    const mine = vi.fn().mockResolvedValue(personal);
    expect(await tagsToCarry({ personal_tag_ids: [20] }, [3], lists, mine)).toEqual({
      3: [{ name: 'Wine', color: '#aa0000' }],
    });
    expect(lists.loadTagsByPlaceIds).not.toHaveBeenCalled();
  });
});
