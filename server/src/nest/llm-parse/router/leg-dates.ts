/**
 * The date of each flight leg, read from the document beside the leg's own flight number.
 *
 * A small local model reads clock times, airports and flight numbers well, but it often
 * gives every leg of a round trip one date (#3327: both legs of a 5/04 to 5/07 trip came
 * back as May 7), and a numeric date like 5/04/2026 is May 4 in one country and April 5 in
 * another. The document prints the date next to each leg, so the router reads it there and
 * keeps the model's date only when it is one the document can mean.
 */
import { parseMeridiemClock } from '@trek/shared';

/** A date printed in the document: where it stands and the calendar days it can mean. */
interface PrintedDate {
  index: number;
  end: number;
  /** One ISO day, or two for a numeric date whose day and month could swap. */
  readings: string[];
}

const MONTHS: [RegExp, number][] = [
  [/^jan/i, 1],
  [/^feb/i, 2],
  [/^m(?:ar|är|aer)/i, 3],
  [/^apr/i, 4],
  [/^ma[iy]/i, 5],
  [/^jun/i, 6],
  [/^jul/i, 7],
  [/^aug/i, 8],
  [/^sep/i, 9],
  [/^o[ck]t/i, 10],
  [/^nov/i, 11],
  [/^de[cz]/i, 12],
];

