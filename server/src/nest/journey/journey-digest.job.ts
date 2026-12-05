import { logError, logInfo } from '../audit/audit-log.logger';
import { CronRegistrarService } from '../scheduling/cron-registrar.service';
import { JourneyDigestService } from './journey-digest.service';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';

/**
 * Once a day, the digest of what was published in the journeys (#1669): the
 * people on a journey hear about it in the app, the followers of its share
 * link by mail. In the early evening, when a day's entries are usually written.
 */
@Injectable()
export class JourneyDigestJob implements OnApplicationBootstrap {
  constructor(
    private readonly digest: JourneyDigestService,
    private readonly registrar: CronRegistrarService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.registrar.isEnabled()) return;
    this.registrar.register('journey-digest', '0 19 * * *', () => this.tick());
  }

  async tick(now: Date = new Date()): Promise<void> {
    try {
      const done = await this.digest.run(now);
      if (done.journeys > 0 || done.purged > 0) {
        logInfo(
          `Journey digest: ${done.journeys} journey(s), ${done.notified} notification(s), ` +
            `${done.mailed} mail(s), ${done.purged} unconfirmed address(es) forgotten`,
        );
      }
    } catch (err: unknown) {
      logError(`Journey digest: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
