/**
 * Atlas badges. Every badge is a rule over Atlas data the user already has
 * (countries, regions, flights, years, wishes), so nothing is stored:
 * remove a mark and the badge goes with it, add a rule and every user is judged
 * by it at once. Server (profiles, assistant) and client (Passport) run this file.
 */

export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'aurora';

export type BadgeCategory = 'countries' | 'continents' | 'regions' | 'flights' | 'explorer' | 'collector';

export const BADGE_CATEGORIES: BadgeCategory[] = [
  'countries',
  'continents',
  'regions',
  'flights',
  'explorer',
  'collector',
];

export type BadgeMotif =
  | 'first'
  | 'countries'
  | 'continents'
  | 'seven'
  | 'region'
  | 'earth'
  | 'moon'
  | 'flights'
  | 'longhaul'
  | 'airports'
  | 'dateline'
  | 'equator'
  | 'hemispheres'
  | 'tropics'
  | 'polar'
  | 'streak'
  | 'burst'
  | 'wish'
  | 'islands';

export interface BadgeInput {
  /** Visited countries by ISO A2, with the year of the first visit where known. */
  countries: Array<{ code: string; year?: number | null }>;
  /** Continent of each visited country (Antarctica counted as its own). */
  continents: string[];
  /** Regions per country: how many are visited and how many count. */
  regions: Array<{ country: string; visited: number; total: number }>;
  flights: { count: number; km: number; longestKm: number; crossesDateline: boolean; airports?: number };
  /** Years in a row with a trip, as the Atlas stats report it. */
  streak: number;
  /** Wishes on the bucket list that were reached. */
  wishesReached: number;
}

export interface Badge {
  id: string;
  category: BadgeCategory;
  motif: BadgeMotif;
  tier: BadgeTier;
  /** Translation key of the title; params fill it. */
  titleKey: string;
  params?: Record<string, string | number>;
  /** Translation key saying how the badge is earned; shares params. */
  descKey: string;
  earned: boolean;
  current: number;
  target: number;
  /** Year the badge was reached, where the data says. */
  year?: number | null;
  /** The country that made it happen, where there is one (the n-th country, a region's country). */
  country?: string | null;
}

const EARTH_KM = 40075;
const MOON_KM = 384400;

const ARCTIC = new Set(['IS', 'NO', 'SE', 'FI', 'GL', 'SJ', 'RU', 'CA', 'FO']);
const SOUTHERN = new Set([
  'AU',
  'NZ',
  'ZA',
  'AR',
  'CL',
  'BR',
  'PE',
  'BO',
  'PY',
  'UY',
  'NA',
  'BW',
  'ZW',
  'MZ',
  'MG',
  'AO',
  'ZM',
  'MW',
  'TZ',
  'ID',
  'FJ',
  'PG',
  'MU',
  'LS',
  'SZ',
  'RE',
  'NC',
  'PF',
  'WS',
  'TO',
  'VU',
  'SB',
  'TL',
]);
/** Countries wholly or largely west of Greenwich, for the two hemispheres. */
const WESTERN = new Set([
  'US',
  'CA',
  'MX',
  'BR',
  'AR',
  'CL',
  'PE',
  'CO',
  'EC',
  'BO',
  'PY',
  'UY',
  'VE',
  'GY',
  'SR',
  'CR',
  'PA',
  'NI',
  'HN',
  'SV',
  'GT',
  'BZ',
  'CU',
  'JM',
  'HT',
  'DO',
  'PR',
  'BS',
  'BB',
  'TT',
  'IS',
  'PT',
  'IE',
  'MA',
  'SN',
  'GM',
  'GN',
  'SL',
  'LR',
  'CI',
  'ML',
  'MR',
  'CV',
  'GW',
  'GL',
]);
const TROPICS = new Set([
  'TH',
  'VN',
  'KH',
  'LA',
  'MY',
  'SG',
  'ID',
  'PH',
  'LK',
  'MV',
  'IN',
  'BR',
  'CO',
  'EC',
  'PE',
  'VE',
  'CR',
  'PA',
  'NI',
  'HN',
  'GT',
  'BZ',
  'CU',
  'JM',
  'DO',
  'HT',
  'BS',
  'KE',
  'TZ',
  'UG',
  'RW',
  'ET',
  'GH',
  'NG',
  'SN',
  'CM',
  'MG',
  'MU',
  'SC',
  'FJ',
  'PG',
  'SB',
  'VU',
  'WS',
  'TO',
  'BB',
  'TT',
  'MX',
  'AU',
  'BO',
]);
const ISLANDS = new Set([
  'IS',
  'IE',
  'GB',
  'MT',
  'CY',
  'JP',
  'PH',
  'ID',
  'LK',
  'MV',
  'MU',
  'SC',
  'MG',
  'NZ',
  'FJ',
  'CU',
  'JM',
  'BS',
  'BB',
  'TT',
  'DO',
  'HT',
  'TW',
  'SG',
  'BH',
  'CV',
  'ST',
  'KM',
  'WS',
  'TO',
  'VU',
  'SB',
  'PG',
  'TL',
  'BN',
  'NR',
]);

