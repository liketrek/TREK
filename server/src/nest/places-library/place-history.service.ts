import type { PlaceChangeRow } from '../../db/repositories/PlaceChangeLog.repository';
import { avatarUrl } from '../common/avatarUrl';
import { PlaceChangesService } from '../place-changes/place-changes.service';
import { PlacesLibraryService, placeNotFound, type LibrarySources, type LibraryUser } from './places-library.service';
import { Injectable } from '@nestjs/common';
import {
  PLACE_HISTORY_FIELDS,
  PLACE_HISTORY_PAGE_DEFAULT,
  type PlaceHistoryEntry,
  type PlaceHistoryField,
  type PlaceHistoryOrigin,
  type PlaceHistoryPageResponse,
  type PlaceHistoryQuery,
  type PlacesLibraryKind,
} from '@trek/shared';

const isHistoryField = (field: string): field is PlaceHistoryField =>
  (PLACE_HISTORY_FIELDS as readonly string[]).includes(field);

/**
 * PLC-14: the history of an entry of All places, newest first, over the
 * origins of the entry the user reaches right now, read with the library's
 * own reach for every call: a trip place of a trip they own or are a member
 * of, a saved place of a list open to them. A change of any other origin is
 * left out without a trace (no count, no placeholder, no gap in the cursor),
 * so losing access to a trip or a list takes its changes out of the history
 * at once, as it takes the origin out of the entry. An entry the user does
 * not reach at all is not found.
 */
@Injectable()
export class PlaceHistoryService {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly changes: PlaceChangesService,
  ) {}

  async history(
    user: LibraryUser,
    kind: PlacesLibraryKind,
    id: number,
    query: PlaceHistoryQuery,
    sources?: LibrarySources,
  ): Promise<PlaceHistoryPageResponse> {
    const reach = await this.library.reach(user.id, sources);
    const anchor = await this.library.anchorOfUse(reach, kind, id);
    if (anchor === null) throw placeNotFound();
    const [rows] = await this.library.rows(reach, [anchor]);
    if (!rows) throw placeNotFound();

    const trips = new Map(
      rows.trips.map((row): [number, PlaceHistoryOrigin] => [
        row.id,
        { kind: 'trip', trip_id: row.trip_id, trip_title: row.trip_title, place_id: row.id },
      ]),
    );
    const saved = new Map(
      rows.saved.map((row): [number, PlaceHistoryOrigin] => [
        row.id,
        {
          kind: 'list',
          collection_id: row.collection_id,
          collection_name: row.collection_name,
          collection_place_id: row.id,
        },
      ]),
    );
    const limit = query.limit ?? PLACE_HISTORY_PAGE_DEFAULT;
    const beforeId = query.cursor === undefined ? null : Number(query.cursor);
    // One change more than the page holds says whether another page follows.
    const found = await this.changes.page([...trips.keys()], [...saved.keys()], beforeId, limit + 1);
    const page = found.slice(0, limit);
    const last = page[page.length - 1];
    return {
      entries: page.flatMap((row) => {
        const origin = originOf(row, trips, saved);
        return origin && isHistoryField(row.field) ? [entryOf(row, row.field, origin)] : [];
      }),
      next_cursor: found.length > limit && last ? String(last.id) : null,
    };
  }
}

function originOf(
  row: PlaceChangeRow,
  trips: Map<number, PlaceHistoryOrigin>,
  saved: Map<number, PlaceHistoryOrigin>,
): PlaceHistoryOrigin | undefined {
  if (row.place_id !== null) return trips.get(row.place_id);
  return row.collection_place_id === null ? undefined : saved.get(row.collection_place_id);
}

function entryOf(row: PlaceChangeRow, field: PlaceHistoryField, origin: PlaceHistoryOrigin): PlaceHistoryEntry {
  return {
    id: row.id,
    origin,
    field,
    old_value: row.old_value,
    new_value: row.new_value,
    editor:
      row.user_id === null || row.username === null
        ? null
        : { id: row.user_id, username: row.username, avatar_url: avatarUrl({ avatar: row.avatar }) },
    automatic: row.automatic === 1,
    changed_at: row.created_at,
  };
}
