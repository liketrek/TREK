/**
 * tagsToCarry (D9/PLC-21): which tags a copy into a trip brings along per
 * saved place: the tags (`tag_ids`) and the list's own tags, its labels
 * (`label_ids`), each only where the place carries it and only when asked for.
 */
import { tagsToCarry } from '../../../src/nest/collections/collections.helpers';

import { describe, expect, it, vi } from 'vitest';

const placeTags = [
  { pid: 1, id: 10, name: 'Must', color: '#ff0000' },
  { pid: 2, id: 11, name: 'Later', color: '#00ff00' },
];
const labels = [
  { pid: 1, id: 30, name: 'Coffee', color: '#111111' },
  { pid: 2, id: 30, name: 'Coffee', color: '#111111' },
  { pid: 2, id: 31, name: 'Old', color: null },
];

describe('tagsToCarry', () => {
  it('COLL-CARRY-001: reads and brings nothing when nothing is asked for', async () => {
    const lists = { loadTagsByPlaceIds: vi.fn(), loadLabelsByPlaceIds: vi.fn() };
    expect(await tagsToCarry({}, [1, 2], lists)).toBeNull();
    expect(await tagsToCarry({ tag_ids: [], label_ids: [] }, [1], lists)).toBeNull();
    expect(lists.loadTagsByPlaceIds).not.toHaveBeenCalled();
    expect(lists.loadLabelsByPlaceIds).not.toHaveBeenCalled();
  });

  it('COLL-CARRY-002: the tags and the list tags asked for, each where a place carries it', async () => {
    const lists = {
      loadTagsByPlaceIds: vi.fn().mockResolvedValue(placeTags),
      loadLabelsByPlaceIds: vi.fn().mockResolvedValue(labels),
    };
    expect(await tagsToCarry({ tag_ids: [10], label_ids: [30, 31, 99] }, [1, 2, 3], lists)).toEqual({
      1: [
        { name: 'Must', color: '#ff0000' },
        { name: 'Coffee', color: '#111111' },
      ],
      2: [
        { name: 'Coffee', color: '#111111' },
        { name: 'Old', color: '#10b981' },
      ],
      3: [],
    });
    expect(lists.loadTagsByPlaceIds).toHaveBeenCalledWith([1, 2, 3]);
    expect(lists.loadLabelsByPlaceIds).toHaveBeenCalledWith([1, 2, 3]);
  });

  it('COLL-CARRY-003: list tags alone read no other tags', async () => {
    const lists = { loadTagsByPlaceIds: vi.fn(), loadLabelsByPlaceIds: vi.fn().mockResolvedValue(labels) };
    expect(await tagsToCarry({ label_ids: [31] }, [2], lists)).toEqual({ 2: [{ name: 'Old', color: '#10b981' }] });
    expect(lists.loadTagsByPlaceIds).not.toHaveBeenCalled();
  });
});
