import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeTagsRepo } from '../repo/placeTagsRepo';
import { subscribePlaceTags, usePlaceTagsStore } from './placeTagsStore';

// FE-STORE-PLACE-TAGS-001 to FE-STORE-PLACE-TAGS-003

const ws = vi.hoisted(() => ({ listeners: new Set<(event: Record<string, unknown>) => void>() }));
vi.mock('../api/websocket', () => ({
  addListener: (fn: (event: Record<string, unknown>) => void) => ws.listeners.add(fn),
  removeListener: (fn: (event: Record<string, unknown>) => void) => ws.listeners.delete(fn),
}));

const tag = (id: number, name: string) => ({ id, user_id: 1, trip_id: null, name, color: '#aa0000' });

beforeEach(() => {
  vi.restoreAllMocks();
  usePlaceTagsStore.setState({ tags: [], loaded: false });
});

describe('placeTagsStore', () => {
  it('FE-STORE-PLACE-TAGS-001: loads the tags by name and keeps them in order through each change', async () => {
    vi.spyOn(placeTagsRepo, 'list').mockResolvedValue([tag(2, 'Wine'), tag(1, 'Beach')]);
    vi.spyOn(placeTagsRepo, 'create').mockResolvedValue(tag(3, 'Coffee'));
    vi.spyOn(placeTagsRepo, 'update').mockResolvedValue(tag(2, 'Art'));
    vi.spyOn(placeTagsRepo, 'remove').mockResolvedValue(undefined);
    const store = usePlaceTagsStore.getState();
    await store.load();
    expect(usePlaceTagsStore.getState().loaded).toBe(true);
    await store.create('Coffee');
    expect(usePlaceTagsStore.getState().tags.map((t) => t.name)).toEqual(['Beach', 'Coffee', 'Wine']);
    await store.update(2, { name: 'Art' });
    expect(usePlaceTagsStore.getState().tags.map((t) => t.name)).toEqual(['Art', 'Beach', 'Coffee']);
    await store.remove(1);
    expect(usePlaceTagsStore.getState().tags.map((t) => t.id)).toEqual([2, 3]);
  });

  it('FE-STORE-PLACE-TAGS-002: passes the entry changes on and answers the entries', async () => {
    const entry = { key: 'trip:1' } as never;
    const set = vi.spyOn(placeTagsRepo, 'setForEntry').mockResolvedValue(entry);
    const bulk = vi.spyOn(placeTagsRepo, 'bulk').mockResolvedValue([entry]);
    expect(await usePlaceTagsStore.getState().setForEntry('trip:1', [3])).toBe(entry);
    expect(await usePlaceTagsStore.getState().bulk({ keys: ['trip:1'], add: [3] })).toEqual([entry]);
    expect(set).toHaveBeenCalledWith('trip:1', [3]);
    expect(bulk).toHaveBeenCalledWith({ keys: ['trip:1'], add: [3] });
  });

  it('FE-STORE-PLACE-TAGS-003: a tags:changed push reads the list again once it was loaded', async () => {
    const list = vi.spyOn(placeTagsRepo, 'list').mockResolvedValue([tag(1, 'Beach')]);
    const unsubscribe = subscribePlaceTags();
    const push = (type: string) => ws.listeners.forEach((fn) => fn({ type }));
    push('tags:changed');
    expect(list).not.toHaveBeenCalled();
    usePlaceTagsStore.setState({ loaded: true });
    push('trip:updated');
    push('tags:changed');
    await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    list.mockRejectedValueOnce(new Error('offline'));
    push('tags:changed');
    await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(usePlaceTagsStore.getState().tags.map((t) => t.name)).toEqual(['Beach']);
    unsubscribe();
    expect(ws.listeners.size).toBe(0);
  });
});
