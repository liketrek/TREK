import type { TTripsCostsMode, Trips } from '../entities/Trips.entity';
import type { AssertRowKeys } from './_shared/rows';
import { tripTagNamesSchema, uniqueTripTags } from '@trek/shared';

/**
 * `SELECT * FROM trips WHERE id = ?`, every scalar column — the row
 * `TripReadModelService.getTripSummary` (TR-B) and, once Task 7 lands,
 * `TripsService.getRaw` (TP22) both need, `feed_token` included: the
 * `withoutFeedToken()` JS strip that guards the credential stays in the
 * SERVICE (TR-B's ruling), so this repository method must hand the column
 * back intact for that strip to have something to delete.
 */
export interface TripDatabaseRow {
  id: number;
  user_id: number;
  title: string;
  description: string | null;
  tags_json: string | null;
  start_date: string | null;
  end_date: string | null;
  currency: string | null;
  cover_image: string | null;
  is_archived: number | null;
  reminder_days: number | null;
  feed_token: string | null;
  created_at: string | null;
  updated_at: string | null;
  reminder_sent_for: string | null;
  costs_mode: TTripsCostsMode;
  route_excluded_by_default: number;
}

const _tripRawRowKeys: AssertRowKeys<TripDatabaseRow, Trips> = true;

export type TripRawRow = Omit<TripDatabaseRow, 'tags_json'> & { tags?: string[] };

export function decodeTags<T extends { tags_json: string | null }>({ tags_json, ...row }: T) {
  let tags: string[] = [];
  if (tags_json) {
    try {
      const parsed = tripTagNamesSchema.safeParse(JSON.parse(tags_json));
      if (parsed.success) tags = parsed.data;
    } catch {
      // Older import tools may have written invalid JSON. Keep the trip readable.
    }
  }
  return { ...row, tags };
}

export function encodeTags(tags: string[] | undefined): { tags_json?: string | null } {
  if (tags === undefined) return {};
  const unique = uniqueTripTags(tags);
  return { tags_json: unique.length ? JSON.stringify(unique) : null };
}

/** The columns an update of a trip may write. */
export type TripRowPatch = Partial<
  Pick<
    TripRawRow,
    | 'title'
    | 'description'
    | 'start_date'
    | 'end_date'
    | 'is_archived'
    | 'cover_image'
    | 'costs_mode'
    | 'route_excluded_by_default'
  > & { currency: string; reminder_days: number; tags: string[] }
>;
