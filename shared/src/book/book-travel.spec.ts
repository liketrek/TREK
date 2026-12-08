import { buildBook } from './auto/auto-book';
import { applyAutoTemplate } from './auto/auto-template-apply';
import type { AutoEntry } from './auto/auto-types';
import {
  bookBadgeValue,
  bookCountryMark,
  bookCountryName,
  bookDayText,
  bookEntryListItems,
  bookMapScopeOf,
  bookMapStopFor,
  bookTravelCountries,
  bookTravelMap,
  bookTravelSize,
  bookTravelStats,
  isStale,
  liveMetrics,
  refreshPatch,
  routeFor,
  type BookTravelContext,
} from './book-travel';
import {
  bookBadgeElementSchema,
  bookElementSchema,
  bookMapElementSchema,
  bookPageSetupSchema,
  type BookElement,
} from './book.schema';
import type { JourneyStats } from './journey-stats.schema';

import { describe, expect, it } from 'vitest';

/** The travel figures as elements, and keeping them in step with the journey. */

type Point = JourneyStats['points'][number];
const pt = (label: string, at: [number, number], country: string, tripId: number, entryId: number): Point => ({
  lat: at[0],
  lng: at[1],
  label,
  date: null,
  country,
  tripId,
  photoId: entryId === 1 ? 3 : null,
  entryId,
});

const stats: JourneyStats = {
  journeyId: 5,
  distance: 4_000_000,
  days: 21,
  steps: 6,
  photos: 40,
  places: 12,
  furthest: 3_000_000,
  countries: [
    { code: 'IS', name: 'Iceland', places: 2, firstVisit: '2026-06-02' },
    { code: 'PT', name: 'Portugal', places: 2, firstVisit: '2026-09-04' },
  ],
  points: [
    pt('Reykjavík', [64.14, -21.94], 'IS', 11, 1),
    pt('Akureyri', [65.68, -18.12], 'IS', 11, 2),
    pt('Lisboa', [38.72, -9.14], 'PT', 22, 3),
  ],
  trips: [],
  excluded: [],
  start: '2026-06-02',
  end: '2026-09-12',
};

const entry: AutoEntry = {
  id: 2,
  title: 'North',
  story: null,
  location: 'Akureyri',
  date: '2026-06-06',
  photos: [],
  lat: 65.68,
  lng: -18.12,
  country: 'IS',
  dayNumber: 5,
  dayCount: 21,
  pros: ['Whales'],
  cons: ['Rain', 'Wind'],
};

const ctx: BookTravelContext = {
  locale: 'en',
  stats,
  path: [
    [
      [64.1, -21.9],
      [65.6, -18.1],
    ],
  ],
  entries: [entry],
  labels: {
    day: 'DAY',
    stations: 'Stations',
    summary: 'Summary',
    countries: 'Countries',
    distance: 'Distance',
    pros: 'Pros',
    cons: 'Cons',
  },
};

const frame = { x: 230, y: 20, w: 120, h: 90 };
const valid = (el: BookElement) => bookElementSchema.safeParse(el).success;

