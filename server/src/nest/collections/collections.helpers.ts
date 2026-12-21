import type { CollectionPlacesRepository } from '../../db/repositories/CollectionPlaces.repository';
import type { CollectionPlacePosition, CollectionPlaceRow } from '../../db/repositories/Collections.repository';
import type { PlaceRow } from '../../db/repositories/Places.repository';
import type { DedupSet } from '../places/places.helpers';
import { COLLECTION_FILE_FORMAT, COLLECTION_FILE_VERSION, externalIdsOf } from '@trek/shared';
import type {
  Collection,
  CollectionFile,
  CollectionLabel,
  CollectionFilePlace,
  CollectionLink,
  CollectionPlace,
  CollectionPlaceUpdateRequest,
  CollectionStatus,
  PlaceMatchCandidate,
} from '@trek/shared';

import { z } from 'zod';

/**
 * Pure helpers of the collections domain, moved verbatim out of
 * collections.service.ts. Nothing here touches the DB, so they stay plain
 * exports rather than methods on CollectionsService.
 */

/** Links are stored as a JSON TEXT column; parse on read, stringify on write. */
export function parseLinks(raw: unknown): CollectionLink[] | undefined {
  if (typeof raw !== 'string' || !raw) return undefined;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as CollectionLink[]) : undefined;
  } catch {
    return undefined;
  }
}

export function serializeLinks(links: CollectionLink[] | undefined): string | null {
  return links && links.length ? JSON.stringify(links) : null;
}

/**
 * A saved place as the list file carries it (#2198), and with it every export
 * written from that file (GPX, KML): no ids, the category by name, the labels
 * by the names given.
 */
export function filePlaceOf(row: CollectionPlaceRow, labels: string[]): CollectionFilePlace {
  return {
    name: row.name,
    description: row.description ?? null,
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    address: row.address ?? null,
    notes: row.notes ?? null,
    price: row.price ?? null,
    currency: row.currency ?? null,
    website: row.website ?? null,
    phone: row.phone ?? null,
    // Only an absolute https URL survives: a /uploads path resolves on this
    // server, not the reader's. See the note in the file contract.
    image_url: typeof row.image_url === 'string' && /^https:\/\//i.test(row.image_url) ? row.image_url : null,
    google_place_id: row.google_place_id ?? null,
    google_ftid: row.google_ftid ?? null,
    osm_id: row.osm_id ?? null,
    status: row.status as CollectionStatus,
    links: parseLinks((row as { links?: unknown }).links),
    category: row.category_name ?? null,
    labels,
  };
}

/** The provider ids, contact and price columns of a saved place, as an update writes them. */
type ListingWrite = Partial<{
  google_place_id: string | null;
  google_ftid: string | null;
  osm_id: string | null;
  website: string | null;
  phone: string | null;
  price: number | null;
  currency: string | null;
}>;

/**
 * The fields saving a place accepts and editing it did not until #2646: each one
 * the update names, null clearing it, the rest left out so the stored value stays.
 * The website arrives normalised and checked by the contract, as on save; an
 * empty one clears it like null (#3460).
 */
export function listingWriteOf(body: CollectionPlaceUpdateRequest): ListingWrite {
  const write: ListingWrite = {};
  if (body.google_place_id !== undefined) write.google_place_id = body.google_place_id ?? null;
  if (body.google_ftid !== undefined) write.google_ftid = body.google_ftid ?? null;
  if (body.osm_id !== undefined) write.osm_id = body.osm_id ?? null;
  if (body.website !== undefined) write.website = body.website || null;
  if (body.phone !== undefined) write.phone = body.phone ?? null;
  if (body.price !== undefined) write.price = body.price ?? null;
  if (body.currency !== undefined) write.currency = body.currency ?? null;
  return write;
}

/** A list as its file carries it: its own facts, its labels by name and its places (#2198). */
export function collectionFileOf(
  collection: Pick<Collection, 'name' | 'description' | 'color' | 'icon'>,
  labels: readonly CollectionLabel[],
  places: CollectionFilePlace[],
): Omit<CollectionFile, 'places'> & { places: CollectionFilePlace[] } {
  return {
    format: COLLECTION_FILE_FORMAT,
    version: COLLECTION_FILE_VERSION,
    name: collection.name,
    description: collection.description ?? null,
    color: collection.color ?? null,
    icon: collection.icon ?? null,
    exported_at: new Date().toISOString(),
    labels: labels.map((l) => ({ name: l.name, color: l.color ?? null })),
    places,
  };
}

