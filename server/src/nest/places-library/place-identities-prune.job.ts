import { logError, logInfo } from '../audit/audit-log.logger';
import { CronRegistrarService } from '../scheduling/cron-registrar.service';
import { PlaceIdentitiesService } from './place-identities.service';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';

/**
 * Nightly removal of the own places (D5) nothing holds any more. A deleted
 * trip, place or list takes its links along, and the own place they made up
 * would otherwise keep the name, position and address it copied from them
 * until its owner next changes an own place.
 */
@Injectable()
export class PlaceIdentitiesPruneJob implements OnApplicationBootstrap {
  constructor(
    private readonly identities: PlaceIdentitiesService,
    private readonly registrar: CronRegistrarService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.registrar.isEnabled()) return;
    this.registrar.register('place-identities-prune', '20 4 * * *', () => this.tick());
  }

  async tick(): Promise<void> {
    try {
      const removed = await this.identities.pruneAll();
      if (removed > 0) logInfo(`Own places: removed ${removed} without a place left`);
    } catch (err: unknown) {
      logError(`Own places prune: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
