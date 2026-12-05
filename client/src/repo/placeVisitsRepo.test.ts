import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeVisitsApi } from '../api/placeVisits';
import { OnlineOnlyError } from './onlineOnly';
import { placeVisitsRepo } from './placeVisitsRepo';

// FE-REPO-PLACE-VISITS-001 to FE-REPO-PLACE-VISITS-002

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

type Method = keyof typeof placeVisitsRepo;
type Call = (...args: unknown[]) => Promise<unknown>;

/** Every repo method with the arguments it is called with here. */
const calls: Array<[Method, unknown[]]> = [
  ['list', [{ trip_id: 4 }]],
  ['forPlace', ['trip', 3]],
  ['tripVisited', [4]],
  ['media', ['list', 9]],
];

describe('placeVisitsRepo', () => {
  it('FE-REPO-PLACE-VISITS-001: reads only online, and only reads', async () => {
    network.offline = true;
    const spies = calls.map(([name]) => vi.spyOn(placeVisitsApi, name));
    const results = await Promise.allSettled(calls.map(([name, args]) => (placeVisitsRepo[name] as Call)(...args)));
    for (const result of results) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') expect(result.reason).toBeInstanceOf(OnlineOnlyError);
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(Object.keys(placeVisitsRepo).sort()).toEqual(calls.map(([name]) => name).sort());
  });

  it('FE-REPO-PLACE-VISITS-002: passes each call on with its arguments', async () => {
    const spies = calls.map(([name]) => vi.spyOn(placeVisitsApi, name).mockResolvedValue({ name } as never));
    const answers = await Promise.all(calls.map(([name, args]) => (placeVisitsRepo[name] as Call)(...args)));
    calls.forEach(([name, args], index) => {
      expect(answers[index]).toEqual({ name });
      // No signal was given, so the repo hands the api an undefined one after the arguments.
      expect(spies[index]).toHaveBeenCalledWith(...args, undefined);
    });
  });
});
