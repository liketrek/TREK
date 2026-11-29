import { logError, logInfo, logWarn } from '../audit/audit-log.logger';
import { inOrder } from '../common/in-order';
import { CronRegistrarService } from '../scheduling/cron-registrar.service';
import { SettingsService } from '../settings/settings.service';
import { PlaceVotesService } from './place-votes.service';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';

/** How many people one page of the pass reads; each page runs in a request context of its own. */
const CARRY_PAGE = 100;

/**
 * How many starts the pass runs on at most. A pass that could not carry
 * somebody runs again on the next start, but a failure that stays (a row the
 * checks keep refusing) must not repeat the whole pass forever; that person's
 * next vote writes all their copies anyway.
 */
export const CARRY_MAX_RUNS = 3;

/** Where the pass stands: whether it ran before, the last person read, what it added and how many people failed. */
interface CarryPass {
  finished: boolean;
  after: number;
  added: number;
  failed: number;
}

/**
 * One pass, on the first start of the version where a vote belongs to its
 * person, that carries every person's existing votes onto their other copies
 * of the same place (PlaceVotesService.carryOver): adds only, never changes or
 * removes a vote, and leaves a person's differing votes on two copies as they
 * are.
 *
 * Not a migration: which copies are one place is the library's grouping
 * (PlacesLibraryService over PlacesLibraryRepository: a saved place and the
 * trip place it came from when they agree, the person's own places and their
 * links), read per person against the lists and trips they reach today. A
 * frozen SQL copy of that would drift from the code that decides it, and each
 * copy is written through its owner's service under its own check.
 *
 * Safe on a large install: in the background, a page of people at a time, one
 * transaction per person, and a person whose pass fails is logged and skipped.
 * app_settings remembers that the pass finished; one cut short by a restart
 * or left with a failure runs again (on at most CARRY_MAX_RUNS starts), and a
 * second run adds nothing the first one added: every carried vote is an
 * insert that leaves a vote already there alone.
 */
@Injectable()
export class PlaceVotesCarryJob implements OnApplicationBootstrap {
  constructor(
    private readonly votes: PlaceVotesService,
    private readonly settings: SettingsService,
    private readonly registrar: CronRegistrarService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.registrar.isEnabled()) return;
    void this.run().catch((err: unknown) => {
      logError(`Place votes carry-over: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * The pass when it has not finished before.
   * @txIndependent a page of people after another, each person in a transaction of their own, then the mark.
   */
  async run(): Promise<void> {
    const pass: CarryPass = { finished: false, after: 0, added: 0, failed: 0 };
    await this.registrar.runOnBoot('place-votes-carry-check', async () => {
      pass.finished = (await this.settings.getAppSetting('place_votes_carried_over')) !== null;
    });
    if (pass.finished) return;
    const run = { count: 0 };
    await this.registrar.runOnBoot('place-votes-carry-start', async () => {
      run.count = Number((await this.settings.getAppSetting('place_votes_carry_runs')) ?? '0') + 1;
      await this.settings.setAppSettings({ place_votes_carry_runs: String(run.count) });
    });
    await this.pages(pass);
    if (pass.added > 0) logInfo(`Place votes: carried ${pass.added} vote(s) onto other copies of the same place`);
    // A pass with a failure runs again on the next start, for the people it could not finish, up to CARRY_MAX_RUNS starts.
    if (pass.failed > 0 && run.count < CARRY_MAX_RUNS) return;
    if (pass.failed > 0) {
      logWarn(
        `Place votes: ${pass.failed} person(s) still failed after ${run.count} runs of the carry-over; it stops here, their next vote writes all their copies`,
      );
    }
    await this.registrar.runOnBoot('place-votes-carry-done', () =>
      this.settings.insertAppSettingIfAbsent('place_votes_carried_over', new Date().toISOString()),
    );
  }

  /** The pages of people from `pass.after` on, one after another, each in a request context of its own. */
  private async pages(pass: CarryPass): Promise<void> {
    const read = { page: [] as number[] };
    await this.registrar.runOnBoot('place-votes-carry', async () => {
      read.page = await this.votes.voters(pass.after, CARRY_PAGE);
      const counts = await this.carryPage(read.page);
      pass.added += counts.added;
      pass.failed += counts.failed;
    });
    if (read.page.length < CARRY_PAGE) return;
    pass.after = read.page[read.page.length - 1] ?? pass.after;
    await this.pages(pass);
  }

  /**
   * One page of people, each in a transaction of their own.
   * @txIndependent one transaction per person of the pass, so one person's failure keeps the others' votes.
   */
  async carryPage(userIds: readonly number[]): Promise<{ added: number; failed: number }> {
    const counts = { added: 0, failed: 0 };
    await inOrder(userIds, async (userId) => {
      try {
        counts.added += await this.votes.carryOver(userId);
      } catch (err: unknown) {
        counts.failed++;
        logError(`Place votes carry-over for user ${userId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    return counts;
  }
}