describe('book travel', () => {
  it('BOOKTRV-001: resolves every metric from the journey, countries as a count', () => {
    expect(liveMetrics(stats)).toEqual({
      distance: 4_000_000,
      days: 21,
      steps: 6,
      photos: 40,
      countries: 2,
      places: 12,
      furthest: 3_000_000,
    });
  });

  it('BOOKTRV-002: narrows a route to one trip and keeps the whole journey for null', () => {
    expect(routeFor(stats, null)).toHaveLength(3);
    expect(routeFor(stats, 11).map((p) => p.label)).toEqual(['Reykjavík', 'Akureyri']);
  });

  it('BOOKTRV-003: places a map of the journey and of a trip, drawn, within the caps and current at once', () => {
    const whole = bookTravelMap(ctx, stats, { id: 'mp-1', frame, scope: 'journey' });
    expect(valid(whole)).toBe(true);
    expect(whole.points).toHaveLength(3);
    expect(whole.path).toHaveLength(1);
    expect(whole.countries).toEqual(['IS', 'PT']);
    expect(whole).toMatchObject({ routeStyle: 'drawn', routeArc: 'bow', source: 'vector', tripId: null });
    const trip = bookTravelMap(ctx, stats, { id: 'mp-2', frame, scope: { tripId: 22 }, source: 'satellite' });
    expect(trip).toMatchObject({ tripId: 22, source: 'tiles', accent: '#ffffff', countries: ['PT'], path: [] });
    expect(trip.attribution).toMatch(/EOX/);
    const north = bookTravelMap(ctx, stats, { id: 'mp-3', frame, scope: { tripId: 11 } });
    expect(north.points.map((p) => p.label)).toEqual(['Reykjavík', 'Akureyri']);
    expect(north.points[0]?.photoId).toBe(3);
    for (const placed of [whole, trip, north]) expect(isStale(placed, stats)).toBe(false);
  });

  it('BOOKTRV-004: places figures and country outlines named in the book language', () => {
    const figures = bookTravelStats(stats, { id: 'st-1', frame, metrics: ['distance', 'days'] });
    expect(valid(figures)).toBe(true);
    expect(figures.values.days).toBe(21);
    const outlines = bookTravelCountries({ ...ctx, locale: 'de' }, { id: 'co-1', frame });
    expect(outlines.codes).toEqual(['IS', 'PT']);
    expect(outlines.names).toEqual(['Island', 'Portugal']);
    expect(bookCountryName('is', 'en', stats)).toBe('Iceland');
  });

  it('BOOKTRV-005: resolves the small marks from an entry or the journey, and nothing it cannot say', () => {
    expect(bookBadgeValue(ctx, 'day', entry)).toEqual({ text: 'DAY 5', sub: '', code: null });
    expect(bookBadgeValue(ctx, 'date', entry)).toEqual({ text: '6', sub: 'JUNE', code: null });
    expect(bookBadgeValue(ctx, 'flag', entry)).toEqual({ text: '', sub: 'Iceland', code: 'IS' });
    expect(bookBadgeValue(ctx, 'coords', entry)?.sub).toBe('Akureyri');
    expect(bookBadgeValue(ctx, 'distance', null)).toEqual({ text: '4,000 km', sub: 'Distance', code: null });
    expect(bookBadgeValue(ctx, 'mood', entry)).toBeNull();
    expect(bookBadgeValue({ ...ctx, stats: null }, 'distance', null)).toBeNull();
  });

  it('BOOKTRV-006: lists an entry pros first, and sizes a list by its longer column', () => {
    expect(bookEntryListItems(entry)).toEqual([
      { text: 'Whales', tone: 'pro' },
      { text: 'Rain', tone: 'con' },
      { text: 'Wind', tone: 'con' },
    ]);
    const page = bookPageSetupSchema.parse({});
    expect(bookTravelSize('list', page, { rows: 2 }).h).toBeGreaterThan(bookTravelSize('list', page, { rows: 1 }).h);
    expect(bookTravelSize('badge', page, { variant: 'coords' }).w).toBeCloseTo(210 * 0.36, 5);
  });

  it('BOOKTRV-007: marks figures stale only when what they show moved, and refreshes them', () => {
    const figures = bookTravelStats(stats, { id: 'st-1', frame, metrics: ['days'] });
    expect(isStale(figures, stats)).toBe(false);
    expect(isStale(figures, { ...stats, photos: 41 })).toBe(false);
    const later = { ...stats, days: 22 };
    expect(isStale(figures, later)).toBe(true);
    expect(refreshPatch(figures, later)).toMatchObject({ stale: false, values: { days: 22 } });
    const map = bookTravelMap(ctx, stats, { id: 'mp-1', frame, scope: { tripId: 11 } });
    const moved = { ...stats, points: stats.points.map((p, i) => (i === 1 ? { ...p, photoId: 9 } : p)) };
    expect(isStale(map, moved)).toBe(true);
    expect(refreshPatch(map, moved)).toMatchObject({ countries: ['IS'] });
    expect(isStale(figures, null)).toBe(false);
  });

  it('BOOKTRV-008: puts the day number where the label says, and after a label that does not say', () => {
    expect(bookDayText('DAY {day}', 5)).toBe('DAY 5');
    expect(bookDayText('{day}日目', 3)).toBe('3日目');
    expect(bookDayText('第{day}天', 12)).toBe('第12天');
    expect(bookDayText('DAY', 5)).toBe('DAY 5');
    const japanese: BookTravelContext = { ...ctx, labels: { ...ctx.labels, day: '{day}日目' } };
    expect(bookBadgeValue(japanese, 'day', entry)).toEqual({ text: '5日目', sub: '', code: null });
    expect(bookBadgeValue(japanese, 'day', null)?.text).toBe('1日目');
    // The auto layout's chip at the foot of an entry says it the same way.
    const doc = buildBook({
      locale: 'ja',
      title: 'North',
      subtitle: null,
      coverPhotoId: null,
      entries: [{ ...entry, story: 'Whales off the harbour.' }],
      page: bookPageSetupSchema.parse({}),
      stats,
      stationsLabel: 'Stations',
      dayLabel: '{day}日目',
      summaryLabel: 'Summary',
      countriesLabel: 'Countries',
      templates: [],
    });
    const elements = doc.spreads.flatMap((s) => s.elements);
    const days = elements.flatMap((e) => (e.kind === 'badge' && e.variant === 'day' ? [e.text] : []));
    expect(days).toEqual(['5日目']);
  });

  it('BOOKTRV-009: names the country as the words of a country mark and beside the flag of a flag mark', () => {
    expect(bookBadgeValue(ctx, 'country', entry)).toEqual({ text: 'Iceland', sub: '', code: 'IS' });
    expect(bookBadgeValue({ ...ctx, locale: 'de' }, 'country', null)).toEqual({ text: 'Island', sub: '', code: 'IS' });
    expect(bookBadgeValue(ctx, 'flag', null)).toEqual({ text: '', sub: 'Iceland', code: 'IS' });
    expect(bookBadgeValue({ ...ctx, stats: null }, 'country', null)).toBeNull();
    expect(bookCountryMark('country', 'PT', 'Portugal')).toEqual({ text: 'Portugal', sub: '', code: 'PT' });
    expect(bookCountryMark('flag', 'PT', 'Portugal')).toEqual({ text: '', sub: 'Portugal', code: 'PT' });
  });

  it('BOOKTRV-010: fills the day and country marks of a template by the same rules, a flag where it was drawn', () => {
    const frame = { x: 0.1, y: 0.1, w: 0.2, h: 0.05 };
    const mark = (variant: 'day' | 'country' | 'flag', text: string, sub: string) =>
      bookBadgeElementSchema.parse({ id: variant, kind: 'badge', variant, text, sub, frame });
    // Flags set the auto layout's way (the name as its words, or no words yet) and one placed from the panel.
    const template = {
      id: 'marks',
      background: null,
      elements: [
        mark('day', 'DAY 1', ''),
        mark('country', 'FRANCE', 'Paris'),
        mark('flag', 'FRANCE', ''),
        mark('flag', '', ''),
        mark('flag', '', 'France'),
      ],
    };
    const fill = {
      page: bookPageSetupSchema.parse({}),
      locale: 'en',
      stats,
      dayLabel: '{day}日目',
      newId: (p: string) => p,
    };
    expect(applyAutoTemplate(template, entry, fill).elements).toMatchObject([
      { variant: 'day', text: '5日目' },
      { variant: 'country', text: 'Iceland', sub: '', code: 'IS' },
      { variant: 'flag', text: 'ICELAND', sub: '', code: 'IS' },
      { variant: 'flag', text: 'ICELAND', sub: '', code: 'IS' },
      { variant: 'flag', text: '', sub: 'Iceland', code: 'IS' },
    ]);
  });
});

