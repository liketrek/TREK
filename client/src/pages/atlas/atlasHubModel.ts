import { getIntlLanguage, type Badge } from '@trek/shared';
import {
  Briefcase,
  Building2,
  CalendarDays,
  Flame,
  Map as MapIcon,
  MapPin,
  Plane,
  type LucideIcon,
} from 'lucide-react';
import { A2_TO_A3, type AtlasData, type BucketItem } from './atlasModel';

/**
 * What the Atlas hub derives from its data, once for both shells: the desktop
 * tabs and the phone sheet render this, each in its own markup.
 */

export const CONTINENTS: Array<[string, string]> = [
  ['Europe', 'atlas.europe'],
  ['Asia', 'atlas.asia'],
  ['North America', 'atlas.northAmerica'],
  ['South America', 'atlas.southAmerica'],
  ['Africa', 'atlas.africa'],
  ['Oceania', 'atlas.oceania'],
  ['Antarctica', 'atlas.antarctica'],
];

/** Sovereign states the world share is counted against. */
export const WORLD_COUNTRIES = 195;

/** The continents with how many countries each holds; Antarctica only once it has one. */
export function continentCounts(data: AtlasData | null): Array<{ name: string; key: string; n: number }> {
  return CONTINENTS.map(([name, key]) => ({ name, key, n: data?.continents?.[name] ?? 0 })).filter(
    (c) => c.name !== 'Antarctica' || c.n > 0
  );
}

/** The small figures under the headline of the hub's statistics, for both shells. */
export function overviewFigures(
  t: (key: string, params?: Record<string, string | number>) => string,
  regions: number,
  data: AtlasData | null
): Array<{ Icon: LucideIcon; value: number; label: string }> {
  const st = data?.stats;
  const n = (v: number | null | undefined) => v ?? 0;
  const trips = n(st?.totalTrips);
  const places = n(st?.totalPlaces);
  const cities = n(st?.totalCities);
  const days = n(st?.totalDays);
  const streak = n(data?.streak);
  const thisYear = n(data?.tripsThisYear);
  return [
    { Icon: MapIcon, value: regions, label: t('atlas.regions', { count: regions }) },
    { Icon: Briefcase, value: trips, label: t('atlas.trips', { count: trips }) },
    { Icon: MapPin, value: places, label: t('atlas.places', { count: places }) },
    { Icon: Building2, value: cities, label: t('atlas.cities', { count: cities }) },
    { Icon: CalendarDays, value: days, label: t('atlas.days', { count: days }) },
    { Icon: Flame, value: streak, label: t('atlas.yearsInRow', { count: streak }) },
    { Icon: Plane, value: thisYear, label: `${t('atlas.tripsIn', { count: thisYear })} ${new Date().getFullYear()}` },
  ];
}

/** 12400 as "12k", smaller numbers in the reader's grouping. */
export function formatNum(n: number): string {
  return n >= 10000 ? `${Math.round(n / 1000)}k` : n.toLocaleString();
}

/** The flag code of a wish: its country as ISO A2, also when it was stored as A3. */
export function wishCountry(code: string | null | undefined): string | null {
  if (!code) return null;
  if (code.length === 2) return code.toUpperCase();
  return Object.entries(A2_TO_A3).find(([, a3]) => a3 === code.toUpperCase())?.[0] ?? null;
}

/** A label maker for target dates: "Apr 2027" for a month, "2027" for a year alone. */
export function whenLabeller(language: string): (date: string | null | undefined) => string | null {
  const lang = getIntlLanguage(language);
  return (date) => {
    if (!date) return null;
    const m = /^(\d{4})(?:-(\d{2}))?/.exec(date);
    if (!m) return null;
    if (!m[2]) return m[1] ?? null;
    return new Date(Number(m[1]), Number(m[2]) - 1).toLocaleString(lang, { month: 'short', year: 'numeric' });
  };
}

/** The day a wish came true, in the reader's language. */
export function visitedOn(item: BucketItem, language: string): string | null {
  if (!item.visited_at) return null;
  return new Date(item.visited_at.replace(' ', 'T')).toLocaleDateString(getIntlLanguage(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** The wishes split for the hub: still open (soonest first), reached (latest first), and the headline figures. */
export function splitWishes(items: BucketItem[]) {
  const open = items
    .filter((i) => !i.visited_at)
    .sort((x, y) => (x.target_date ?? '9999').localeCompare(y.target_date ?? '9999'));
  const reached = items
    .filter((i) => i.visited_at)
    .sort((x, y) => (y.visited_at ?? '').localeCompare(x.visited_at ?? ''));
  const countries = new Set(items.map((i) => wishCountry(i.country_code)).filter(Boolean)).size;
  const nextDated = open.find((i) => i.target_date) ?? null;
  return { open, reached, countries, nextDated };
}

/** The stages of the series a badge belongs to (5, 10, 25 countries ...), smallest first. */
export function badgeLadder(badges: Badge[], b: Badge): Badge[] {
  return badges
    .filter((x) => x.category === b.category && x.motif === b.motif && x.motif !== 'region')
    .sort((x, y) => x.target - y.target);
}

/** How many of the instance's travellers hold a badge, the reader included. */
export function badgeHolders(
  people: Array<{ badges: Array<{ id: string }> }> | null,
  b: Badge
): { holders: number; of: number } | null {
  if (!people) return null;
  return {
    holders: people.filter((p) => p.badges.some((x) => x.id === b.id)).length + (b.earned ? 1 : 0),
    of: people.length + 1,
  };
}

/** The number a stepped medal carries under its symbol (5, 10, 25 countries; 3/5 regions; five times round). */
export function medalLabel(b: Pick<Badge, 'motif' | 'target' | 'current'>): string | undefined {
  switch (b.motif) {
    case 'countries':
    case 'continents':
    case 'flights':
    case 'airports':
    case 'streak':
    case 'burst':
    case 'wish':
    case 'islands':
      return String(b.target);
    case 'region':
      return `${b.current}/${b.target}`;
    case 'earth':
      return b.target > 40075 ? `${Math.round(b.target / 40075)}×` : undefined;
    default:
      return undefined;
  }
}