/** What an update of a saved place writes: each field the body names, null clearing it, the rest left as stored. */
export function placeWriteOf(
  body: CollectionPlaceUpdateRequest,
): Parameters<CollectionPlacesRepository['updateFields']>[1] {
  const write: Parameters<CollectionPlacesRepository['updateFields']>[1] = listingWriteOf(body);
  if (body.name !== undefined) write.name = body.name;
  if (body.description !== undefined) write.description = body.description ?? null;
  if (body.notes !== undefined) write.notes = body.notes ?? null;
  if (body.lat !== undefined) write.lat = body.lat ?? null;
  if (body.lng !== undefined) write.lng = body.lng ?? null;
  if (body.address !== undefined) write.address = body.address ?? null;
  if (body.status !== undefined) write.status = body.status;
  if (body.category_id !== undefined) write.category_id = body.category_id ?? null;
  if (body.image_url !== undefined) write.image_url = body.image_url ?? null;
  if (body.links !== undefined) write.links = serializeLinks(body.links);
  return write;
}

/** A saved place as the routes answer it: its row with the category, tags, labels and the members' votes. */
export function hydratedPlaceOf(
  r: CollectionPlaceRow,
  tags: { id: number; name: string; color: string }[],
  labelIds: number[],
  ratings: { user_id: number; username: string; avatar: string | null; rating: number }[],
): CollectionPlace {
  const { category_name, category_color, category_icon, ...rest } = r;
  return {
    ...rest,
    links: parseLinks((r as { links?: unknown }).links),
    category: r.category_id
      ? { id: r.category_id, name: category_name ?? '', color: category_color ?? null, icon: category_icon ?? null }
      : undefined,
    tags,
    label_ids: labelIds,
    ratings,
    rating_avg: ratings.length > 0 ? ratings.reduce((s, x) => s + x.rating, 0) / ratings.length : null,
    rating_count: ratings.length,
  } as CollectionPlace;
}

/** A cursor as list_collection_places hands it out: the position of the last place of a page. */
const placesCursorSchema = z.tuple([z.number().int(), z.string().max(40), z.number().int().positive()]);

/**
 * The cursor of the page after a place (#2647): its position in the list, so
 * the next page starts right after it whatever changed in between. Opaque to
 * the client, which passes it back as it came.
 */
export function encodePlacesCursor(position: CollectionPlacePosition): string {
  return Buffer.from(JSON.stringify([position.sortOrder, position.createdAt, position.id])).toString('base64url');
}

/** The position a cursor names; null for anything encodePlacesCursor did not write. */
export function decodePlacesCursor(cursor: string): CollectionPlacePosition | null {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const parsed = placesCursorSchema.safeParse(value);
  if (!parsed.success) return null;
  const [sortOrder, createdAt, id] = parsed.data;
  return { sortOrder, createdAt, id };
}

/** Rows grouped by their pid, each group in the order the rows came, for the batched hydration reads. */
export function groupByPid<R extends { pid: number }, V>(rows: R[], value: (row: R) => V): Record<number, V[]> {
  const out: Record<number, V[]> = {};
  for (const row of rows) (out[row.pid] ??= []).push(value(row));
  return out;
}

/** What saving a trip place into a list takes from it, for the single and the bulk save alike. */
export function tripPlaceFields(p: PlaceRow) {
  return {
    name: p.name,
    description: p.description ?? null,
    lat: p.lat ?? null,
    lng: p.lng ?? null,
    address: p.address ?? null,
    category_id: p.category_id ?? null,
    price: p.price ?? null,
    currency: p.currency ?? null,
    notes: p.notes ?? null,
    image_url: p.image_url ?? null,
    google_place_id: p.google_place_id ?? null,
    google_ftid: p.google_ftid ?? null,
    osm_id: p.osm_id ?? null,
    website: p.website ?? null,
    phone: p.phone ?? null,
  };
}

