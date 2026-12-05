import type { UserPlaces } from '../entities/UserPlaces.entity';
import type { DB } from '../kysely/db';
import { dbNow } from '../types';
import { TrekRepository } from './_shared/trek-repository';

type UserPlacesDB = Pick<DB, 'user_places' | 'user_place_links' | 'user_place_merges'>;

/** The facts a new own place starts from, taken from the use the user picked. */
export interface UserPlaceFacts {
  name: string;
  lat: number | null;
  lng: number | null;
  address: string | null;
  category_id: number | null;
  google_place_id: string | null;
  google_ftid: string | null;
  osm_id: string | null;
}

/** An own place as the writes check it. */
interface UserPlaceRef {
  id: number;
  merged_into_id: number | null;
}

/** How many links an own place holds, reachable or not. */
interface UserPlaceLinkCount {
  id: number;
  links: number;
}

/**
 * `user_places`: a person's own places (D5). Every method takes the owner
 * along, so one account never reads or writes another's.
 */
export class UserPlacesRepository extends TrekRepository<UserPlaces> {
  private db() {
    return this.kysely<UserPlacesDB>();
  }

  async createOwn(userId: number, facts: UserPlaceFacts): Promise<number> {
    const row = await this.db()
      .insertInto('user_places')
      .values({ user_id: userId, ...facts })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  async findOwn(userId: number, id: number): Promise<UserPlaceRef | null> {
    const row = await this.db()
      .selectFrom('user_places')
      .select(['id', 'merged_into_id'])
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row ?? null;
  }

  /** Marks the place merged into `into` (null: on its own again) and changed now. */
  async setMergedInto(userId: number, id: number, into: number | null): Promise<void> {
    await this.db()
      .updateTable('user_places')
      .set({ merged_into_id: into, updated_at: dbNow() })
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .execute();
  }

  async touch(userId: number, id: number): Promise<void> {
    await this.db()
      .updateTable('user_places')
      .set({ updated_at: dbNow() })
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .execute();
  }

  /** The links each of the own places `ids` holds, uses the user no longer reaches included. */
  async linkCounts(userId: number, ids: number[]): Promise<UserPlaceLinkCount[]> {
    if (ids.length === 0) return [];
    const rows = await this.db()
      .selectFrom('user_place_links')
      .select((eb) => ['user_place_id as id', eb.fn.countAll<number>().as('links')])
      .where('user_id', '=', userId)
      .where('user_place_id', 'in', ids)
      .groupBy('user_place_id')
      .execute();
    return rows.map((row) => ({ id: Number(row.id), links: Number(row.links) }));
  }

  /**
   * Deletes the own places of `userId` (of everyone when null) that hold no
   * link and no merge still names, so nothing copied from a trip or list stays
   * behind once its last use is gone. Answers how many went.
   */
  async pruneEmpty(userId: number | null): Promise<number> {
    const result = await this.db()
      .deleteFrom('user_places')
      .$if(userId !== null, (qb) => qb.where('user_id', '=', userId ?? 0))
      .where((eb) =>
        eb.and([
          eb.not(
            eb.exists(
              eb.selectFrom('user_place_links as l').select('l.id').whereRef('l.user_place_id', '=', 'user_places.id'),
            ),
          ),
          eb.not(
            eb.exists(
              eb
                .selectFrom('user_place_merges as m')
                .select('m.id')
                .where((inner) =>
                  inner.or([
                    inner('m.leading_id', '=', inner.ref('user_places.id')),
                    inner('m.merged_id', '=', inner.ref('user_places.id')),
                  ]),
                ),
            ),
          ),
        ]),
      )
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}
