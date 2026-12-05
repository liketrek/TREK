import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tripCollectionsApi } from '../api/tripCollections';
import { OnlineOnlyError } from './onlineOnly';
import { tripCollectionsRepo } from './tripCollectionsRepo';

// FE-REPO-TRIP-COLLECTIONS-001 to FE-REPO-TRIP-COLLECTIONS-002

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('tripCollectionsRepo', () => {
  it('FE-REPO-TRIP-COLLECTIONS-001: reads and writes only online', async () => {
    network.offline = true;
    const list = vi.spyOn(tripCollectionsApi, 'list');
    await expect(tripCollectionsRepo.list(4)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(tripCollectionsRepo.layer(4)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(tripCollectionsRepo.link(4, 9)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(tripCollectionsRepo.unlink(4, 9)).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(list).not.toHaveBeenCalled();
  });

  it('FE-REPO-TRIP-COLLECTIONS-002: passes each call on', async () => {
    const links = { links: [], can_link: true };
    const list = vi.spyOn(tripCollectionsApi, 'list').mockResolvedValue(links);
    const layer = vi.spyOn(tripCollectionsApi, 'layer').mockResolvedValue({ places: [] });
    const link = vi.spyOn(tripCollectionsApi, 'link').mockResolvedValue(links);
    const unlink = vi.spyOn(tripCollectionsApi, 'unlink').mockResolvedValue(links);
    const signal = new AbortController().signal;
    expect(await tripCollectionsRepo.list(4, signal)).toBe(links);
    expect(await tripCollectionsRepo.layer(4, signal)).toEqual({ places: [] });
    expect(await tripCollectionsRepo.link(4, 9)).toBe(links);
    expect(await tripCollectionsRepo.unlink(4, 9)).toBe(links);
    expect(list).toHaveBeenCalledWith(4, signal);
    expect(layer).toHaveBeenCalledWith(4, signal);
    expect(link).toHaveBeenCalledWith(4, 9);
    expect(unlink).toHaveBeenCalledWith(4, 9);
  });
});