/** The importers' dedup set over a trip's places: a place renamed in the trip is still known by its provider id (#1550). */
export function tripDedupSet(existing: PlaceMatchCandidate[]): DedupSet {
  const dedup: DedupSet = { names: new Set(), coords: [], externalIds: new Set() };
  for (const r of existing) {
    for (const id of externalIdsOf(r)) dedup.externalIds.add(id);
    if (r.name) dedup.names.add(r.name.trim().toLowerCase());
    else if (r.lat != null && r.lng != null) dedup.coords.push({ lat: r.lat, lng: r.lng });
  }
  return dedup;
}

/**
 * A list's ids in the order a reorder asks for (PLC-03): the named ones first,
 * then the ones it did not name in the order they had, so a place saved by
 * somebody else since the list was loaded is kept rather than dropped.
 * Null when the request names an id twice or one the list does not hold.
 */
export function placeOrderOf(current: number[], requested: number[]): number[] | null {
  const held = new Set(current);
  const named = new Set(requested);
  if (named.size !== requested.length || requested.some((id) => !held.has(id))) return null;
  return [...requested, ...current.filter((id) => !named.has(id))];
}

/** How a trip tag name is compared: trimmed and in lower case. */
export function tagKeyOf(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * The trip's own tag of each name, in the order of `tags`: the one `known`
 * holds, or one `makeTag` makes now, from the first entry of that name. The
 * tags are made one after the other, and `known` keeps the new ones, so the
 * next place of the same copy reuses them.
 */
export async function tripTagIdsOf(
  tags: { name: string; color: string }[],
  known: Map<string, number>,
  makeTag: (name: string, color: string) => Promise<number>,
): Promise<number[]> {
  return tags.reduce<Promise<number[]>>(async (previous, { name, color }) => {
    const ids = await previous;
    const key = tagKeyOf(name);
    const id = known.get(key) ?? (await makeTag(name.trim(), color));
    known.set(key, id);
    return [...ids, id];
  }, Promise.resolve([]));
}

/** A tag as a copy into a trip brings it along: the name and colour a trip tag of that name takes. */
interface CarriedTag {
  name: string;
  color: string;
}

/** The colour a list tag stored without one comes along with, the trip tags' own default. */
const DEFAULT_TAG_COLOR = '#10b981';

/** A tag of a saved place as a copy reads it: the saved place, the tag's id, name and colour. */
interface PlaceTagRow {
  pid: number;
  id: number;
  name: string;
  color: string | null;
}

/**
 * D9/PLC-21: the tags each copied saved place brings into the trip, by saved
 * place id. A saved place's tags stay in the list unless asked for, and then
 * only where the place carries them: `tag_ids` names its tags (`tags` rows on
 * the saved place), `label_ids` the list's own tags (its labels). Null when
 * neither is asked for, so no tag is read or made. Each becomes a tag of the
 * trip, independent of the tag it came from.
 */
export async function tagsToCarry(
  body: { tag_ids?: number[]; label_ids?: number[] },
  placeIds: number[],
  lists: {
    loadTagsByPlaceIds(ids: number[]): Promise<PlaceTagRow[]>;
    loadLabelsByPlaceIds(ids: number[]): Promise<PlaceTagRow[]>;
  },
): Promise<Record<number, CarriedTag[]> | null> {
  const asked = new Set(body.tag_ids ?? []);
  const labels = new Set(body.label_ids ?? []);
  if (asked.size === 0 && labels.size === 0) return null;
  const tagged = asked.size ? (await lists.loadTagsByPlaceIds(placeIds)).filter((tag) => asked.has(tag.id)) : [];
  const labelled = labels.size ? (await lists.loadLabelsByPlaceIds(placeIds)).filter((tag) => labels.has(tag.id)) : [];
  // A legacy row can hold a number as its name, so it is read as text.
  const carried = (tag: PlaceTagRow): CarriedTag => ({ name: String(tag.name), color: tag.color ?? DEFAULT_TAG_COLOR });
  const byTag = groupByPid(tagged, carried);
  const byLabel = groupByPid(labelled, carried);
  return Object.fromEntries(placeIds.map((id) => [id, [...(byTag[id] ?? []), ...(byLabel[id] ?? [])]]));
}
