import type { JourneyEntryComments } from '../entities/JourneyEntryComments.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

type CommentsDB = Pick<DB, 'journey_entry_comments' | 'journey_entries' | 'users'>;

/** A comment as the journey's people read it, with the account that wrote it when there still is one. */
export interface JourneyCommentRow {
  id: number;
  entry_id: number;
  journey_id: number;
  user_id: number | null;
  guest_name: string | null;
  body: string;
  hidden: number;
  created_at: string | null;
  username: string | null;
  avatar: string | null;
}

/** What a write on one comment needs to know about it. */
interface JourneyCommentRef {
  id: number;
  entry_id: number;
  journey_id: number;
  user_id: number | null;
  hidden: number;
}

/** A new comment: by an account (`user_id`) or by a reader signing with a name (`guest_name`). */
interface JourneyCommentWrite {
  entry_id: number;
  journey_id: number;
  user_id: number | null;
  guest_name: string | null;
  body: string;
}

/**
 * `journey_entry_comments`: the comments under a journey's entries (#1702).
 * A comment goes with its entry and its journey (CASCADE); the account that
 * wrote it is kept as unknown once it is deleted (SET NULL).
 */
export class JourneyEntryCommentsRepository extends TrekRepository<JourneyEntryComments> {
  private db() {
    return this.kysely<CommentsDB>();
  }

  /** A new comment; answers its id. */
  async insertComment(data: JourneyCommentWrite): Promise<number> {
    const row = await this.db()
      .insertInto('journey_entry_comments')
      .values({
        entry_id: data.entry_id,
        journey_id: data.journey_id,
        user_id: data.user_id,
        guest_name: data.guest_name,
        body: data.body,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /**
   * The comments of a journey, oldest first, with the name and picture of the
   * account behind each. The hidden ones only when `withHidden` is set (for
   * the journey's editors).
   */
  async listForJourney(journeyId: number, withHidden: boolean): Promise<JourneyCommentRow[]> {
    let query = this.db()
      .selectFrom('journey_entry_comments as c')
      .leftJoin('users as u', 'u.id', 'c.user_id')
      .select([
        'c.id',
        'c.entry_id',
        'c.journey_id',
        'c.user_id',
        'c.guest_name',
        'c.body',
        'c.hidden',
        'c.created_at',
        'u.username',
        'u.avatar',
      ])
      .where('c.journey_id', '=', journeyId);
    if (!withHidden) query = query.where('c.hidden', '=', 0);
    return await query.orderBy('c.created_at', 'asc').orderBy('c.id', 'asc').execute();
  }

  /**
   * The comments a share link shows: not hidden, and only under the entries a
   * reader can see there (no draft, no dismissed suggestion, no skeleton).
   */
  async listPublicForJourney(journeyId: number): Promise<JourneyCommentRow[]> {
    return await this.db()
      .selectFrom('journey_entry_comments as c')
      .innerJoin('journey_entries as e', 'e.id', 'c.entry_id')
      .leftJoin('users as u', 'u.id', 'c.user_id')
      .select([
        'c.id',
        'c.entry_id',
        'c.journey_id',
        'c.user_id',
        'c.guest_name',
        'c.body',
        'c.hidden',
        'c.created_at',
        'u.username',
        'u.avatar',
      ])
      .where('c.journey_id', '=', journeyId)
      .where('c.hidden', '=', 0)
      .where('e.is_draft', '=', 0)
      .where('e.dismissed', '=', 0)
      .where('e.type', '!=', 'skeleton')
      .orderBy('c.created_at', 'asc')
      .orderBy('c.id', 'asc')
      .execute();
  }

  /** One comment with its author, as {@link listForJourney} reads it, or undefined. */
  async findWithAuthor(id: number): Promise<JourneyCommentRow | undefined> {
    return await this.db()
      .selectFrom('journey_entry_comments as c')
      .leftJoin('users as u', 'u.id', 'c.user_id')
      .select([
        'c.id',
        'c.entry_id',
        'c.journey_id',
        'c.user_id',
        'c.guest_name',
        'c.body',
        'c.hidden',
        'c.created_at',
        'u.username',
        'u.avatar',
      ])
      .where('c.id', '=', id)
      .executeTakeFirst();
  }

  /** One comment, or undefined. */
  async findRef(id: number): Promise<JourneyCommentRef | undefined> {
    return await this.db()
      .selectFrom('journey_entry_comments')
      .select(['id', 'entry_id', 'journey_id', 'user_id', 'hidden'])
      .where('id', '=', id)
      .executeTakeFirst();
  }

  async setHidden(id: number, hidden: boolean): Promise<void> {
    await this.nativeUpdate({ id }, { hidden: hidden ? 1 : 0 });
  }

  async deleteById(id: number): Promise<void> {
    await this.nativeDelete({ id });
  }
}
