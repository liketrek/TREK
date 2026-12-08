/**
 * The date of each flight leg, read from the document beside the leg itself.
 *
 * A small local model reads clock times, airports and flight numbers well, but it often
 * gives every leg of a round trip one date (#3327: both legs of a 5/04 to 5/07 trip came
 * back as May 7), and a numeric date like 5/04/2026 is May 4 in one country and April 5 in
 * another. The document prints the date next to each leg, so the router reads it there.
 *
 * The model's answer stays unless it fails. Mail headers, booking dates and itinerary
 * summaries print dates and flight numbers too, so a printed date only replaces the
 * model's day when the evidence is strong (the line that prints the leg's own departure
 * clock) or when the model's day cannot be right: missing, a numeric date it copied
 * unread, a day the document never prints, or one day shared with another leg.
 */
import { parseMeridiemClock } from '@trek/shared';

/** A date printed in the document: where it stands and the calendar days it can mean. */
interface PrintedDate {
  index: number;
  end: number;
  /** One ISO day, or two for a numeric date whose day and month could swap. */
  readings: string[];
}

/** A stretch of the text, such as a printed flight number. */
interface Span {
  index: number;
  end: number;
}

/** What the router knows of one leg: the departure the model wrote and where its number is printed. */
export interface LegInText {
  departure: unknown;
  mentions: Span[];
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
/** 5/04/2026, 04.05.2026, and the two-digit year forms 5/04/26 and 04.05.26. */
const NUMERIC_DATE = /\b(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})\b/g;
const MONTH_FIRST = new RegExp(String.raw`\b(${MONTH_WORD})[ \t]+(\d{1,2})(?:st|nd|rd|th)?,?[ \t]+(\d{4})\b`, 'gi');
const DAY_FIRST = new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\.?[ \t]+(${MONTH_WORD}),?[ \t]+(\d{4})\b`, 'gi');
/** "Mon, May 4 6:05 AM": a month name and a day with no year after them. */
const MONTH_FIRST_NO_YEAR = new RegExp(
  String.raw`\b(${MONTH_WORD})(?![a-zä])[ \t]+(\d{1,2})(?:st|nd|rd|th)?(?![\d:a-z])(?!,?[ \t]+\d{4})`,
  'gi',
);
/** "Mo., 4. Mai 06:05": a day and a month name with no year after them. */
const DAY_FIRST_NO_YEAR = new RegExp(
  String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\.?[ \t]+(${MONTH_WORD})(?![a-zä])(?![ \t,]*\d{4})`,
  'gi',
);
const TWELVE_HOUR_CLOCK = /\b\d{1,2}:\d{2}[ \t]?[ap]\.?m\b/i;
/** A printed clock, 24-hour or with its meridiem. */
const PRINTED_CLOCK = /(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])(?:[ \t]?([ap])\.?m\b)?/gi;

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

/** A booking's two-digit year is this century's. */
const fullYear = (year: string) => (year.length === 2 ? 2000 + Number(year) : Number(year));

/** A month name standing alone in prose ("you may 2 ...") is lower case; a printed date's is not. */
const capitalised = (word: string) => word[0] !== word[0].toLowerCase();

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

/**
 * Every date the document prints, in document order. A date without a year takes the
 * given one (the year of the model's answer, else of the first full date printed).
 */
