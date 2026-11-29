import { badRequest } from '../common/domain-error';
import {
  decodeDuplicatesCursor,
  differingFields,
  encodeDuplicatesCursor,
  findDuplicates,
  pairKey,
  type DuplicateCandidate,
} from './place-duplicates.helpers';
import { PlaceIdentitiesService } from './place-identities.service';
import {
  categoryOf,
  entryKey,
  leadOf,
  originsOf,
  useKey,
  type EntryRows,
  type OriginAccess,
} from './places-library.helpers';
import { PlacesLibraryService, type LibraryUser } from './places-library.service';
import { Injectable } from '@nestjs/common';
import {
  externalIdsOf,
  PLACES_LIBRARY_DUPLICATES_PAGE_DEFAULT,
  type PlacesLibraryDuplicateSide,
  type PlacesLibraryDuplicatesQuery,
  type PlacesLibraryDuplicatesResponse,
} from '@trek/shared';

/** The first of the entry's values for one provider id: its own place's, else its first use's that has one. */
function providerId(rows: EntryRows, field: 'google_place_id' | 'google_ftid' | 'osm_id'): string | null {
  const own = rows.identity?.[field] ?? null;
  if (own) return own;
  return [...rows.trips, ...rows.saved].find((row) => row[field])?.[field] ?? null;
}

/** An entry as the duplicate search compares it. */
function candidateOf(rows: EntryRows): DuplicateCandidate {
  const lead = leadOf(rows);
  const ids = [rows.identity, ...rows.trips, ...rows.saved].flatMap((row) => (row ? externalIdsOf(row) : []));
  return {
    key: entryKey(rows.anchor),
    name: lead.name,
    lat: lead.lat,
    lng: lead.lng,
    address: lead.address,
    category_id: lead.category_id,
    google_place_id: providerId(rows, 'google_place_id'),
    google_ftid: providerId(rows, 'google_ftid'),
    osm_id: providerId(rows, 'osm_id'),
    provider_ids: [...new Set(ids)],
  };
}

/** The uses of an entry by `useKey`, which a turned-down pair is kept by. */
function useKeysOf(rows: EntryRows): string[] {
  return [...rows.trips.map((row) => useKey(0, row.id)), ...rows.saved.map((row) => useKey(1, row.id))];
}

/** Whether the user turned the pair down: a dismissal names one use of each side. */
function isDismissed(dismissed: ReadonlySet<string>, a: EntryRows | undefined, b: EntryRows | undefined): boolean {
  if (!a || !b || dismissed.size === 0) return false;
  const usesOfB = useKeysOf(b);
  return useKeysOf(a).some((x) => usesOfB.some((y) => dismissed.has(pairKey(x, y))));
}

function sideOf(rows: EntryRows, candidate: DuplicateCandidate, access: OriginAccess): PlacesLibraryDuplicateSide {
  return {
    key: candidate.key,
    identity_id: rows.identity?.id ?? null,
    name: candidate.name,
    address: candidate.address,
    lat: candidate.lat,
    lng: candidate.lng,
    category: categoryOf(leadOf(rows)),
    google_place_id: candidate.google_place_id,
    google_ftid: candidate.google_ftid,
    osm_id: candidate.osm_id,
    origins: originsOf(rows, access),
  };
}

/**
 * PLC-13: the likely duplicates among the user's own "All places", computed
 * on request over the entries they reach today and paged: two entries that
 * share a provider id, or carry the same name (trimmed, case ignored) within
 * `COORD_DEDUP_TOLERANCE`. Entries are bucketed first (`findDuplicates`), so
 * no entry is compared with every other. Pairs the user turned down stay out,
 * matched by the uses each side holds, so a dismissal outlives a key change.
 */
@Injectable()
export class PlaceDuplicatesService {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly identities: PlaceIdentitiesService,
  ) {}

  async list(user: LibraryUser, query: PlacesLibraryDuplicatesQuery): Promise<PlacesLibraryDuplicatesResponse> {
    const after = query.cursor === undefined ? null : decodeDuplicatesCursor(query.cursor);
    if (query.cursor !== undefined && after === null) {
      throw badRequest('Invalid cursor: pass the next_cursor of the page before');
    }
    const limit = query.limit ?? PLACES_LIBRARY_DUPLICATES_PAGE_DEFAULT;
    const reach = await this.library.reach(user.id);
    const uses = await this.library.usesOf(reach, null);
    const rows = await this.library.rows(reach, [...new Set(uses.map((use) => use.anchor_key))], uses);
    const rowsByKey = new Map(rows.map((row) => [entryKey(row.anchor), row]));
    const dismissed = await this.identities.dismissedPairs(user.id);
    const pairs = findDuplicates(rows.map(candidateOf)).filter((pair) => {
      const key = pairKey(pair.a.key, pair.b.key);
      return (
        !isDismissed(dismissed, rowsByKey.get(pair.a.key), rowsByKey.get(pair.b.key)) && (after === null || key > after)
      );
    });
    const page = pairs.slice(0, limit);

    const pageRows = [...new Set(page.flatMap((pair) => [pair.a.key, pair.b.key]))].flatMap((key): EntryRows[] => {
      const row = rowsByKey.get(key);
      return row ? [row] : [];
    });
    const access = await this.library.access(
      user,
      pageRows.flatMap((row) => row.trips),
      pageRows.flatMap((row) => row.saved),
    );
    const whole = await this.identities.wholeIdentitiesOf(user.id, pageRows);
    const mergeable = new Map(pageRows.map((row, index) => [entryKey(row.anchor), whole[index] ?? false]));

    const duplicates = page.flatMap((pair) => {
      const a = rowsByKey.get(pair.a.key);
      const b = rowsByKey.get(pair.b.key);
      if (!a || !b) return [];
      return [
        {
          a: sideOf(a, pair.a, access),
          b: sideOf(b, pair.b, access),
          reasons: pair.reasons,
          differing: differingFields(pair.a, pair.b),
          can_merge: (mergeable.get(pair.a.key) ?? false) && (mergeable.get(pair.b.key) ?? false),
        },
      ];
    });
    const last = page[page.length - 1];
    return {
      duplicates,
      next_cursor: pairs.length > limit && last ? encodeDuplicatesCursor(pairKey(last.a.key, last.b.key)) : null,
    };
  }
}
