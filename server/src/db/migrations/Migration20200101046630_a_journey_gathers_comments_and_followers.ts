import { addColumnIfMissing, engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * A journey gathers comments under its entries and readers who follow its
 * share link by email (#1702, #1669).
 *
 * - `journey_share_tokens.allow_comments` / `allow_subscriptions`: whether a
 *   reader without an account may comment through the link, and follow it by
 *   email. Both off for every link that exists, so nothing changes until its
 *   owner switches one on.
 * - `journey_entries.announced`: whether the daily digest already told the
 *   journey's people and the link's followers about the entry. Every entry a
 *   reader can already see is marked here, so the first digest after the
 *   upgrade speaks only of what is published after it.
 * - `journey_entry_comments`: one comment under one entry. It goes with its
 *   entry and its journey; `user_id` names the account that wrote it and is
 *   kept as unknown when that account goes, `guest_name` the name a reader
 *   without one signed with. `hidden` is an editor taking it out of sight.
 * - `journey_share_subscribers`: an address following one link. It goes with
 *   the link (and so with the journey and with the account that made the
 *   link). `confirmed_at` stays null until the address confirmed through the
 *   mail it was sent, and nothing else is ever sent to it before that.
 *   `confirm_token` and `unsubscribe_token` are the random secrets of those
 *   two mail links, `last_notified_at` when the last digest went out.
 */
export class Migration20200101046630_a_journey_gathers_comments_and_followers extends Migration {
  override name = 'Migration20200101046630_a_journey_gathers_comments_and_followers';

  override async up(): Promise<void> {
    await addColumnIfMissing(this, 'journey_share_tokens', 'allow_comments', {
      sqlite: 'allow_comments INTEGER NOT NULL DEFAULT 0',
      postgres: '"allow_comments" bigint not null default 0',
    });
    await addColumnIfMissing(this, 'journey_share_tokens', 'allow_subscriptions', {
      sqlite: 'allow_subscriptions INTEGER NOT NULL DEFAULT 0',
      postgres: '"allow_subscriptions" bigint not null default 0',
    });
    await addColumnIfMissing(this, 'journey_entries', 'announced', {
      sqlite: 'announced INTEGER NOT NULL DEFAULT 0',
      postgres: '"announced" bigint not null default 0',
    });

    engineDdl(this, {
      sqlite: [
        `CREATE TABLE journey_entry_comments (
          id INTEGER PRIMARY KEY,
          entry_id INTEGER NOT NULL REFERENCES journey_entries(id) ON DELETE CASCADE,
          journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          guest_name TEXT,
          body TEXT NOT NULL,
          hidden INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`,
        'CREATE INDEX idx_journey_entry_comments_entry_id ON journey_entry_comments(entry_id)',
        'CREATE INDEX idx_journey_entry_comments_journey_id ON journey_entry_comments(journey_id)',
        'CREATE INDEX idx_journey_entry_comments_user_id ON journey_entry_comments(user_id)',
        `CREATE TABLE journey_share_subscribers (
          id INTEGER PRIMARY KEY,
          share_token_id INTEGER NOT NULL REFERENCES journey_share_tokens(id) ON DELETE CASCADE,
          email TEXT NOT NULL,
          locale TEXT NOT NULL DEFAULT 'en',
          confirm_token TEXT NOT NULL UNIQUE,
          confirmed_at DATETIME,
          unsubscribe_token TEXT NOT NULL UNIQUE,
          last_notified_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (share_token_id, email)
        )`,
      ],
      postgres: [
        'create table "journey_entry_comments" ("id" bigserial primary key, "entry_id" bigint not null, "journey_id" bigint not null, "user_id" bigint null, "guest_name" text null, "body" text not null, "hidden" bigint not null default 0, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'create index "idx_journey_entry_comments_entry_id" on "journey_entry_comments" ("entry_id")',
        'create index "idx_journey_entry_comments_journey_id" on "journey_entry_comments" ("journey_id")',
        'create index "idx_journey_entry_comments_user_id" on "journey_entry_comments" ("user_id")',
        'create table "journey_share_subscribers" ("id" bigserial primary key, "share_token_id" bigint not null, "email" text not null, "locale" text not null default \'en\', "confirm_token" text not null, "confirmed_at" text null, "unsubscribe_token" text not null, "last_notified_at" text null, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'alter table "journey_share_subscribers" add constraint "journey_share_subscribers_confirm_token_unique" unique ("confirm_token")',
        'alter table "journey_share_subscribers" add constraint "journey_share_subscribers_unsubscribe_token_unique" unique ("unsubscribe_token")',
        'alter table "journey_share_subscribers" add constraint "journey_share_subscribers_share_token_id_email_unique" unique ("share_token_id", "email")',
        'alter table "journey_entry_comments" add constraint "journey_entry_comments_entry_id_foreign" foreign key ("entry_id") references "journey_entries" ("id") on delete cascade',
        'alter table "journey_entry_comments" add constraint "journey_entry_comments_journey_id_foreign" foreign key ("journey_id") references "journeys" ("id") on delete cascade',
        'alter table "journey_entry_comments" add constraint "journey_entry_comments_user_id_foreign" foreign key ("user_id") references "users" ("id") on delete set null',
        'alter table "journey_share_subscribers" add constraint "journey_share_subscribers_share_token_id_foreign" foreign key ("share_token_id") references "journey_share_tokens" ("id") on delete cascade',
      ],
    });

    // Everything a reader can already see counts as told: the digest starts with
    // what is published from here on, never with a journey's whole past.
    this.addSql(`update journey_entries set announced = 1 where type <> 'skeleton' and dismissed = 0 and is_draft = 0`);
  }
}
