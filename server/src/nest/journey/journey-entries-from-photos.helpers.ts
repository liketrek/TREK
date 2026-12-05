import { haversineKm } from '../common/geo';
import { localParts, resolveTimeZone } from '../common/timezoneService';
import { getIntlLanguage, JOURNEY_FROM_PHOTOS_MAX_PHOTOS_PER_GROUP, SUPPORTED_LANGUAGE_CODES } from '@trek/shared';

/**
 * The pure half of making journal entries from gallery photos (#1920): when
 * each photo was taken on the local clock, and how a day's photos fall into
 * groups. No database, no network; the service and its tests share it.
 */

/** A gallery photo on no entry that knows when it was taken. */
export interface FromPhotosPhoto {
  /** The gallery row (journey photo id). */
  id: number;
  /** The capture instant as stored: ISO 8601, with `Z`, an offset or neither. */
  takenAt: string;
  lat: number | null;
  lng: number | null;
  mediaType: string;
}

/** A photo placed on the local clock of the zone its day is read in. */
export interface LocalCapture extends FromPhotosPhoto {
  /** Milliseconds since the epoch. */
  instant: number;
  /** `YYYY-MM-DD` and `HH:MM` on that clock. */
  date: string;
  time: string;
  /** An IANA zone name, or `UTC+02:00` for an offset the capture time carried. */
  zone: string;
  /** Whether lat/lng are a usable position. */
  located: boolean;
}

interface ClusterThresholds {
  maxGapMinutes: number;
  maxDistanceKm: number;
}

/** What one group of photos becomes, before it has a title. */
export interface ClusterSummary {
  date: string;
  startTime: string;
  endTime: string;
  zone: string;
  lat: number | null;
  lng: number | null;
  photoIds: number[];
  coverPhotoId: number;
}

/**
 * How far in time the nearest geotagged photo may be for a photo without a
 * position to borrow its zone. Further away, it may well have been taken
 * somewhere else, and the caller's zone is as good a guess.
 */
const BORROWED_ZONE_WINDOW_MS = 72 * 60 * 60 * 1000;

