import type { PlaceHistoryPageResponse } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeHistoryApi } from '../api/placeHistory';
import { OnlineOnlyError } from './onlineOnly';
import { placeHistoryRepo } from './placeHistoryRepo';

// FE-REPO-PLACE-HISTORY-001 to FE-REPO-PLACE-HISTORY-002

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('placeHistoryRepo', () => {
  it('FE-REPO-PLACE-HISTORY-001: reads only online, never from a cache', async () => {
    network.offline = true;
    const history = vi.spyOn(placeHistoryApi, 'history');
    await expect(placeHistoryRepo.history('trip', 4)).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(history).not.toHaveBeenCalled();
  });

  it('FE-REPO-PLACE-HISTORY-002: passes the call on with its page and signal and answers what the server said', async () => {
    const page: PlaceHistoryPageResponse = { entries: [], next_cursor: null };
    const history = vi.spyOn(placeHistoryApi, 'history').mockResolvedValue(page);
    const signal = new AbortController().signal;
    expect(await placeHistoryRepo.history('list', 9, { cursor: '5' }, signal)).toBe(page);
    expect(await placeHistoryRepo.history('trip', 4)).toBe(page);
    expect(history).toHaveBeenNthCalledWith(1, 'list', 9, { cursor: '5' }, signal);
    expect(history).toHaveBeenNthCalledWith(2, 'trip', 4, {}, undefined);
  });
});