function printedDates(text: string, yearHint: number | undefined): PrintedDate[] {
  const out: PrintedDate[] = [];
  // An ambiguous numeric date lists the document's own order first.
  const add = (index: number, length: number, readings: (string | undefined)[]) => {
    const days = [...new Set(readings.filter((r): r is string => !!r))];
    if (days.length) out.push({ index, end: index + length, readings: days });
  };
  for (const m of text.matchAll(ISO_DATE)) add(m.index, m[0].length, [isoDay(+m[1], +m[2], +m[3])]);
  const usOrder = monthFirst(text);
  for (const m of text.matchAll(NUMERIC_DATE)) {
    const [a, sep, b, year] = [+m[1], m[2], +m[3], fullYear(m[4])];
    if (sep === '.') add(m.index, m[0].length, [isoDay(year, b, a)]);
    else {
      const dayFirst = isoDay(year, b, a);
      const monthFirstDay = isoDay(year, a, b);
      add(m.index, m[0].length, usOrder ? [monthFirstDay, dayFirst] : [dayFirst, monthFirstDay]);
    }
  }
  for (const m of text.matchAll(MONTH_FIRST)) add(m.index, m[0].length, [isoDay(+m[3], monthNumber(m[1]), +m[2])]);
  for (const m of text.matchAll(DAY_FIRST)) add(m.index, m[0].length, [isoDay(+m[3], monthNumber(m[2]), +m[1])]);
  const year = yearHint ?? (out.length ? Number(out.sort((x, y) => x.index - y.index)[0].readings[0].slice(0, 4)) : 0);
  if (year) {
    for (const m of text.matchAll(MONTH_FIRST_NO_YEAR)) {
      if (capitalised(m[1])) add(m.index, m[0].length, [isoDay(year, monthNumber(m[1]), +m[2])]);
    }
    for (const m of text.matchAll(DAY_FIRST_NO_YEAR)) {
      if (capitalised(m[2])) add(m.index, m[0].length, [isoDay(year, monthNumber(m[2]), +m[1])]);
    }
  }
  // Two patterns can read one stretch; the first and longest reading of it stands.
  const sorted = out.sort((x, y) => x.index - y.index || y.end - x.end);
  return sorted.filter((date, i) => i === 0 || date.index >= sorted[i - 1].end);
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

/** The line index of every line start, for finding the line a position stands on. */
function lineStarts(text: string): number[] {
  const starts = [0];
  for (const m of text.matchAll(/\n/g)) starts.push(m.index + 1);
  return starts;
}

function lineAt(starts: number[], index: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The document read line by line: which dates stand on which line. */
class Lines {
  private readonly starts: number[];
  private readonly byLine = new Map<number, PrintedDate[]>();

  constructor(text: string, dates: PrintedDate[]) {
    this.starts = lineStarts(text);
    for (const date of dates) {
      const line = this.at(date.index);
      this.byLine.set(line, [...(this.byLine.get(line) ?? []), date]);
    }
  }

  at(index: number): number {
    return lineAt(this.starts, index);
  }

  count(): number {
    return this.starts.length;
  }

  dates(line: number): PrintedDate[] {
    return this.byLine.get(line) ?? [];
  }

  /** The date on the line nearest before a position, else the first after it. */
  dateBeside(index: number): PrintedDate | undefined {
    const dates = this.dates(this.at(index));
    return dates.filter((d) => d.end <= index).at(-1) ?? dates.find((d) => d.index >= index);
  }
}

/**
 * Strong evidence: the date on the line that prints the leg's own departure clock. Only
 * when every such line agrees, so a clock repeated beside another day proves nothing.
 */
function dateBesideClock(text: string, lines: Lines, clock: string | undefined): PrintedDate | undefined {
  if (!clock) return undefined;
  const found = new Map<string, PrintedDate>();
  for (const m of text.matchAll(PRINTED_CLOCK)) {
    let hour = Number(m[1]);
    if (m[3]) hour = (hour % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
    if (`${pad(hour)}:${m[2]}` !== clock) continue;
    const date = lines.dateBeside(m.index);
    if (date) found.set(date.readings[0], date);
  }
  return found.size === 1 ? [...found.values()][0] : undefined;
}

/** A leg's printed dates around its flight number: on its own line, the line above and the line below. */
interface Around {
  own?: PrintedDate;
  above?: PrintedDate;
  below?: PrintedDate;
}

/**
 * The dates around each leg's flight number. A line that also prints another leg's
 * number (an itinerary summary, a table row of the next leg) says nothing about this
 * leg, so a mention on such a line is skipped, and so is such a line next to it.
 */
function datesAroundLegs(lines: Lines, legs: LegInText[]): Around[] {
  const legLines = legs.map((leg) => leg.mentions.map((m) => lines.at(m.index)));
  const othersOn = (leg: number, line: number) => legLines.some((own, j) => j !== leg && own.includes(line));
  const usable = (leg: number, line: number) => line >= 0 && line < lines.count() && !othersOn(leg, line);
  return legs.map((leg, i) => {
    for (const mention of leg.mentions) {
      const line = lines.at(mention.index);
      if (othersOn(i, line)) continue;
      const around: Around = {
        own: lines.dateBeside(mention.index),
        above: usable(i, line - 1) ? lines.dates(line - 1).at(-1) : undefined,
        below: usable(i, line + 1) ? lines.dates(line + 1)[0] : undefined,
      };
      if (around.own ?? around.above ?? around.below) return around;
    }
    return {};
  });
}

/**
 * Weak evidence: the date on the flight number's own line, else the one on the line
 * above or below it. Which of the two is decided once for the document, since an
 * itinerary prints its legs alike: under a date heading, or with the date in the line
 * that follows the number. A leg with a date on one side only votes for that side.
 */
function weakDates(around: Around[]): (PrintedDate | undefined)[] {
  let votes = 0;
  for (const { own, above, below } of around) {
    if (!own && above && !below) votes++;
    if (!own && below && !above) votes--;
  }
  return around.map(({ own, above, below }) => {
    if (own) return own;
    if (votes > 0) return above;
    if (votes < 0) return below;
    return above && below ? undefined : (above ?? below);
  });
}

/**
 * The departure values to write, one per leg, undefined where the leg keeps what the
 * model wrote; see the module comment for when a printed date wins.
 */
export function legDepartureDates(text: string, legs: LegInText[]): (string | undefined)[] {
  const raws = legs.map(({ departure }) => (typeof departure === 'string' ? departure.trim() : ''));
  const modelDays = raws.map(modelDay);
  const yearHint = modelDays.find((day) => !!day)?.slice(0, 4);
  const dates = printedDates(text, yearHint ? Number(yearHint) : undefined);
  if (!dates.length) return legs.map(() => undefined);
  const lines = new Lines(text, dates);
  const printedDays = new Set(dates.flatMap((date) => date.readings));
  const clocks = raws.map((raw) => (raw ? modelClock(raw) : undefined));
  const weak = weakDates(datesAroundLegs(lines, legs));
  return legs.map((_, i) => {
    const strong = dateBesideClock(text, lines, clocks[i]);
    const printed = strong ?? weak[i];
    if (!printed) return undefined;
    const day = modelDays[i];
    if (day && printed.readings.includes(day)) return undefined;
    const modelFailed = !day || !printedDays.has(day) || modelDays.some((other, j) => j !== i && other === day);
    if (!strong && !modelFailed) return undefined;
    const clock = clocks[i];
    return clock ? `${printed.readings[0]}T${clock}:00` : printed.readings[0];
  });
}
