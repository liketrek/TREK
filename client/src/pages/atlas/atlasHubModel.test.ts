// FE-ATLAS2-PAINT-201 to FE-ATLAS2-PAINT-222: what the Atlas hub derives from its
// data for both shells (continents, figures, wishes, badges, medals).
import type { Badge } from '@trek/shared';
import { Briefcase, Building2, CalendarDays, Flame, Map as MapIcon, MapPin, Plane } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildAtlasData, buildBucketItem } from '../../../tests/helpers/atlas';
import {
  badgeHolders,
  badgeLadder,
  continentCounts,
  formatNum,
  medalLabel,
  overviewFigures,
  splitWishes,
  visitedOn,
  whenLabeller,
  wishCountry,
  WORLD_COUNTRIES,
} from './atlasHubModel';

const echoT = (key: string, params?: Record<string, string | number>): string =>
  params ? `${key}:${Object.values(params).join(',')}` : key;

function badge(over: Partial<Badge> = {}): Badge {
  return {
    id: 'countries-5',
    category: 'countries',
    motif: 'countries',
    tier: 'bronze',
    titleKey: 'badge.title',
    descKey: 'badge.desc',
    earned: false,
    current: 0,
    target: 5,
    ...over,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('continentCounts', () => {
  it('FE-ATLAS2-PAINT-201: lists the six inhabited continents with zero before any data', () => {
    expect(continentCounts(null)).toEqual([
      { name: 'Europe', key: 'atlas.europe', n: 0 },
      { name: 'Asia', key: 'atlas.asia', n: 0 },
      { name: 'North America', key: 'atlas.northAmerica', n: 0 },
      { name: 'South America', key: 'atlas.southAmerica', n: 0 },
      { name: 'Africa', key: 'atlas.africa', n: 0 },
      { name: 'Oceania', key: 'atlas.oceania', n: 0 },
    ]);
  });

  it('FE-ATLAS2-PAINT-202: takes the counts from the data and adds Antarctica once it has a country', () => {
    const without = continentCounts(buildAtlasData({ continents: { Europe: 4, Asia: 2 } }));
    expect(without.map((c) => c.n)).toEqual([4, 2, 0, 0, 0, 0]);
    const withIce = continentCounts(buildAtlasData({ continents: { Antarctica: 1 } }));
    expect(withIce).toHaveLength(7);
    expect(withIce[6]).toEqual({ name: 'Antarctica', key: 'atlas.antarctica', n: 1 });
  });

  it('FE-ATLAS2-PAINT-203: counts the world share against the 195 sovereign states', () => {
    expect(WORLD_COUNTRIES).toBe(195);
  });

  it('FE-ATLAS2-PAINT-204: data without any continents counts every continent as zero', () => {
    expect(continentCounts(buildAtlasData({ continents: undefined })).every((c) => c.n === 0)).toBe(true);
  });
});

describe('overviewFigures', () => {
  it('FE-ATLAS2-PAINT-205: gives each figure its icon, value and counted label', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 15, 12));
    const figures = overviewFigures(echoT, 12, buildAtlasData());
    expect(figures.map((f) => f.Icon)).toEqual([MapIcon, Briefcase, MapPin, Building2, CalendarDays, Flame, Plane]);
    expect(figures.map((f) => f.value)).toEqual([12, 3, 10, 3, 14, 2, 1]);
    expect(figures.map((f) => f.label)).toEqual([
      'atlas.regions:12',
      'atlas.trips:3',
      'atlas.places:10',
      'atlas.cities:3',
      'atlas.days:14',
      'atlas.yearsInRow:2',
      'atlas.tripsIn:1 2026',
    ]);
  });

  it('FE-ATLAS2-PAINT-206: shows zeros before the data has loaded and for figures an older server leaves out', () => {
    expect(overviewFigures(echoT, 0, null).map((f) => f.value)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    const partial = buildAtlasData({
      stats: { totalTrips: 2, totalPlaces: 1, totalCountries: 1, totalDays: 3 },
      streak: undefined,
      tripsThisYear: undefined,
    });
    expect(overviewFigures(echoT, 1, partial).map((f) => f.value)).toEqual([1, 2, 1, 0, 3, 0, 0]);
  });
});

describe('formatNum', () => {
  it('FE-ATLAS2-PAINT-207: rounds ten thousand and more to thousands', () => {
    expect(formatNum(12400)).toBe('12k');
    expect(formatNum(10000)).toBe('10k');
    expect(formatNum(15600)).toBe('16k');
  });

  it('FE-ATLAS2-PAINT-208: writes smaller numbers in the reader grouping', () => {
    expect(formatNum(42)).toBe('42');
    expect(formatNum(9999)).toBe((9999).toLocaleString());
  });
});

describe('wishCountry', () => {
  it('FE-ATLAS2-PAINT-209: reads a two-letter code as the flag code, upper case', () => {
    expect(wishCountry('de')).toBe('DE');
    expect(wishCountry('JP')).toBe('JP');
  });

  it('FE-ATLAS2-PAINT-210: maps a three-letter code to its two-letter one', () => {
    expect(wishCountry('DEU')).toBe('DE');
    expect(wishCountry('jpn')).toBe('JP');
  });

  it('FE-ATLAS2-PAINT-211: has no flag for a missing or unknown code', () => {
    expect(wishCountry(null)).toBeNull();
    expect(wishCountry(undefined)).toBeNull();
    expect(wishCountry('')).toBeNull();
    expect(wishCountry('ZZZ')).toBeNull();
  });
});

