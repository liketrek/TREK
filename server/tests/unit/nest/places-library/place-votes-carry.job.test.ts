import { CARRY_MAX_RUNS, PlaceVotesCarryJob } from '../../../../src/nest/places-library/place-votes-carry.job';
import type { PlaceVotesService } from '../../../../src/nest/places-library/place-votes.service';
import type { CronRegistrarService } from '../../../../src/nest/scheduling/cron-registrar.service';
import type { SettingsService } from '../../../../src/nest/settings/settings.service';

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/nest/audit/audit-log.logger', () => ({
  logInfo: vi.fn(),
  logError: vi.fn(),
  logWarn: vi.fn(),
}));

function build(options: {
  voters: number[];
  mark?: string | null;
  runs?: string | null;
  failFor?: number[];
  enabled?: boolean;
}) {
  const carried: number[] = [];
  const votes = {
    voters: vi.fn(async (after: number, limit: number) => options.voters.filter((id) => id > after).slice(0, limit)),
    carryOver: vi.fn(async (userId: number) => {
      if (options.failFor?.includes(userId)) throw new Error('gone');
      carried.push(userId);
      return 1;
    }),
  };
  const settings = {
    getAppSetting: vi.fn(async (key: string) =>
      key === 'place_votes_carry_runs' ? (options.runs ?? null) : (options.mark ?? null),
    ),
    setAppSettings: vi.fn(async () => undefined),
    insertAppSettingIfAbsent: vi.fn(async () => undefined),
  };
  const registrar = {
    isEnabled: () => options.enabled ?? true,
    runOnBoot: vi.fn(async (_name: string, fn: () => Promise<void> | void) => {
      await fn();
    }),
  };
  const job = new PlaceVotesCarryJob(
    votes as unknown as PlaceVotesService,
    settings as unknown as SettingsService,
    registrar as unknown as CronRegistrarService,
  );
  return { job, votes, settings, carried };
}

describe('PlaceVotesCarryJob', () => {
  it('carries every voter page by page, then marks the pass as finished', async () => {
    const voters = Array.from({ length: 205 }, (_, index) => index + 1);
    const t = build({ voters });
    await t.job.run();
    expect(t.carried).toEqual(voters);
    expect(t.votes.voters.mock.calls.map((call) => call[0])).toEqual([0, 100, 200]);
    expect(t.settings.insertAppSettingIfAbsent).toHaveBeenCalledWith('place_votes_carried_over', expect.any(String));
  });

  it('does nothing once the pass has finished', async () => {
    const t = build({ voters: [1, 2], mark: '2026-11-29T00:00:00.000Z' });
    await t.job.run();
    expect(t.votes.voters).not.toHaveBeenCalled();
    expect(t.settings.insertAppSettingIfAbsent).not.toHaveBeenCalled();
  });

  it('keeps going past a person whose carry-over fails and leaves the pass to run again', async () => {
    const t = build({ voters: [1, 2, 3], failFor: [2] });
    await t.job.run();
    expect(t.carried).toEqual([1, 3]);
    expect(t.settings.setAppSettings).toHaveBeenCalledWith({ place_votes_carry_runs: '1' });
    expect(t.settings.insertAppSettingIfAbsent).not.toHaveBeenCalled();
  });

  it('counts its runs and marks the pass finished on its last run even when somebody still fails', async () => {
    const again = build({ voters: [1, 2], failFor: [2], runs: String(CARRY_MAX_RUNS - 2) });
    await again.job.run();
    expect(again.settings.setAppSettings).toHaveBeenCalledWith({ place_votes_carry_runs: String(CARRY_MAX_RUNS - 1) });
    expect(again.settings.insertAppSettingIfAbsent).not.toHaveBeenCalled();

    const last = build({ voters: [1, 2], failFor: [2], runs: String(CARRY_MAX_RUNS - 1) });
    await last.job.run();
    expect(last.settings.setAppSettings).toHaveBeenCalledWith({ place_votes_carry_runs: String(CARRY_MAX_RUNS) });
    expect(last.settings.insertAppSettingIfAbsent).toHaveBeenCalledWith('place_votes_carried_over', expect.any(String));
  });

  it('starts at boot only where the scheduler runs', async () => {
    const off = build({ voters: [1], enabled: false });
    off.job.onApplicationBootstrap();
    await Promise.resolve();
    expect(off.settings.getAppSetting).not.toHaveBeenCalled();
    const on = build({ voters: [] });
    on.job.onApplicationBootstrap();
    await vi.waitFor(() => expect(on.settings.insertAppSettingIfAbsent).toHaveBeenCalled());
  });
});
