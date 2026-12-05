import { addColumnIfMissing } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * A journey's public link can ask a reader for a password, stop working on a
 * date its owner picks, and count how often it was opened (#2553, #1702, #2959).
 *
 * - `password_hash`: the bcrypt hash of the link's password, null for a link
 *   anyone with the address may read.
 * - `password_version`: raised whenever the password is set, changed or taken
 *   off. A reader's unlock cookie is signed over it, so a changed password
 *   locks out everybody who unlocked the old one.
 * - `expires_at`: when the link stops working, null for never.
 * - `view_count` / `last_viewed_at`: how many readers opened it, each counted
 *   once a day, and when the last one did. The owner sees them, a reader never.
 *
 * Every existing link keeps working exactly as before: no password, no expiry,
 * nothing counted yet.
 */
export class Migration20200101046620_a_journey_link_can_ask_for_a_password_and_run_out extends Migration {
  override name = 'Migration20200101046620_a_journey_link_can_ask_for_a_password_and_run_out';

  override async up(): Promise<void> {
    await addColumnIfMissing(this, 'journey_share_tokens', 'password_hash', {
      sqlite: 'password_hash TEXT',
      postgres: '"password_hash" text null',
    });
    await addColumnIfMissing(this, 'journey_share_tokens', 'password_version', {
      sqlite: 'password_version INTEGER NOT NULL DEFAULT 0',
      postgres: '"password_version" bigint not null default 0',
    });
    await addColumnIfMissing(this, 'journey_share_tokens', 'expires_at', {
      sqlite: 'expires_at DATETIME',
      postgres: '"expires_at" text null',
    });
    await addColumnIfMissing(this, 'journey_share_tokens', 'view_count', {
      sqlite: 'view_count INTEGER NOT NULL DEFAULT 0',
      postgres: '"view_count" bigint not null default 0',
    });
    await addColumnIfMissing(this, 'journey_share_tokens', 'last_viewed_at', {
      sqlite: 'last_viewed_at DATETIME',
      postgres: '"last_viewed_at" text null',
    });
  }
}