/*
 * What a map is of (revision 12): a country, a day, a stop, and the maps saved
 * before the scope was written down, which must never be widened to the whole
 * journey by bringing them up to date.
 */
describe('the scope of a map', () => {
  const asMap = (el: Record<string, unknown>) => bookMapElementSchema.parse({ id: 'm', kind: 'map', frame, ...el });
  const point = (p: Point) => ({ lat: p.lat, lng: p.lng, label: p.label, photoId: p.photoId });
  const [reykjavik, akureyri, lisboa] = stats.points as [Point, Point, Point];
  const dated: JourneyStats = {
    ...stats,
    points: stats.points.map((p, i) => ({
      ...p,
      date: ['2026-06-02', '2026-06-06T09:00:00Z', '2026-09-04'][i] ?? null,
    })),
  };
  /** A country map as book-travel-looks placed one before revision 12: tripId null, its own stops, no track. */
  const oldCountryMap = asMap({
    countries: ['IS'],
    points: [point(reykjavik), point(akureyri)],
    style: 'dark',
    clip: 'country',
    pinStyle: 'numbered',
  });
  /** The small map of an entry page as the auto layout placed one before revision 12. */
  const oldPlaceMap = asMap({
    countries: ['IS'],
    points: [{ ...point(akureyri), label: 'Akureyri', photoId: null }],
    showRoute: false,
    pinStyle: 'dot',
  });
  /** The auto layout's map of the whole journey before revision 12, placed while the journey was still in Iceland. */
  const oldJourneyMap = (points: ReturnType<typeof point>[]) =>
    asMap({ countries: ['IS'], points, path: [], style: 'minimal', pinStyle: 'photo', clip: 'rect', showRoute: true });

  it('BOOKTRV-011: narrows a route to a country, a day or a stop, and to nothing rather than to everything', () => {
    expect(routeFor(stats, { country: 'is' }).map((p) => p.label)).toEqual(['Reykjavík', 'Akureyri']);
    expect(routeFor(dated, { dayDate: '2026-06-06' }).map((p) => p.label)).toEqual(['Akureyri']);
    expect(routeFor(dated, { dayDate: '2026-06-06', tripId: 22 })).toEqual([]);
    expect(routeFor(stats, { country: 'DE' })).toEqual([]);
    expect(routeFor(stats, { stop: { entryId: 3, lat: 0, lng: 0 } }).map((p) => p.label)).toEqual(['Lisboa']);
    // No entry left with the id: found where it is, or not at all.
    expect(routeFor(stats, { stop: { entryId: 99, lat: 65.68, lng: -18.12 } }).map((p) => p.label)).toEqual([
      'Akureyri',
    ]);
    expect(routeFor(stats, { stop: { entryId: null, lat: 1, lng: 1 } })).toEqual([]);
    expect(routeFor(stats, {})).toHaveLength(3);
  });

  it('BOOKTRV-012: reads a map saved before revision 12 as what it holds, and a recorded track as the journey', () => {
    expect(bookMapScopeOf(oldCountryMap, stats)).toMatchObject({ country: 'IS', inferred: true });
    expect(bookMapScopeOf(oldPlaceMap, stats)).toMatchObject({
      stop: { entryId: null, lat: 65.68, lng: -18.12 },
      inferred: true,
    });
    const tracked = asMap({ countries: ['IS'], points: [point(reykjavik), point(akureyri)], path: [[[64, -21]]] });
    expect(bookMapScopeOf(tracked, stats)).toMatchObject({ country: null, stop: null, inferred: false });
    // A journey of one country: a map of it is the journey's.
    const oneCountry = { ...stats, countries: stats.countries.slice(0, 1) };
    expect(bookMapScopeOf(oldCountryMap, oneCountry)).toMatchObject({ country: null, inferred: false });
    // A map that says what it is of is read as it says, the nulls included.
    const said = asMap({ countries: ['IS'], points: [point(reykjavik)], stop: null, country: null, dayDate: null });
    expect(bookMapScopeOf(said, stats)).toMatchObject({ stop: null, country: null, inferred: false });
    expect(bookMapScopeOf(oldCountryMap, null).inferred).toBe(false);
  });

  it('BOOKTRV-013: never widens an old country map to the journey, and writes its country down', () => {
    expect(isStale(oldCountryMap, stats)).toBe(false);
    const more = { ...stats, points: [...stats.points, { ...akureyri, lat: 64.0, lng: -16.0, label: 'Vík' }] };
    expect(isStale(oldCountryMap, more)).toBe(true);
    const patch = refreshPatch(oldCountryMap, more);
    expect(patch).toMatchObject({ stale: false, country: 'IS', countries: ['IS'] });
    expect((patch as { points: { label: string }[] }).points.map((p) => p.label)).toEqual([
      'Reykjavík',
      'Akureyri',
      'Vík',
    ]);
  });

  it('BOOKTRV-014: keeps an old entry-page map on its stop, without going stale over a photograph it never showed', () => {
    // The live stop carries a photograph; the dot never did, so nothing is out of date.
    const withPhoto = { ...stats, points: stats.points.map((p) => ({ ...p, photoId: 5 })) };
    expect(isStale(oldPlaceMap, withPhoto)).toBe(false);
    expect(refreshPatch(oldPlaceMap, withPhoto)).toMatchObject({
      stop: { entryId: 2, lat: 65.68, lng: -18.12 },
      points: [{ lat: 65.68, lng: -18.12, photoId: null }],
    });
  });

  it('BOOKTRV-015: moves a map of a stop with its entry, and leaves it where it was once the stop is gone', () => {
    const map = bookTravelMap(ctx, stats, {
      id: 'mp-s',
      frame,
      scope: { stop: { entryId: 1, lat: 64.14, lng: -21.94 } },
    });
    expect(map).toMatchObject({ stop: { entryId: 1 }, countries: ['IS'], tripId: null, path: [] });
    expect(map.points).toEqual([{ lat: 64.14, lng: -21.94, label: 'Reykjavík', photoId: 3 }]);
    expect(isStale(map, stats)).toBe(false);
    const moved = { ...stats, points: stats.points.map((p) => (p.entryId === 1 ? { ...p, lat: 64.15 } : p)) };
    expect(isStale(map, moved)).toBe(true);
    expect(refreshPatch(map, moved)).toMatchObject({ stop: { entryId: 1, lat: 64.15 }, points: [{ lat: 64.15 }] });
    const gone = { ...stats, points: stats.points.filter((p) => p.entryId !== 1) };
    expect(isStale(map, gone)).toBe(false);
    expect(refreshPatch(map, gone)).toEqual({ stale: false, stop: map.stop });
    // A stop already gone when the map is placed is still a place of its own.
    const placed = bookTravelMap(ctx, gone, {
      id: 'mp-g',
      frame,
      scope: { stop: { entryId: 1, lat: 64.14, lng: -21.94 } },
    });
    expect(placed.points).toEqual([{ lat: 64.14, lng: -21.94, label: '', photoId: null }]);
  });

  it('BOOKTRV-016: places maps of a country and of a day, and keeps them so on refresh', () => {
    const iceland = bookTravelMap(ctx, stats, { id: 'mp-c', frame, scope: { country: 'is' } });
    expect(valid(iceland)).toBe(true);
    expect(iceland).toMatchObject({ country: 'IS', countries: ['IS'], tripId: null, path: [] });
    expect(iceland).toMatchObject({ stop: null, dayDate: null });
    expect(refreshPatch(iceland, stats)).toMatchObject({ countries: ['IS'] });
    expect(refreshPatch(iceland, stats)).not.toHaveProperty('country');
    const day = bookTravelMap(ctx, dated, { id: 'mp-d', frame, scope: { dayDate: '2026-06-06', tripId: 11 } });
    expect(day).toMatchObject({ dayDate: '2026-06-06', tripId: 11, countries: ['IS'] });
    expect(day.points.map((p) => p.label)).toEqual(['Akureyri']);
    expect(isStale(day, dated)).toBe(false);
    // A map of the whole journey or of a trip says so too, so it is never read as a map saved before revision 12.
    const whole = bookTravelMap(ctx, stats, { id: 'mp-w', frame, scope: 'journey' });
    expect(whole).toMatchObject({ stop: null, country: null, dayDate: null, tripId: null });
    for (const key of ['view', 'coastDetail']) expect(whole).not.toHaveProperty(key);
    expect(bookTravelMap(ctx, stats, { id: 'mp-t', frame, scope: { tripId: 11 } })).toMatchObject({
      tripId: 11,
      stop: null,
      country: null,
      dayDate: null,
    });
  });

  it('BOOKTRV-017: widens a map to the journey only when it is told it is of the journey', () => {
    // The Studio's scope choice sets every part, so an old country map picked as the whole journey becomes it.
    const told = { ...oldCountryMap, tripId: null, country: null, dayDate: null, stop: null };
    expect(refreshPatch(told, stats)).toMatchObject({ countries: ['IS', 'PT'] });
    expect((refreshPatch(told, stats) as { points: unknown[] }).points).toHaveLength(3);
    expect(routeFor(stats, null)).toContainEqual(lisboa);
  });

  it('BOOKTRV-019: keeps a new map of a one-country journey the journey once it reaches a second country', () => {
    const iceland = { ...stats, countries: stats.countries.slice(0, 1), points: stats.points.slice(0, 2) };
    const placed = bookTravelMap({ ...ctx, path: [] }, iceland, { id: 'mp-w', frame, scope: 'journey' });
    expect(placed.path).toEqual([]);
    // Read back from the store, as the next session gets it.
    const saved = bookMapElementSchema.parse(JSON.parse(JSON.stringify(placed)));
    expect(bookMapScopeOf(saved, stats)).toMatchObject({ country: null, stop: null, inferred: false });
    expect(isStale(saved, stats)).toBe(true);
    expect((refreshPatch(saved, stats) as { countries: string[] }).countries).toEqual(['IS', 'PT']);
    // One stop at first is no different.
    const first = { ...iceland, points: stats.points.slice(0, 1) };
    const single = bookTravelMap({ ...ctx, path: [] }, first, { id: 'mp-1', frame, scope: 'journey' });
    expect((refreshPatch(single, stats) as { points: unknown[] }).points).toHaveLength(3);
  });

  it('BOOKTRV-020: writes down a plain scope of an old map, and leaves an ambiguous one to be read', () => {
    // A trip map and a tracked journey map from before revision 12 settle as what they are.
    const oldTrip = asMap({ tripId: 11, countries: ['IS'], points: [point(reykjavik), point(akureyri)] });
    expect(refreshPatch(oldTrip, stats)).toMatchObject({ country: null, dayDate: null, stop: null });
    const tracked = asMap({
      countries: ['IS', 'PT'],
      points: [point(reykjavik), point(akureyri), point(lisboa)],
      path: [[[64, -21]]],
    });
    expect(refreshPatch(tracked, stats)).toMatchObject({ country: null, dayDate: null, stop: null });
    // An old country map is read as its country and says so from then on.
    expect(refreshPatch(oldCountryMap, stats)).toMatchObject({ country: 'IS', dayDate: null, stop: null });
    // Two stops in one country on a one-country journey could be the country's map or the journey's: not settled.
    const oneCountry = { ...stats, countries: stats.countries.slice(0, 1) };
    expect(refreshPatch(oldCountryMap, oneCountry)).not.toHaveProperty('country');
  });

  it('BOOKTRV-021: keeps an old map of the whole journey the journey once it grows past one stop or one country', () => {
    for (const held of [[point(reykjavik)], [point(reykjavik), point(akureyri)]]) {
      const old = oldJourneyMap(held);
      expect(bookMapScopeOf(old, stats)).toMatchObject({ country: null, stop: null, inferred: false });
      expect(isStale(old, stats)).toBe(true);
      const patch = refreshPatch(old, stats) as { countries: string[]; points: unknown[] };
      expect(patch).not.toHaveProperty('stop');
      expect(patch).not.toHaveProperty('country');
      expect(patch.countries).toEqual(['IS', 'PT']);
      expect(patch.points).toHaveLength(3);
    }
    // A country map in its box still reads as its country.
    const box = asMap({ countries: ['IS'], points: [point(reykjavik)], pinStyle: 'numbered', style: 'minimal' });
    expect(bookMapScopeOf(box, stats)).toMatchObject({ country: 'IS', inferred: true });
  });

  it('BOOKTRV-018: finds the stop of an entry on the route, else where the entry says, else none', () => {
    expect(bookMapStopFor(stats, [], 3)).toEqual({ entryId: 3, lat: 38.72, lng: -9.14 });
    expect(bookMapStopFor(null, [entry], 2)).toEqual({ entryId: 2, lat: 65.68, lng: -18.12 });
    expect(bookMapStopFor(stats, [{ ...entry, id: 9, lat: null, lng: null }], 9)).toBeNull();
  });
});
