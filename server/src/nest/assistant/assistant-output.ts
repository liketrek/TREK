import { redactForProvider } from './assistant-redact';
import { MAX_TOOL_OUTPUT_CHARS } from './assistant-tools.constants';
import { PROJECTIONS, refuseCoreOverlap } from './cards/registry';

/**
 * A tool's answer as the provider gets it: projected to what the model plans
 * with (the core's projections here, a package's from its cards), redacted
 * (assistant-redact.ts), and cut down until it fits. The client is shown the
 * same, so a stored or streamed answer never carries more than the model saw.
 */

type Json = unknown;

/** Longest string kept whole; a longer one keeps its start. */
const MAX_STRING_CHARS = 4_000;

function isRecord(value: Json): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pick(row: Json, keys: readonly string[]): Record<string, unknown> | null {
  if (!isRecord(row)) return null;
  const out: Record<string, unknown> = {};
  for (const key of keys) if (row[key] !== undefined) out[key] = row[key];
  return out;
}

function pickAll(rows: Json, keys: readonly string[]): Record<string, unknown>[] {
  return Array.isArray(rows) ? rows.map((row) => pick(row, keys)).filter((row) => row !== null) : [];
}

const ASSIGNMENT_KEYS = ['id', 'place_id', 'order_index', 'assignment_time', 'assignment_end_time', 'notes'] as const;
const PLACE_KEYS = ['name', 'address', 'lat', 'lng', 'category_id', 'place_time', 'end_time'] as const;

function projectDay(day: Json): Record<string, unknown> | null {
  if (!isRecord(day)) return null;
  return {
    ...pick(day, ['id', 'day_number', 'date', 'title']),
    assignments: (Array.isArray(day.assignments) ? day.assignments : [])
      .filter(isRecord)
      .map((assignment) => ({ ...pick(assignment, ASSIGNMENT_KEYS), place: pick(assignment.place, PLACE_KEYS) })),
    notes: pickAll(day.notes, ['id', 'text', 'time', 'icon']),
  };
}

/**
 * `get_trip_summary` as the model gets it: the plan (days with their places
 * and notes, stays, bookings, the packing and to-do lists), without the
 * members' contact details, the shared notes or the budget rows, which have
 * tools of their own.
 */
function projectTripSummary(summary: Json): Json {
  if (!isRecord(summary)) return summary;
  const members = isRecord(summary.members) ? summary.members : {};
  const people = [members.owner, ...(Array.isArray(members.collaborators) ? members.collaborators : [])];
  const packing = isRecord(summary.packing) ? summary.packing : {};
  return {
    trip: pick(summary.trip, ['id', 'title', 'description', 'start_date', 'end_date', 'currency']),
    members: pickAll(people, ['id', 'username']),
    days: (Array.isArray(summary.days) ? summary.days : []).map(projectDay).filter((day) => day !== null),
    accommodations: pickAll(summary.accommodations, [
      'id',
      'place_id',
      'start_day_id',
      'end_day_id',
      'check_in',
      'check_out',
    ]),
    reservations: pickAll(summary.reservations, [
      'id',
      'title',
      'type',
      'status',
      'reservation_time',
      'reservation_end_time',
      'location',
      'day_id',
      'end_day_id',
      'place_id',
      'assignment_id',
    ]),
    packing: pickAll(packing.items, ['id', 'name', 'category', 'checked', 'quantity', 'packed_quantity']),
    todos: pickAll(summary.todos, ['id', 'name', 'category', 'checked', 'due_date', 'priority', 'assigned_user_id']),
  };
}

/**
 * `suggest_atlas_countries` as the model gets it: each country with its
 * cities and the minutes spent in them, without when the user was last seen
 * in each city. The model offers countries to mark; a time per city would
 * hand the provider a dated trail of the user's whereabouts for nothing it
 * plans with.
 */
function projectAtlasSuggestions(value: Json): Json {
  if (!isRecord(value) || !Array.isArray(value.countries)) return value;
  return {
    ...value,
    countries: value.countries.map((country) =>
      isRecord(country) ? { ...country, cities: pickAll(country.cities, ['name', 'minutes']) } : country,
    ),
  };
}

