import { computeBadges, crossesDateline, type BadgeInput } from './atlas-badges';

import { describe, expect, it } from 'vitest';

const base: BadgeInput = {
  countries: [],
  continents: [],
  regions: [],
  flights: { count: 0, km: 0, longestKm: 0, crossesDateline: false },
  streak: 0,
  wishesReached: 0,
};

const byId = (input: BadgeInput) => new Map(computeBadges(input).map((b) => [b.id, b]));

describe('atlas badges', () => {
  it('counts countries up the steps with the year the step was reached', () => {
    const countries = Array.from({ length: 12 }, (_, i) => ({ code: `C${i}`, year: 2010 + i }));
    const b = byId({ ...base, countries });
    expect(b.get('countries-1')).toMatchObject({ earned: true, year: 2010, country: 'C0' });
    expect(b.get('countries-5')).toMatchObject({ earned: true, year: 2014, country: 'C4' });
    expect(b.get('countries-10')).toMatchObject({ earned: true, year: 2019 });
    expect(b.get('countries-25')).toMatchObject({ earned: false, current: 12, target: 25 });
  });

  it('needs six inhabited continents for the collector and Antarctica for all seven', () => {
    const six = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania'];
    expect(byId({ ...base, continents: six }).get('continents-6')?.earned).toBe(true);
    expect(byId({ ...base, continents: six }).get('continents-7')?.earned).toBe(false);
    expect(byId({ ...base, continents: [...six, 'Antarctica'] }).get('continents-7')?.earned).toBe(true);
  });

  it('gives a country badge for half and for all of its regions', () => {
    const half = byId({ ...base, regions: [{ country: 'US', visited: 26, total: 50 }] });
    expect(half.get('regions-half-US')?.earned).toBe(true);
    expect(half.get('regions-all-US')).toBeUndefined();
    expect(half.get('regions-next-US')).toMatchObject({ earned: false, current: 26, target: 50 });
    const all = byId({ ...base, regions: [{ country: 'US', visited: 50, total: 50 }] });
    expect(all.get('regions-all-US')?.earned).toBe(true);
    // A country with fewer than five regions never has one.
    expect(byId({ ...base, regions: [{ country: 'LU', visited: 3, total: 3 }] }).get('regions-all-LU')).toBeUndefined();
  });

  it('measures flights against the Earth and the Moon', () => {
    const b = byId({ ...base, flights: { count: 30, km: 50000, longestKm: 9500, crossesDateline: true } });
    expect(b.get('flights-earth')?.earned).toBe(true);
    expect(b.get('flights-moon')).toMatchObject({ earned: false, current: 50000 });
    expect(b.get('flights-10')?.earned).toBe(true);
    expect(b.get('flights-50')).toMatchObject({ earned: false, current: 30 });
    expect(b.get('flights-longhaul')?.earned).toBe(true);
    expect(b.get('flights-dateline')?.earned).toBe(true);
  });

  it('shows every goal from the start and earns the equator south of it', () => {
    const b = byId(base);
    for (const id of ['continents-7', 'flights-dateline', 'equator', 'polar']) {
      expect(b.get(id)).toMatchObject({ earned: false });
      expect(b.get(id)).not.toHaveProperty('secret');
    }
    const south = byId({ ...base, countries: [{ code: 'NZ' }] });
    expect(south.get('equator')?.earned).toBe(true);
  });

  it('finds three new countries in one year', () => {
    const countries = [2019, 2019, 2019, 2020].map((year, i) => ({ code: `X${i}`, year }));
    expect(byId({ ...base, countries }).get('burst-3')).toMatchObject({ earned: true, year: 2019 });
  });

  it('gives every badge a category and a way to earn it', () => {
    for (const b of computeBadges(base)) {
      expect(b.category).toBeTruthy();
      expect(b.descKey).toMatch(/^atlas\.badge\./);
    }
  });

  it('crosses the date line only across 180 degrees', () => {
    expect(crossesDateline(170, -170)).toBe(true);
    expect(crossesDateline(10, 120)).toBe(false);
  });
});
