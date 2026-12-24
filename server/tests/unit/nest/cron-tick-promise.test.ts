/**
 * What a job hands CronRegistrarService lasts as long as the job's work. The
 * registrar holds the lease, refuses an overlapping tick and times the trace
 * line by that promise, so a callback that starts the work and returns at once
 * leaves the work running without any of them.
 */
import { DemoResetJob } from '../../../src/nest/admin/demo-reset.job';
import { JourneyThumbsJob } from '../../../src/nest/memories/journey-thumbs.job';
import { TrekPhotoCacheJob } from '../../../src/nest/memories/trek-photo-cache.job';
import { PlacePhotoCacheJob } from '../../../src/nest/place-photos/place-photo-cache.job';
import type { CronRegistrarService } from '../../../src/nest/scheduling/cron-registrar.service';
import { StorageUsageScanJob } from '../../../src/nest/storage/storage-usage-scan.job';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const work = vi.hoisted(() => ({ run: vi.fn<() => Promise<number>>() }));

vi.mock('../../../src/nest/audit/audit-log.logger', () => ({
  logInfo: vi.fn(),
  logError: vi.fn(),
  logWarn: vi.fn(),
  logDebug: vi.fn(),
}));
vi.mock('../../../src/demo/demo-reset', () => ({
  resetDemoUser: work.run,
  saveBaseline: vi.fn(async () => {}),
  hasBaseline: vi.fn(() => true),
  takeExampleTripsSeeded: vi.fn(() => false),
}));

const register = vi.fn<CronRegistrarService['register']>(() => true);
const registrar = {
  isEnabled: () => true,
  register,
  // The boot sweep is not the tick: it never starts here.
  runOnBoot: async () => {},
} as unknown as CronRegistrarService;

/** Each job over doubles whose slow part is `work.run`. */
const jobs: Record<string, () => { onApplicationBootstrap(): void | Promise<void> }> = {
  'demo-reset': () =>
    new DemoResetJob(
      { isDemoMode: () => true } as never,
      registrar,
      {} as never,
      {} as never,
      { onReopened: () => undefined } as never,
    ),
  'storage-usage-scan': () =>
    new StorageUsageScanJob(registrar, { scan: work.run } as never, { exclusiveIdle: async () => {} } as never),
  'place-photo-cache': () => new PlacePhotoCacheJob({ sweepOrphans: work.run } as never, registrar),
  'journey-thumbs': () =>
    new JourneyThumbsJob({ sweepOrphanThumbs: work.run } as never, { sweepOrphans: async () => 0 } as never, registrar),
  'trek-photo-cache': () => new TrekPhotoCacheJob({ sweepExpired: work.run } as never, registrar),
};

beforeEach(() => {
  register.mockClear();
  work.run.mockReset();
});

describe('a registered tick lasts as long as its work', () => {
  it.each(Object.keys(jobs))('CRONTICK-001: %s', async (name) => {
    let finish!: (removed: number) => void;
    work.run.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await jobs[name]().onApplicationBootstrap();
    expect(register.mock.calls.map((call) => call[0])).toEqual([name]);

    let ended = false;
    const tick = Promise.resolve(register.mock.calls[0][2]()).then(() => {
      ended = true;
    });
    await vi.waitFor(() => expect(work.run).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setImmediate(resolve));
    expect(ended).toBe(false);

    finish(0);
    await tick;
    expect(ended).toBe(true);
  });
});