/** An offset written after a clock time: `+02:00`, `-0530`. `Z` is not one (see {@link carriedOffsetMinutes}). */
const CARRIED_OFFSET = /[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?([+-])(\d{2}):?(\d{2})$/;

/** A clock time with neither `Z` nor an offset after it: `2026-05-14T09:00:00`, `2026-05-14 09:00`. */
const ZONELESS_STAMP = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;

/**
 * The instant a stored capture time names, in ms since the epoch, or NaN.
 *
 * A stamp without `Z` and without an offset is read as UTC, as every writer
 * of `taken_at` stores the instant in UTC. `Date.parse` would read it on the
 * server's own clock, so the same photo would land on another day depending
 * on the TZ the instance runs in.
 */
export function captureInstant(takenAt: string): number {
  // A space between day and time, as SQL writes it, is the `T` Date.parse reliably reads.
  const text = takenAt.trim().replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
  const zoneless = ZONELESS_STAMP.exec(text);
  return Date.parse(zoneless ? `${zoneless[1]}T${zoneless[2]}Z` : text);
}

/**
 * The offset a stored capture time carries, in minutes east of UTC, or null.
 *
 * `Z` counts as no offset on purpose: TREK's own EXIF reader and the photo
 * libraries hand over the instant converted to UTC, so a `Z` says nothing
 * about the clock the photo was taken on. An explicit `+02:00` does.
 */
export function carriedOffsetMinutes(takenAt: string): number | null {
  const m = CARRIED_OFFSET.exec(takenAt.trim());
  if (!m) return null;
  const hours = Number(m[2]);
  const minutes = Number(m[3]);
  if (hours > 14 || minutes > 59) return null;
  return (m[1] === '-' ? -1 : 1) * (hours * 60 + minutes);
}

/** Whether a pair is a position: finite, on the globe, and not the 0,0 a receiver without a fix writes. */
export function isLocated(lat: number | null, lng: number | null): boolean {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return !(lat === 0 && lng === 0);
}

function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

/** The local date and time of an instant at a fixed offset. */
function atOffset(instant: number, minutes: number): { date: string; time: string } {
  const shifted = new Date(instant + minutes * 60_000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/**
 * Every photo on the clock its day is read on. In order of preference: the
 * offset its capture time carries; the zone of the place it was taken; the
 * zone of the geotagged photo of the same set nearest in time (within three
 * days), since TREK keeps no zone on a journey or a trip; `fallbackZone` (the
 * caller's device zone, already checked to be a known one); UTC. A photo
 * whose capture time does not parse is left out.
 */
export function localCaptures(photos: readonly FromPhotosPhoto[], fallbackZone: string | null): LocalCapture[] {
  const parsed = photos
    .map((photo) => ({ photo, instant: captureInstant(photo.takenAt) }))
    .filter((p) => Number.isFinite(p.instant));
  // Resolve each position once, and index geotagged times for large galleries.
  const locatedCaptures = parsed.map(({ photo, instant }) => {
    const located = isLocated(photo.lat, photo.lng);
    return { photo, instant, located, zone: located ? resolveTimeZone(photo.lat, photo.lng) : null };
  });
  const geoZones = locatedCaptures.filter((capture) => capture.zone !== null).sort((a, b) => a.instant - b.instant);
  const times = geoZones.filter((capture, i) => capture.instant !== geoZones[i - 1]?.instant);

  const borrowed = (instant: number): string | null => {
    let left = 0;
    let right = times.length;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      const candidate = times[middle];
      if (candidate && candidate.instant < instant) left = middle + 1;
      else right = middle;
    }
    const before = times[left - 1];
    const after = times[left];
    const earlierGap = before ? instant - before.instant : Infinity;
    const laterGap = after ? after.instant - instant : Infinity;
    if (Math.min(earlierGap, laterGap) > BORROWED_ZONE_WINDOW_MS) return null;
    return (earlierGap <= laterGap ? before : after)?.zone ?? null;
  };

  return locatedCaptures.map(({ photo, instant, located, zone: positionZone }) => {
    const offset = carriedOffsetMinutes(photo.takenAt);
    if (offset !== null) return { ...photo, instant, ...atOffset(instant, offset), zone: offsetLabel(offset), located };
    const zone = positionZone ?? borrowed(instant) ?? fallbackZone ?? 'UTC';
    const parts = localParts(new Date(instant).toISOString(), zone);
    // localParts answers nulls only for a zone the runtime does not know; UTC then.
    if (!parts.date || !parts.time) return { ...photo, instant, ...atOffset(instant, 0), zone: 'UTC', located };
    return { ...photo, instant, date: parts.date, time: parts.time, zone, located };
  });
}

const byInstant = (a: LocalCapture, b: LocalCapture) => a.instant - b.instant || a.id - b.id;

/**
 * The photos of one local day in groups. The geotagged ones are walked in
 * the order they were taken, and a new group starts where the time to the
 * previous one exceeds the gap or the distance to the previous one exceeds
 * the distance. A photo without a position then joins the group of its day
 * nearest to it in time (one it falls inside of first, the earlier one on a
 * tie). A day with no geotagged photo at all is cut by time alone.
 */
function clusterDay(day: LocalCapture[], thresholds: ClusterThresholds): LocalCapture[][] {
  const gapMs = thresholds.maxGapMinutes * 60_000;
  const located = day.filter((c) => c.located);
  const unlocated = day.filter((c) => !c.located);
  const clusters: LocalCapture[][] = [];
  const walk = (photos: LocalCapture[], byDistance: boolean) => {
    let current: LocalCapture[] = [];
    for (const photo of photos) {
      const last = current[current.length - 1];
      const tooLate = last !== undefined && photo.instant - last.instant > gapMs;
      const tooFar =
        byDistance &&
        last !== undefined &&
        haversineKm(last.lat as number, last.lng as number, photo.lat as number, photo.lng as number) >
          thresholds.maxDistanceKm;
      if (last !== undefined && (tooLate || tooFar)) {
        clusters.push(current);
        current = [];
      }
      current.push(photo);
    }
    if (current.length) clusters.push(current);
  };

  if (!located.length) {
    walk(unlocated, false);
    return clusters;
  }
  walk(located, true);
  // Fix the cutoffs before adding photos: an unlocated photo cannot move a
  // location group's boundary for the next one. Both lists are in time order.
  const boundaries = clusters.slice(1).map((next, index) => {
    const previous = clusters[index] as LocalCapture[];
    return ((previous.at(-1) as LocalCapture).instant + (next[0] as LocalCapture).instant) / 2;
  });
  let index = 0;
  for (const photo of unlocated) {
    let boundary = boundaries[index];
    while (boundary !== undefined && photo.instant > boundary) {
      index++;
      boundary = boundaries[index];
    }
    clusters[index]?.push(photo);
  }
  for (const cluster of clusters) cluster.sort(byInstant);
  return clusters;
}

/** The photos in groups: by local day first, then by time and distance inside a day, in the order they were lived. */
export function clusterCaptures(captures: readonly LocalCapture[], thresholds: ClusterThresholds): LocalCapture[][] {
  const days = new Map<string, LocalCapture[]>();
  for (const capture of [...captures].sort(byInstant)) {
    const day = days.get(capture.date);
    if (day) day.push(capture);
    else days.set(capture.date, [capture]);
  }
  return [...days.values()]
    .flatMap((day) => clusterDay(day, thresholds))
    .flatMap((cluster) => {
      const groups: LocalCapture[][] = [];
      for (let start = 0; start < cluster.length; start += JOURNEY_FROM_PHOTOS_MAX_PHOTOS_PER_GROUP) {
        groups.push(cluster.slice(start, start + JOURNEY_FROM_PHOTOS_MAX_PHOTOS_PER_GROUP));
      }
      return groups;
    })
    .sort((a, b) => byInstant(a[0] as LocalCapture, b[0] as LocalCapture));
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * The middle of the geotagged photos, or null. The longitude is a circular
 * mean, so a group either side of the antimeridian is not put on the far
 * side of the globe.
 */
export function centroid(points: readonly { lat: number; lng: number }[]): { lat: number; lng: number } | null {
  if (!points.length) return null;
  const toRad = Math.PI / 180;
  let lat = 0;
  let sin = 0;
  let cos = 0;
  for (const p of points) {
    lat += p.lat;
    sin += Math.sin(p.lng * toRad);
    cos += Math.cos(p.lng * toRad);
  }
  return { lat: round6(lat / points.length), lng: round6(Math.atan2(sin, cos) / toRad) };
}

/**
 * One group's day, times, middle and cover. The group's day and zone are its
 * first photo's; its photos are in the order they were taken. The cover is
 * its first picture, a clip only when it holds nothing else.
 */
export function summarizeCluster(cluster: readonly LocalCapture[]): ClusterSummary {
  const sorted = [...cluster].sort(byInstant);
  const first = sorted[0] as LocalCapture;
  const last = sorted[sorted.length - 1] as LocalCapture;
  const middle = centroid(sorted.filter((c) => c.located) as { lat: number; lng: number }[]);
  const cover = sorted.find((c) => c.mediaType !== 'video') ?? first;
  return {
    date: first.date,
    startTime: first.time,
    endTime: last.date === first.date ? last.time : first.time,
    zone: first.zone,
    lat: middle?.lat ?? null,
    lng: middle?.lng ?? null,
    photoIds: sorted.map((c) => c.id),
    coverPhotoId: cover.id,
  };
}

/** Intl.DisplayNames for the language, English when the runtime does not know it, null without ICU data. */
function regionNames(lang: string | undefined): Intl.DisplayNames | null {
  for (const locale of [lang, 'en']) {
    if (!locale) continue;
    try {
      return new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' });
    } catch {
      // An unknown tag: the next one.
    }
  }
  return null;
}

/** A date written out in the language ('14 May 2026'), the ISO day when the runtime cannot. */
function spelledDate(date: string, lang: string | undefined): string {
  for (const locale of [lang, 'en']) {
    if (!locale) continue;
    try {
      return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${date}T00:00:00Z`));
    } catch {
      // An unknown tag: the next one.
    }
  }
  return date;
}

/**
 * The title a group gets when no place name was found for it: the country it
 * lies in, named in the language, else its day written out.
 */
export function fallbackTitle(
  countryCode: string | null,
  date: string,
  lang: string | undefined,
): { title: string; source: 'country' | 'date' } {
  const tag = intlLanguage(lang);
  if (countryCode) {
    const name = regionNames(tag)?.of(countryCode.toUpperCase());
    if (name) return { title: name, source: 'country' };
  }
  return { title: spelledDate(date, tag), source: 'date' };
}

/**
 * The BCP-47 tag Intl reads for a language a caller named. A TREK language
 * code goes through the shared map (`br` is Brazilian Portuguese, not Breton,
 * and `gr` is Greek); the app sends the BCP-47 locale, which passes as it is.
 */
export function intlLanguage(lang: string | undefined): string | undefined {
  if (!lang) return undefined;
  return SUPPORTED_LANGUAGE_CODES.includes(lang) ? getIntlLanguage(lang) : lang;
}