/** What the model reads of a place in a list: no timestamps, map styling, provider keys or empty fields. */
const LISTED_PLACE_KEYS = [
  'id',
  'name',
  'description',
  'address',
  'lat',
  'lng',
  'category_id',
  'place_time',
  'end_time',
  'duration_minutes',
  'price',
  'currency',
  'reservation_status',
  'reservation_datetime',
  'notes',
  'website',
  'opening_hours',
  'google_place_id',
  'osm_id',
  'transport_mode',
  'stop_type',
  'country_code',
  'region_name',
  'rating_avg',
  'rating_count',
] as const;

function filled(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null;
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null && value !== ''));
}

function projectListedPlace(place: Json): Json {
  if (!isRecord(place)) return place;
  const category = isRecord(place.category) ? place.category.name : undefined;
  const tags = pickAll(place.tags, ['name']).map((tag) => tag.name);
  return {
    ...filled(pick(place, LISTED_PLACE_KEYS)),
    ...(typeof category === 'string' ? { category } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  };
}

/**
 * `list_places` as the model gets it: each place with what it plans and
 * checks with, and how many there are. Every column of every place filled
 * the answer so fast that a trip of a few dozen places was cut to its first
 * twenty, and the model could not see the rest.
 */
function projectPlaceList(value: Json): Json {
  if (!isRecord(value) || !Array.isArray(value.places)) return value;
  return { count: value.places.length, places: value.places.map(projectListedPlace) };
}

/** The core's projections; the packages' come from their cards (`project`), never for the same tool. */
const CORE_PROJECTIONS: Readonly<Record<string, (value: Json) => Json>> = {
  get_trip_summary: projectTripSummary,
  list_places: projectPlaceList,
  suggest_atlas_countries: projectAtlasSuggestions,
};
refuseCoreOverlap('project', Object.keys(CORE_PROJECTIONS));

function shrink(value: Json, cap: number, cut: { lists: boolean }): Json {
  if (typeof value === 'string' && value.length > MAX_STRING_CHARS) return `${value.slice(0, MAX_STRING_CHARS)}…`;
  if (Array.isArray(value)) {
    if (value.length > cap) cut.lists = true;
    return value.slice(0, cap).map((item) => shrink(item, cap, cut));
  }
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shrink(inner, cap, cut)]));
}

/** The longest array anywhere in the value. */
function longestList(value: Json): number {
  if (Array.isArray(value))
    return value.reduce<number>((longest, item) => Math.max(longest, longestList(item)), value.length);
  if (!isRecord(value)) return 0;
  return Object.values(value).reduce<number>((longest, inner) => Math.max(longest, longestList(inner)), 0);
}

/** The value with every list cut to `cap` entries and long strings to their start, marked as cut. */
function cutTo(value: Json, cap: number): Record<string, unknown> {
  const cut = { lists: false };
  const shrunk = shrink(value, cap, cut);
  const note = cut.lists
    ? { note: `Lists cut to their first ${cap} entries. Narrow the request (a search or a filter) to read the rest.` }
    : {};
  return isRecord(shrunk) ? { ...shrunk, truncated: true, ...note } : { items: shrunk, truncated: true, ...note };
}

/**
 * The value cut down until its JSON fits `maxChars`: long strings keep their
 * start, arrays as many first entries as fit, and the answer says it was cut
 * (`truncated: true`, and how far), so the model knows to narrow its question
 * rather than read a list as complete. Never a cut through the middle of the JSON.
 */
export function fitToSize(value: Json, maxChars = MAX_TOOL_OUTPUT_CHARS): Json {
  if (JSON.stringify(value).length <= maxChars) return value;
  let fitted: Record<string, unknown> | null = null;
  let low = 1;
  let high = Math.max(1, longestList(value));
  while (low <= high) {
    const cap = Math.floor((low + high) / 2);
    const candidate = cutTo(value, cap);
    if (JSON.stringify(candidate).length <= maxChars) {
      fitted = candidate;
      low = cap + 1;
    } else high = cap - 1;
  }
  return fitted ?? { truncated: true, note: 'The answer was too large. Ask for less at once.' };
}

/** A tool's answer as the provider and the client see it: projected, redacted and cut to size. */
export function toolOutputForProvider(toolName: string, value: Json, maxChars = MAX_TOOL_OUTPUT_CHARS): Json {
  const project = CORE_PROJECTIONS[toolName] ?? PROJECTIONS[toolName];
  return fitToSize(redactForProvider(project ? project(value) : value), maxChars);
}