const TIERS: BadgeTier[] = ['bronze', 'silver', 'gold'];

function steps(values: number[]): Array<{ target: number; tier: BadgeTier }> {
  return values.map((target, i) => ({
    target,
    tier: i === values.length - 1 && values.length > 3 ? 'aurora' : (TIERS[Math.min(i, 2)] ?? 'gold'),
  }));
}

/** The countries in the order they were first reached (unknown years last, by code). */
function byFirstVisit(countries: BadgeInput['countries']): BadgeInput['countries'] {
  return [...countries].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.code.localeCompare(b.code));
}

function count(input: BadgeInput['countries'], set: Set<string>): number {
  return input.filter((c) => set.has(c.code)).length;
}

export function computeBadges(input: BadgeInput): Badge[] {
  const out: Badge[] = [];
  const ordered = byFirstVisit(input.countries);
  const n = ordered.length;
  const push = (b: Omit<Badge, 'earned' | 'current'> & { current: number }) => {
    out.push({ ...b, current: Math.min(b.current, b.target), earned: b.current >= b.target });
  };

  // ---- countries
  push({
    id: 'countries-1',
    category: 'countries',
    motif: 'first',
    tier: 'bronze',
    titleKey: 'atlas.badge.first',
    descKey: 'atlas.badge.firstDesc',
    current: n,
    target: 1,
    year: ordered[0]?.year ?? null,
    country: ordered[0]?.code ?? null,
  });
  for (const { target, tier } of steps([5, 10, 25, 50, 75, 100, 150])) {
    const nth = n >= target ? ordered[target - 1] : undefined;
    push({
      id: `countries-${target}`,
      category: 'countries',
      motif: 'countries',
      tier,
      titleKey: 'atlas.badge.countries',
      params: { count: target },
      descKey: 'atlas.badge.countriesDesc',
      current: n,
      target,
      year: nth?.year ?? null,
      country: nth?.code ?? null,
    });
  }

  // ---- continents
  const inhabited = new Set(input.continents.filter((c) => c !== 'Antarctica'));
  for (const { target, tier } of steps([2, 3, 4, 5])) {
    push({
      id: `continents-${target}`,
      category: 'continents',
      motif: 'continents',
      tier,
      titleKey: 'atlas.badge.continentsN',
      params: { count: target },
      descKey: 'atlas.badge.continentsNDesc',
      current: inhabited.size,
      target,
    });
  }
  push({
    id: 'continents-6',
    category: 'continents',
    motif: 'continents',
    tier: 'gold',
    titleKey: 'atlas.badge.continents',
    descKey: 'atlas.badge.continentsDesc',
    current: inhabited.size,
    target: 6,
  });
  const all = new Set(input.continents);
  push({
    id: 'continents-7',
    category: 'continents',
    motif: 'seven',
    tier: 'aurora',
    titleKey: 'atlas.badge.seven',
    descKey: 'atlas.badge.sevenDesc',
    current: all.size,
    target: 7,
  });

  // ---- regions: one badge per country with five regions or more, plus totals
  for (const r of input.regions) {
    if (r.total < 5) continue;
    const half = Math.ceil(r.total / 2);
    if (r.visited >= r.total) {
      push({
        id: `regions-all-${r.country}`,
        category: 'regions',
        motif: 'region',
        tier: 'aurora',
        titleKey: 'atlas.badge.regionsAll',
        params: { country: r.country },
        descKey: 'atlas.badge.regionsAllDesc',
        current: r.visited,
        target: r.total,
        country: r.country,
      });
    } else if (r.visited >= half) {
      push({
        id: `regions-half-${r.country}`,
        category: 'regions',
        motif: 'region',
        tier: 'silver',
        titleKey: 'atlas.badge.regionsHalf',
        params: { country: r.country },
        descKey: 'atlas.badge.regionsHalfDesc',
        current: r.visited,
        target: half,
        country: r.country,
      });
    }
  }
  const best = [...input.regions]
    .filter((r) => r.total >= 5 && r.visited < r.total)
    .sort((a, b) => b.visited / b.total - a.visited / a.total)[0];
  if (best) {
    push({
      id: `regions-next-${best.country}`,
      category: 'regions',
      motif: 'region',
      tier: 'aurora',
      titleKey: 'atlas.badge.regionsAll',
      params: { country: best.country },
      descKey: 'atlas.badge.regionsAllDesc',
      current: best.visited,
      target: best.total,
      country: best.country,
    });
  }
  const regionTotal = input.regions.reduce((s, r) => s + r.visited, 0);
  for (const { target, tier } of steps([10, 50, 100])) {
    push({
      id: `regions-${target}`,
      category: 'regions',
      motif: 'region',
      tier,
      titleKey: 'atlas.badge.regionsN',
      params: { count: target },
      descKey: 'atlas.badge.regionsNDesc',
      current: regionTotal,
      target,
    });
  }

  // ---- flights
  const f = input.flights;
  for (const { target, tier } of steps([1, 10, 50, 100])) {
    push({
      id: `flights-${target}`,
      category: 'flights',
      motif: 'flights',
      tier,
      titleKey: 'atlas.badge.flights',
      params: { count: target },
      descKey: 'atlas.badge.flightsDesc',
      current: f.count,
      target,
    });
  }
  push({
    id: 'flights-earth',
    category: 'flights',
    motif: 'earth',
    tier: 'gold',
    titleKey: 'atlas.badge.earth',
    descKey: 'atlas.badge.earthDesc',
    current: Math.round(f.km),
    target: EARTH_KM,
  });
  push({
    id: 'flights-earth-5',
    category: 'flights',
    motif: 'earth',
    tier: 'gold',
    titleKey: 'atlas.badge.earth5',
    descKey: 'atlas.badge.earth5Desc',
    current: Math.round(f.km),
    target: EARTH_KM * 5,
  });
  push({
    id: 'flights-moon',
    category: 'flights',
    motif: 'moon',
    tier: 'aurora',
    titleKey: 'atlas.badge.moon',
    descKey: 'atlas.badge.moonDesc',
    current: Math.round(f.km),
    target: MOON_KM,
  });
  push({
    id: 'flights-longhaul',
    category: 'flights',
    motif: 'longhaul',
    tier: 'bronze',
    titleKey: 'atlas.badge.longhaul',
    descKey: 'atlas.badge.longhaulDesc',
    current: Math.round(f.longestKm),
    target: 9000,
  });
  push({
    id: 'flights-ultra',
    category: 'flights',
    motif: 'longhaul',
    tier: 'gold',
    titleKey: 'atlas.badge.ultra',
    descKey: 'atlas.badge.ultraDesc',
    current: Math.round(f.longestKm),
    target: 13000,
  });
  for (const { target, tier } of steps([10, 25])) {
    push({
      id: `airports-${target}`,
      category: 'flights',
      motif: 'airports',
      tier,
      titleKey: 'atlas.badge.airports',
      params: { count: target },
      descKey: 'atlas.badge.airportsDesc',
      current: f.airports ?? 0,
      target,
    });
  }
  push({
    id: 'flights-dateline',
    category: 'flights',
    motif: 'dateline',
    tier: 'gold',
    titleKey: 'atlas.badge.dateline',
    descKey: 'atlas.badge.datelineDesc',
    current: f.crossesDateline ? 1 : 0,
    target: 1,
  });

  // ---- explorer
  const south = count(input.countries, SOUTHERN);
  push({
    id: 'equator',
    category: 'explorer',
    motif: 'equator',
    tier: 'silver',
    titleKey: 'atlas.badge.equator',
    descKey: 'atlas.badge.equatorDesc',
    current: south ? 1 : 0,
    target: 1,
  });
  const west = count(input.countries, WESTERN);
  const both = west > 0 && n - west > 0 ? 1 : 0;
  push({
    id: 'hemispheres',
    category: 'explorer',
    motif: 'hemispheres',
    tier: 'silver',
    titleKey: 'atlas.badge.hemispheres',
    descKey: 'atlas.badge.hemispheresDesc',
    current: both,
    target: 1,
  });
  push({
    id: 'tropics',
    category: 'explorer',
    motif: 'tropics',
    tier: 'bronze',
    titleKey: 'atlas.badge.tropics',
    descKey: 'atlas.badge.tropicsDesc',
    current: count(input.countries, TROPICS) ? 1 : 0,
    target: 1,
  });
  push({
    id: 'polar',
    category: 'explorer',
    motif: 'polar',
    tier: 'aurora',
    titleKey: 'atlas.badge.polar',
    descKey: 'atlas.badge.polarDesc',
    current: count(input.countries, ARCTIC) ? 1 : 0,
    target: 1,
  });
  const islands = count(input.countries, ISLANDS);
  for (const { target, tier } of steps([5, 10])) {
    push({
      id: `islands-${target}`,
      category: 'explorer',
      motif: 'islands',
      tier,
      titleKey: 'atlas.badge.islands',
      params: { count: target },
      descKey: 'atlas.badge.islandsDesc',
      current: islands,
      target,
    });
  }
  for (const { target, tier } of steps([3, 5, 10])) {
    push({
      id: `streak-${target}`,
      category: 'explorer',
      motif: 'streak',
      tier,
      titleKey: 'atlas.badge.streak',
      params: { count: target },
      descKey: 'atlas.badge.streakDesc',
      current: input.streak,
      target,
    });
  }
  const perYear = new Map<number, number>();
  for (const c of input.countries) if (typeof c.year === 'number') perYear.set(c.year, (perYear.get(c.year) ?? 0) + 1);
  const bestYear = [...perYear.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  for (const { target, tier } of steps([3, 5])) {
    const hit = !!bestYear && bestYear[1] >= target;
    push({
      id: `burst-${target}`,
      category: 'explorer',
      motif: 'burst',
      tier,
      titleKey: 'atlas.badge.burst',
      params: { count: target },
      descKey: 'atlas.badge.burstDesc',
      current: bestYear?.[1] ?? 0,
      target,
      year: hit ? bestYear[0] : null,
    });
  }

  // ---- collector
  for (const { target, tier } of steps([1, 5, 10])) {
    push({
      id: `wishes-${target}`,
      category: 'collector',
      motif: 'wish',
      tier,
      titleKey: 'atlas.badge.wishes',
      params: { count: target },
      descKey: 'atlas.badge.wishesDesc',
      current: input.wishesReached,
      target,
    });
  }

  return out;
}

/** Whether a great-circle leg between two longitudes crosses the antimeridian. */
export function crossesDateline(lng1: number, lng2: number): boolean {
  return Math.abs(lng2 - lng1) > 180;
}