describe('whenLabeller', () => {
  const when = whenLabeller('en');

  it('FE-ATLAS2-PAINT-212: says a month with its year, a year alone as the year', () => {
    expect(when('2027-04-10')).toBe('Apr 2027');
    expect(when('2027-12')).toBe('Dec 2027');
    expect(when('2027')).toBe('2027');
  });

  it('FE-ATLAS2-PAINT-213: has no label for no date or one it cannot read', () => {
    expect(when(null)).toBeNull();
    expect(when(undefined)).toBeNull();
    expect(when('')).toBeNull();
    expect(when('soon')).toBeNull();
  });

  it('FE-ATLAS2-PAINT-214: speaks the reader language', () => {
    expect(whenLabeller('de')('2027-03')).toBe(
      new Date(2027, 2).toLocaleString('de', { month: 'short', year: 'numeric' })
    );
  });
});

describe('visitedOn', () => {
  it('FE-ATLAS2-PAINT-215: says the day a wish came true, also from a SQLite timestamp', () => {
    expect(visitedOn(buildBucketItem({ visited_at: '2025-03-04 12:00:00' }), 'en')).toBe('Mar 4, 2025');
    expect(visitedOn(buildBucketItem({ visited_at: '2025-03-04T12:00:00' }), 'en')).toBe('Mar 4, 2025');
  });

  it('FE-ATLAS2-PAINT-216: has nothing to say for an open wish', () => {
    expect(visitedOn(buildBucketItem({ visited_at: null }), 'en')).toBeNull();
    expect(visitedOn(buildBucketItem(), 'en')).toBeNull();
  });
});

describe('splitWishes', () => {
  it('FE-ATLAS2-PAINT-217: sorts open wishes soonest first, reached ones latest first, and counts their countries', () => {
    const items = [
      buildBucketItem({ id: 1, country_code: 'JP', target_date: null }),
      buildBucketItem({ id: 2, country_code: 'JPN', target_date: '2027-05' }),
      buildBucketItem({ id: 3, country_code: 'fr', target_date: '2026-12' }),
      buildBucketItem({ id: 4, country_code: 'IT', visited_at: '2024-01-02 10:00:00' }),
      buildBucketItem({ id: 5, country_code: null, visited_at: '2025-06-01 10:00:00' }),
      buildBucketItem({ id: 6, country_code: 'ZZZ' }),
    ];
    const split = splitWishes(items);
    expect(split.open.map((i) => i.id)).toEqual([3, 2, 1, 6]);
    expect(split.reached.map((i) => i.id)).toEqual([5, 4]);
    // JP and JPN are one country; no code and an unknown code are none.
    expect(split.countries).toBe(3);
    expect(split.nextDated?.id).toBe(3);
  });

  it('FE-ATLAS2-PAINT-218: has no next date when no open wish carries one', () => {
    const split = splitWishes([buildBucketItem({ id: 1 }), buildBucketItem({ id: 2, visited_at: '2025-01-01' })]);
    expect(split.nextDated).toBeNull();
    expect(splitWishes([])).toEqual({ open: [], reached: [], countries: 0, nextDated: null });
  });
});

describe('badges', () => {
  it('FE-ATLAS2-PAINT-219: a badge ladder holds the stages of its own series, smallest first', () => {
    const b5 = badge({ id: 'c5', target: 5 });
    const b25 = badge({ id: 'c25', target: 25 });
    const b10 = badge({ id: 'c10', target: 10 });
    const other = badge({ id: 'cont3', category: 'continents', motif: 'continents', target: 3 });
    const sameCategoryOtherMotif = badge({ id: 'first', motif: 'first', target: 1 });
    expect(badgeLadder([b25, other, b5, sameCategoryOtherMotif, b10], b10).map((b) => b.id)).toEqual([
      'c5',
      'c10',
      'c25',
    ]);
  });

  it('FE-ATLAS2-PAINT-220: region badges stand alone, without a ladder', () => {
    const r1 = badge({ id: 'r1', category: 'regions', motif: 'region', target: 3 });
    const r2 = badge({ id: 'r2', category: 'regions', motif: 'region', target: 5 });
    expect(badgeLadder([r1, r2], r1)).toEqual([]);
  });

  it('FE-ATLAS2-PAINT-221: counts the travellers holding a badge, the reader included', () => {
    const b = badge({ id: 'c5' });
    const people = [{ badges: [{ id: 'c5' }, { id: 'x' }] }, { badges: [] }, { badges: [{ id: 'c5' }] }];
    expect(badgeHolders(people, b)).toEqual({ holders: 2, of: 4 });
    expect(badgeHolders(people, { ...b, earned: true })).toEqual({ holders: 3, of: 4 });
    expect(badgeHolders([], { ...b, earned: true })).toEqual({ holders: 1, of: 1 });
    expect(badgeHolders(null, b)).toBeNull();
  });

  it('FE-ATLAS2-PAINT-222: puts the right number under each medal', () => {
    for (const motif of [
      'countries',
      'continents',
      'flights',
      'airports',
      'streak',
      'burst',
      'wish',
      'islands',
    ] as const) {
      expect(medalLabel({ motif, target: 25, current: 7 })).toBe('25');
    }
    expect(medalLabel({ motif: 'region', target: 5, current: 3 })).toBe('3/5');
    expect(medalLabel({ motif: 'earth', target: 40075 * 5, current: 0 })).toBe('5×');
    expect(medalLabel({ motif: 'earth', target: 40075, current: 0 })).toBeUndefined();
    expect(medalLabel({ motif: 'first', target: 1, current: 1 })).toBeUndefined();
    expect(medalLabel({ motif: 'moon', target: 384400, current: 0 })).toBeUndefined();
  });
});
