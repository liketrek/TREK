import type { CaptureHint } from '../memories/photo-capture-backfill.service';
import type { JourneyPhotoCaptureFields } from '@trek/shared';

/** The earliest capture time taken at its word; a phone clock reset to 1970 is no capture time. */
const EARLIEST_CAPTURE_MS = Date.UTC(1900, 0, 1);
/** A day of slack for a camera clock a little ahead of the server's. */
const FUTURE_SLACK_MS = 24 * 60 * 60 * 1000;
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const DECIMAL = /^-?\d{1,3}(?:\.\d{1,12})?$/;

/** Whether the date and time an ISO stamp spells exist: Date.parse rolls 30 February over into March. */
function realWallClock(parts: number[]): boolean {
  const [year, month, day, hour, minute, second] = parts;
  const wall = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    wall.getUTCMonth() === month - 1 &&
    wall.getUTCDate() === day &&
    wall.getUTCHours() === hour &&
    wall.getUTCMinutes() === minute &&
    wall.getUTCSeconds() === second
  );
}

function instant(value: string | undefined, now: number): string | null {
  const m = value ? ISO_INSTANT.exec(value) : null;
  if (!value || !m || !realWallClock(m.slice(1, 7).map(Number))) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms < EARLIEST_CAPTURE_MS || ms > now + FUTURE_SLACK_MS) return null;
  return new Date(ms).toISOString();
}

function degrees(value: string | undefined, limit: number): number | null {
  if (!value || !DECIMAL.test(value)) return null;
  const n = Number(value);
  return Math.abs(n) <= limit ? n : null;
}

/**
 * The capture time and place a client sent beside one uploaded photo (#3120),
 * read as the backfill reads a file's own EXIF: an ISO instant between 1900 and
 * tomorrow, and a pair of coordinates inside the globe that is not 0,0. A field
 * that is anything else is dropped rather than refused, so a bad hint never
 * costs the photo its upload. Null when nothing usable is left.
 */
export function captureHintFrom(
  fields: JourneyPhotoCaptureFields | undefined,
  now: number = Date.now(),
): CaptureHint | null {
  if (!fields) return null;
  const takenAt = instant(fields.taken_at, now);
  const lat = degrees(fields.lat, 90);
  const lng = degrees(fields.lng, 180);
  const place = lat !== null && lng !== null && !(lat === 0 && lng === 0);
  if (!takenAt && !place) return null;
  return { takenAt, lat: place ? lat : null, lng: place ? lng : null };
}
