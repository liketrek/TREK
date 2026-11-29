import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeIdentitiesApi } from '../api/placeIdentities';
import { OnlineOnlyError } from './onlineOnly';
import { placeIdentitiesRepo } from './placeIdentitiesRepo';

// FE-REPO-PLACE-IDENTITIES-001 to FE-REPO-PLACE-IDENTITIES-002

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('placeIdentitiesRepo', () => {
  it('FE-REPO-PLACE-IDENTITIES-001: sends nothing without a connection', async () => {
    network.offline = true;
    const spies = (['link', 'unlink', 'duplicates', 'dismiss', 'merge', 'undoMerge'] as const).map((name) =>
      vi.spyOn(placeIdentitiesApi, name)
    );
    const refused = (call: Promise<unknown>) => expect(call).rejects.toBeInstanceOf(OnlineOnlyError);
    await refused(placeIdentitiesRepo.link({ uses: [{ kind: 'trip', id: 1 }] }));
    await refused(placeIdentitiesRepo.unlink({ kind: 'trip', id: 1 }));
    await refused(placeIdentitiesRepo.duplicates());
    await refused(placeIdentitiesRepo.dismiss('trip:1', 'list:2'));
    await refused(placeIdentitiesRepo.merge('trip:1', 'list:2'));
    await refused(placeIdentitiesRepo.undoMerge(3));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('FE-REPO-PLACE-IDENTITIES-002: passes each call on and answers what the server said', async () => {
    const entry = { entry: null };
    vi.spyOn(placeIdentitiesApi, 'link').mockResolvedValue(entry);
    vi.spyOn(placeIdentitiesApi, 'unlink').mockResolvedValue(entry);
    const page = { duplicates: [], next_cursor: null };
    const duplicates = vi.spyOn(placeIdentitiesApi, 'duplicates').mockResolvedValue(page);
    const dismiss = vi.spyOn(placeIdentitiesApi, 'dismiss').mockResolvedValue({ success: true });
    vi.spyOn(placeIdentitiesApi, 'merge').mockResolvedValue({ merge_id: 4, entry: null });
    const undo = vi.spyOn(placeIdentitiesApi, 'undoMerge').mockResolvedValue({ success: true });
    const signal = new AbortController().signal;
    expect(await placeIdentitiesRepo.link({ uses: [{ kind: 'trip', id: 1 }] })).toBe(entry);
    expect(await placeIdentitiesRepo.unlink({ kind: 'trip', id: 1 })).toBe(entry);
    expect(await placeIdentitiesRepo.duplicates({ limit: 5 }, signal)).toBe(page);
    await placeIdentitiesRepo.dismiss('trip:1', 'list:2');
    expect(await placeIdentitiesRepo.merge('trip:1', 'list:2')).toEqual({ merge_id: 4, entry: null });
    await placeIdentitiesRepo.undoMerge(4);
    expect(duplicates).toHaveBeenCalledWith({ limit: 5 }, signal);
    expect(dismiss).toHaveBeenCalledWith('trip:1', 'list:2');
    expect(undo).toHaveBeenCalledWith(4);
  });
});
