import { JourneyDigestJob } from '../../../../src/nest/journey/journey-digest.job';
import type { JourneyDigestResult, JourneyDigestService } from '../../../../src/nest/journey/journey-digest.service';
import type { CronRegistrarService } from '../../../../src/nest/scheduling/cron-registrar.service';

import { describe, expect, it, vi } from 'vitest';

const logMock = vi.hoisted(() => ({ logInfo: vi.fn(), logError: vi.fn(), logWarn: vi.fn(), logDebug: vi.fn() }));
vi.mock('../../../../src/nest/audit/audit-log.logger', () => logMock);

function make(run: (now: Date) => Promise<JourneyDigestResult>, enabled = true) {
  const registrar = { isEnabled: vi.fn(() => enabled), register: vi.fn() };
  const job = new JourneyDigestJob(
    { run } as unknown as JourneyDigestService,
    registrar as unknown as CronRegistrarService,
  );
  return { job, registrar };
}

const NOTHING: JourneyDigestResult = { journeys: 0, notified: 0, mailed: 0, purged: 0 };

describe('JourneyDigestJob', () => {
  it('JDIGEST-JOB-001: registers a daily job through the registrar, and nothing under the test gate', async () => {
    const run = vi.fn().mockResolvedValue(NOTHING);
    const { job, registrar } = make(run);
    job.onApplicationBootstrap();
    expect(registrar.register).toHaveBeenCalledWith('journey-digest', '0 19 * * *', expect.any(Function));
    await (registrar.register.mock.calls[0]?.[2] as () => Promise<void>)();
    expect(run).toHaveBeenCalledTimes(1);

    const gated = make(vi.fn(), false);
    gated.job.onApplicationBootstrap();
    expect(gated.registrar.register).not.toHaveBeenCalled();
  });

  it('JDIGEST-JOB-002: runs as of the tick and logs what went out, quiet when nothing did', async () => {
    const now = new Date('2026-11-30T19:00:00.000Z');
    const run = vi.fn().mockResolvedValue({ journeys: 2, notified: 3, mailed: 4, purged: 1 });
    await make(run).job.tick(now);
    expect(run).toHaveBeenCalledWith(now);
    expect(logMock.logInfo).toHaveBeenCalledWith(
      'Journey digest: 2 journey(s), 3 notification(s), 4 mail(s), 1 unconfirmed address(es) forgotten',
    );
    logMock.logInfo.mockClear();
    await make(vi.fn().mockResolvedValue(NOTHING)).job.tick(now);
    expect(logMock.logInfo).not.toHaveBeenCalled();
  });

  it('JDIGEST-JOB-003: a failing run is logged, not thrown', async () => {
    await make(vi.fn().mockRejectedValue(new Error('database is locked'))).job.tick();
    expect(logMock.logError).toHaveBeenCalledWith('Journey digest: database is locked');
    await make(vi.fn().mockRejectedValue('plain')).job.tick();
    expect(logMock.logError).toHaveBeenCalledWith('Journey digest: plain');
  });
});
