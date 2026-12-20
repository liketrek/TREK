import { addColumnIfMissing } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * How many times a region's read has started since it last finished, was
 * retried or was queued by the monthly refresh. A read that took the server
 * down leaves its region `importing`; the boot after it queues the region once
 * more, and fails it on the second time instead of crashing on every boot.
 */
export class Migration20200101046690_a_paddle_region_counts_its_interrupted_reads extends Migration {
  override name = 'Migration20200101046690_a_paddle_region_counts_its_interrupted_reads';

  override async up(): Promise<void> {
    await addColumnIfMissing(this, 'paddle_regions', 'import_attempts', {
      sqlite: 'import_attempts INTEGER NOT NULL DEFAULT 0',
      postgres: '"import_attempts" bigint not null default 0',
    });
  }
}
