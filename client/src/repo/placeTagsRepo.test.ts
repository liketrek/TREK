import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeTagsApi } from '../api/placeTags';
import { OnlineOnlyError } from './onlineOnly';
import { placeTagsRepo } from './placeTagsRepo';

// FE-REPO-PLACE-TAGS-001 to FE-REPO-PLACE-TAGS-002

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

const tag = { id: 3, user_id: 1, trip_id: null, name: 'Wine', color: '#aa0000' };

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('placeTagsRepo', () => {
  it('FE-REPO-PLACE-TAGS-001: reads and writes only online', async () => {
    network.offline = true;
    const list = vi.spyOn(placeTagsApi, 'list');
    await expect(placeTagsRepo.list()).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeTagsRepo.create('Wine')).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeTagsRepo.update(3, { name: 'X' })).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeTagsRepo.remove(3)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeTagsRepo.setForEntry('trip:1', [3])).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeTagsRepo.bulk({ keys: ['trip:1'], add: [3] })).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(list).not.toHaveBeenCalled();
  });

  it('FE-REPO-PLACE-TAGS-002: passes each call on and keeps only personal tags', async () => {
    vi.spyOn(placeTagsApi, 'list').mockResolvedValue({ tags: [tag, { ...tag, id: 4, trip_id: 9 }] });
    const create = vi.spyOn(placeTagsApi, 'create').mockResolvedValue({ tag });
    const update = vi.spyOn(placeTagsApi, 'update').mockResolvedValue({ tag });
    const remove = vi.spyOn(placeTagsApi, 'remove').mockResolvedValue({ success: true });
    const entry = { key: 'trip:1' } as never;
    const setForEntry = vi.spyOn(placeTagsApi, 'setForEntry').mockResolvedValue({ entry });
    const bulk = vi.spyOn(placeTagsApi, 'bulk').mockResolvedValue({ entries: [entry] });

    expect(await placeTagsRepo.list()).toEqual([tag]);
    expect(await placeTagsRepo.create('Wine')).toBe(tag);
    expect(await placeTagsRepo.create('Wine', '#aa0000')).toBe(tag);
    expect(await placeTagsRepo.update(3, { color: '#000000' })).toBe(tag);
    await placeTagsRepo.remove(3);
    expect(await placeTagsRepo.setForEntry('trip:1', [3])).toBe(entry);
    expect(await placeTagsRepo.bulk({ keys: ['trip:1'], remove: [3] })).toEqual([entry]);

    expect(create.mock.calls).toEqual([[{ name: 'Wine' }], [{ name: 'Wine', color: '#aa0000' }]]);
    expect(update).toHaveBeenCalledWith(3, { color: '#000000' });
    expect(remove).toHaveBeenCalledWith(3);
    expect(setForEntry).toHaveBeenCalledWith({ key: 'trip:1', tag_ids: [3] });
    expect(bulk).toHaveBeenCalledWith({ keys: ['trip:1'], remove: [3] });
  });
});
