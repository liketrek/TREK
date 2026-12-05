/**
 * Shared types + pure helpers for the public (read-only) journey share page.
 * No React, no side effects — safe to import from both the data hook and the
 * presentational page.
 */
import { JOURNEY_PUBLIC_ERROR_CODES } from '@trek/shared';

/**
 * An entry as the share link sends it (`journeyPublicEntrySchema` in
 * @trek/shared). A map-only share leaves out the story fields and the photos.
 */
export interface PublicEntry {
  id: number;
  type?: string | null;
  sort_order?: number | null;
  title?: string | null;
  story?: string | null;
  entry_date: string;
  entry_time?: string | null;
  location_name?: string | null;
  location_lat?: number | null;
  location_lng?: number | null;
  country_code?: string | null;
  mood?: string | null;
  weather?: string | null;
  tags?: string[];
  pros_cons?: { pros: string[]; cons: string[] } | null;
  photos: PublicPhoto[];
}

/**
 * A photo of a shared journey (`journeyPublicPhotoSchema`). It carries no
 * storage key or asset id: the bytes are fetched by `photo_id` through the
 * share token.
 */
export interface PublicPhoto {
  id: number;
  photo_id: number;
  caption?: string | null;
  // 'image' (default) or 'video' (#823)
  media_type?: string | null;
  width?: number | null;
  height?: number | null;
  duration_ms?: number | null;
  /** A clip whose poster frame could not be grabbed; the page draws a plain tile instead of an <img> (#2341). */
  posterless?: boolean;
}

export interface PublicGalleryPhoto extends PublicPhoto {
  /** When and where the picture was taken (#1614). Absent for most photos, and the
   *  coordinates are withheld entirely unless the owner shared the map. */
  taken_at?: string | null;
  lat?: number | null;
  lng?: number | null;
}

/**
 * Whether the link lets this browser in (#2553): open, waiting for its
 * password, or past the date its owner set.
 */
export type PublicLinkAccess = 'open' | 'locked' | 'expired';

/** What typing a password came to. */
export type PublicUnlockOutcome = 'ok' | 'wrong' | 'rate_limited' | 'expired' | 'failed';

interface ApiErrorLike {
  response?: { status?: number; data?: { code?: unknown } };
}

function failureOf(err: unknown): { status?: number; code?: unknown } {
  const response = (err as ApiErrorLike | null)?.response;
  return { status: response?.status, code: response?.data?.code };
}

/** The access a failed read of the link means, or null for any other failure. */
export function publicLinkAccessOf(err: unknown): Exclude<PublicLinkAccess, 'open'> | null {
  const { status, code } = failureOf(err);
  if (status === 401 && code === JOURNEY_PUBLIC_ERROR_CODES.locked) return 'locked';
  if (status === 410 && code === JOURNEY_PUBLIC_ERROR_CODES.expired) return 'expired';
  return null;
}

/** What a failed unlock means to the reader. */
export function unlockOutcomeOf(err: unknown): Exclude<PublicUnlockOutcome, 'ok'> {
  const { status, code } = failureOf(err);
  if (status === 401 && code === JOURNEY_PUBLIC_ERROR_CODES.denied) return 'wrong';
  if (status === 429) return 'rate_limited';
  if (status === 410) return 'expired';
  return 'failed';
}

/**
 * What a reader's comment or follow request came to (#1702, #1669): taken,
 * closed by the owner or the instance (403), the link gone or locked again,
 * too many tries, a value the contract refused (400), or anything else.
 */
export type PublicSocialOutcome = 'ok' | 'closed' | 'gone' | 'locked' | 'rate_limited' | 'invalid' | 'failed';

export function publicSocialOutcomeOf(err: unknown): Exclude<PublicSocialOutcome, 'ok'> {
  const { status } = failureOf(err);
  if (status === 403) return 'closed';
  if (status === 404 || status === 410) return 'gone';
  if (status === 401) return 'locked';
  if (status === 429) return 'rate_limited';
  if (status === 400) return 'invalid';
  return 'failed';
}

export function groupByDate(entries: PublicEntry[]): Map<string, PublicEntry[]> {
  const groups = new Map<string, PublicEntry[]>();
  for (const e of entries) {
    const d = e.entry_date;
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d)!.push(e);
  }
  return groups;
}