const MONTH_WORD = String.raw`(?:jan|feb|m(?:ar|är|aer)|apr|ma[iy]|jun|jul|aug|sep|o[ck]t|nov|de[cz])[a-zä]*\.?`;
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const NUMERIC_DATE = /\b(\d{1,2})([./-])(\d{1,2})\2(\d{4})\b/g;
const MONTH_FIRST = new RegExp(String.raw`\b(${MONTH_WORD})[ \t]+(\d{1,2})(?:st|nd|rd|th)?,?[ \t]+(\d{4})\b`, 'gi');
const DAY_FIRST = new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\.?[ \t]+(${MONTH_WORD}),?[ \t]+(\d{4})\b`, 'gi');
const TWELVE_HOUR_CLOCK = /\b\d{1,2}:\d{2}[ \t]?[ap]\.?m\b/i;

const pad = (n: number) => String(n).padStart(2, '0');

/** The ISO day, or undefined for a day the month does not have. */
function isoDay(year: number, month: number, day: number): string | undefined {
  if (month < 1 || month > 12 || day < 1) return undefined;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 ? `${year}-${pad(month)}-${pad(day)}` : undefined;
}

function monthNumber(word: string): number {
  return MONTHS.find(([re]) => re.test(word))?.[1] ?? 0;
}

/**
 * Which way the document writes a numeric date with slashes or dashes. A date whose
 * first part passes 12 settles it as day first, one whose second part does as month
 * first. Without such a date, a 12-hour clock says month first (an American itinerary);
 * otherwise day first. A date with dots is always day first.
 */
function monthFirst(text: string): boolean {
  let dayFirstSeen = false;
  let monthFirstSeen = false;
  for (const [, a, sep, b] of text.matchAll(NUMERIC_DATE)) {
    if (sep === '.') continue;
    if (Number(a) > 12 && Number(b) <= 12) dayFirstSeen = true;
    if (Number(b) > 12 && Number(a) <= 12) monthFirstSeen = true;
  }
  if (dayFirstSeen !== monthFirstSeen) return monthFirstSeen;
  return TWELVE_HOUR_CLOCK.test(text);
}

/** Every full date the document prints (day, month and year), in document order. */
function printedDates(text: string): PrintedDate[] {
  const out: PrintedDate[] = [];
  // An ambiguous numeric date lists the document's own order first.
  const add = (index: number, length: number, readings: (string | undefined)[]) => {
    const days = [...new Set(readings.filter((r): r is string => !!r))];
    if (days.length) out.push({ index, end: index + length, readings: days });
  };
  for (const m of text.matchAll(ISO_DATE)) add(m.index, m[0].length, [isoDay(+m[1], +m[2], +m[3])]);
  const usOrder = monthFirst(text);
  for (const m of text.matchAll(NUMERIC_DATE)) {
    const [a, sep, b, year] = [+m[1], m[2], +m[3], +m[4]];
    if (sep === '.') add(m.index, m[0].length, [isoDay(year, b, a)]);
    else {
      const dayFirst = isoDay(year, b, a);
      const monthFirstDay = isoDay(year, a, b);
      add(m.index, m[0].length, usOrder ? [monthFirstDay, dayFirst] : [dayFirst, monthFirstDay]);
    }
  }
  for (const m of text.matchAll(MONTH_FIRST)) add(m.index, m[0].length, [isoDay(+m[3], monthNumber(m[1]), +m[2])]);
  for (const m of text.matchAll(DAY_FIRST)) add(m.index, m[0].length, [isoDay(+m[3], monthNumber(m[2]), +m[1])]);
  return out.sort((x, y) => x.index - y.index);
}

type Span = { index: number; end: number };

/** A printed date and how far it stands from the flight number. */
interface Nearby {
  date: PrintedDate;
  distance: number;
}

/** The printed dates right before and right after a flight number, inside the stretch of its leg. */
function datesAround(dates: PrintedDate[], anchor: Span, lo: number, hi: number) {
  let before: Nearby | undefined;
  let after: Nearby | undefined;
  for (const date of dates) {
    if (date.index >= lo && date.end <= anchor.index) before = { date, distance: anchor.index - date.end };
    if (!after && date.index >= anchor.end && date.end <= hi) after = { date, distance: date.index - anchor.end };
  }
  return { before, after };
}

type Around = { before?: Nearby; after?: Nearby };

/**
 * Which side of its flight number a leg's date stands on, decided once for the document:
 * an itinerary prints its legs alike, either under a date heading or with the date in the
 * lines that follow the number. Reading each leg's nearest date instead could take the
 * date of the leg above. Between two legs, the date that follows the first number and the
 * date that precedes the second say which: the nearer of the two belongs to its number.
 * Without a pair of legs to compare, or when the gaps disagree evenly, each leg takes its
 * nearest date.
 */
function pickSide(around: Around[]): (side: Around) => Nearby | undefined {
  let votes = 0;
  for (let k = 0; k + 1 < around.length; k++) {
    const after = around[k].after;
    const before = around[k + 1].before;
    if (after && before) votes += after.distance <= before.distance ? 1 : -1;
  }
  if (votes > 0) return (side) => side.after;
  if (votes < 0) return (side) => side.before;
  return ({ before, after }) => (before && (!after || before.distance < after.distance) ? before : after);
}

/**
 * The model's day, but only when it wrote one that cannot be misread: an ISO day, or a
 * date with a month name. A numeric 05/04/2026 it copied from the page is the ambiguity
 * this module settles, so it counts as no reading at all.
 */
function modelDay(raw: string): string | undefined {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return isoDay(+iso[1], +iso[2], +iso[3]);
  if (/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/.test(raw)) return undefined;
  const t = Date.parse(raw);
  if (Number.isNaN(t)) return undefined;
  const d = new Date(t);
  return isoDay(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** The clock the model wrote, as HH:MM, from an ISO value, a 12-hour clock or a bare 24-hour one. */
function modelClock(raw: string): string | undefined {
  const iso = /^\d{4}-\d{2}-\d{2}[T ](\d{2}:\d{2})/.exec(raw);
  const meridiem = /(?<![\d:])(\d{1,2}(?::\d{2})?[ \t]?[ap]\.?m\.?)/i.exec(raw)?.[1];
  const resolved = meridiem ? parseMeridiemClock(meridiem) : null;
  if (resolved) return resolved;
  if (iso) return iso[1];
  const bare = /\b(\d{1,2}):(\d{2})\b/.exec(raw);
  return bare && Number(bare[1]) < 24 ? `${pad(Number(bare[1]))}:${bare[2]}` : undefined;
}

/** Where each leg's flight number stands in the text, or undefined when it is not printed. */
export type LegAnchor = Span | undefined;

/**
 * Give every leg the date printed beside its flight number, keeping the model's own date
 * when the printed one can mean it. Returns the departure values to write, one per leg,
 * undefined where the leg keeps what the model wrote.
 */
export function legDepartureDates(text: string, departures: unknown[], anchors: LegAnchor[]): (string | undefined)[] {
  const dates = printedDates(text);
  const placed = anchors
    .map((anchor, leg) => ({ anchor, leg }))
    .filter((a): a is { anchor: Span; leg: number } => !!a.anchor)
    .sort((x, y) => x.anchor.index - y.anchor.index);
  const around = placed.map(({ anchor }, k) =>
    datesAround(
      dates,
      anchor,
      k > 0 ? placed[k - 1].anchor.end : 0,
      k + 1 < placed.length ? placed[k + 1].anchor.index : text.length,
    ),
  );
  const side = pickSide(around);
  const out: (string | undefined)[] = departures.map(() => undefined);
  placed.forEach(({ leg }, k) => {
    const printed = side(around[k])?.date;
    if (!printed) return;
    const value = departures[leg];
    const raw = typeof value === 'string' ? value.trim() : '';
    const day = modelDay(raw);
    if (day && printed.readings.includes(day)) return;
    const clock = raw ? modelClock(raw) : undefined;
    out[leg] = clock ? `${printed.readings[0]}T${clock}:00` : printed.readings[0];
  });
  return out;
}
