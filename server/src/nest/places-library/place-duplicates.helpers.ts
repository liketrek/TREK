import {
  COORD_DEDUP_TOLERANCE,
  normalizePlaceName,
  type PLACES_LIBRARY_DUPLICATE_FIELDS,
  type PLACES_LIBRARY_DUPLICATE_REASONS,
} from '@trek/shared';

type DuplicateReason = (typeof PLACES_LIBRARY_DUPLICATE_REASONS)[number];
type DuplicateField = (typeof PLACES_LIBRARY_DUPLICATE_FIELDS)[number];

/** An entry as the duplicate search reads it: its key, its facts and every provider id one of its uses carries. */
export interface DuplicateCandidate {
  key: string;
  name: string;
  lat: number | null;
  lng: number | null;
  address: string | null;
  category_id: number | null;
  google_place_id: string | null;
  google_ftid: string | null;
  osm_id: string | null;
  /** Every provider id of the entry's own place and of its uses, trimmed. */
  provider_ids: readonly string[];
}

/** Two entries that look like one place; `a` has the smaller key. */
interface DuplicatePair {
  a: DuplicateCandidate;
  b: DuplicateCandidate;
  reasons: DuplicateReason[];
}

/**
 * More entries than this under one provider id or in one name cell are not a
 * duplicate but a pattern (a chain's shared id, a placeholder name); they are
 * left out rather than paired with each other.
 */
export const DUPLICATE_BUCKET_MAX = 20;

/** The pair's key, `a` before `b`: what a dismissal stores and the page order follows. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function near(a: DuplicateCandidate, b: DuplicateCandidate): boolean {
  if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) return false;
  return Math.abs(a.lat - b.lat) <= COORD_DEDUP_TOLERANCE && Math.abs(a.lng - b.lng) <= COORD_DEDUP_TOLERANCE;
}

/** The grid cell of a position, one tolerance wide, so a neighbour is in this cell or one of the eight around it. */
function cellOf(lat: number, lng: number): [number, number] {
  return [Math.floor(lat / COORD_DEDUP_TOLERANCE), Math.floor(lng / COORD_DEDUP_TOLERANCE)];
}

/** A cell and the eight around it. */
const NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [-1, 0, 1].flatMap((dx) =>
  [-1, 0, 1].map((dy) => [dx, dy] as const),
);

function addTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * The likely duplicates among `entries`, without comparing every entry with
 * every other: entries are bucketed by provider id and by normalized name in a
 * grid one `COORD_DEDUP_TOLERANCE` wide, and only entries sharing a bucket (or
 * a neighbouring cell) are compared. Ordered by pair key.
 */
export function findDuplicates(entries: readonly DuplicateCandidate[]): DuplicatePair[] {
  const pairs = new Map<string, DuplicatePair>();
  const add = (x: DuplicateCandidate, y: DuplicateCandidate, reason: DuplicateReason) => {
    if (x.key === y.key) return;
    const key = pairKey(x.key, y.key);
    const [a, b] = x.key < y.key ? [x, y] : [y, x];
    const pair = pairs.get(key) ?? { a, b, reasons: [] };
    if (!pair.reasons.includes(reason)) pair.reasons.push(reason);
    pairs.set(key, pair);
  };

  const byProvider = new Map<string, DuplicateCandidate[]>();
  for (const entry of entries) for (const id of new Set(entry.provider_ids)) addTo(byProvider, id, entry);
  for (const bucket of byProvider.values()) {
    if (bucket.length > DUPLICATE_BUCKET_MAX) continue;
    bucket.forEach((p, i) => {
      for (const q of bucket.slice(i + 1)) add(p, q, 'provider_id');
    });
  }

  const byCell = new Map<string, DuplicateCandidate[]>();
  for (const entry of entries) {
    const name = normalizePlaceName(entry.name);
    if (name === null || entry.lat === null || entry.lng === null) continue;
    const [x, y] = cellOf(entry.lat, entry.lng);
    addTo(byCell, `${name}|${x}|${y}`, entry);
  }
  for (const [cellKey, bucket] of byCell) {
    if (bucket.length > DUPLICATE_BUCKET_MAX) continue;
    const [name, xs, ys] = cellKey.split('|') as [string, string, string];
    const x = Number(xs);
    const y = Number(ys);
    for (const [dx, dy] of NEIGHBOURS) {
      const other = byCell.get(`${name}|${x + dx}|${y + dy}`) ?? [];
      if (other.length > DUPLICATE_BUCKET_MAX) continue;
      for (const p of bucket) for (const q of other) if (near(p, q)) add(p, q, 'name_nearby');
    }
  }

  return [...pairs.entries()].sort(([k1], [k2]) => (k1 < k2 ? -1 : k1 > k2 ? 1 : 0)).map(([, pair]) => pair);
}

const sameText = (a: string | null, b: string | null) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** The facts the two sides of a pair differ in. */
export function differingFields(a: DuplicateCandidate, b: DuplicateCandidate): DuplicateField[] {
  const fields: DuplicateField[] = [];
  if (normalizePlaceName(a.name) !== normalizePlaceName(b.name)) fields.push('name');
  const bothPlaced = a.lat !== null && a.lng !== null && b.lat !== null && b.lng !== null;
  const neitherPlaced = (a.lat === null || a.lng === null) && (b.lat === null || b.lng === null);
  if (!neitherPlaced && !(bothPlaced && near(a, b))) fields.push('position');
  if (!sameText(a.address, b.address)) fields.push('address');
  if (a.category_id !== b.category_id) fields.push('category');
  if (!sameText(a.google_place_id, b.google_place_id)) fields.push('google_place_id');
  if (!sameText(a.google_ftid, b.google_ftid)) fields.push('google_ftid');
  if (!sameText(a.osm_id, b.osm_id)) fields.push('osm_id');
  return fields;
}

/** A page cursor: the pair key of the page's last pair, opaque to the client. */
export function encodeDuplicatesCursor(key: string): string {
  return Buffer.from(key, 'utf8').toString('base64url');
}

/** The pair key a cursor names, or null for one this route did not hand out. */
export function decodeDuplicatesCursor(cursor: string): string | null {
  const key = Buffer.from(cursor, 'base64url').toString('utf8');
  return /^(own|trip|list):\d+\|(own|trip|list):\d+$/.test(key) ? key : null;
}
