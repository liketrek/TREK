import {
  atlasFlightsResponseSchema,
  atlasPeopleResponseSchema,
  atlasTravellersRequestSchema,
} from './atlas-globe.schema';

import { describe, expect, it } from 'vitest';

describe('atlas globe contract', () => {
  it('asks for 1 to 200 travellers', () => {
    expect(atlasTravellersRequestSchema.safeParse({ ids: [1, 2] }).success).toBe(true);
    expect(atlasTravellersRequestSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(atlasTravellersRequestSchema.safeParse({ ids: Array.from({ length: 201 }, (_, i) => i + 1) }).success).toBe(
      false,
    );
  });

  it('describes the flights answer', () => {
    const airport = { code: 'LIS', name: 'Lisbon', lat: 38.77, lng: -9.13 };
    const flights = {
      routes: [
        { a: airport, b: { ...airport, code: null }, count: 2, km: 1500, firstDate: '2024-05-01', lastDate: null },
      ],
      airports: [{ ...airport, count: 2 }],
      totals: { flights: 2, km: 3000, airports: 2, longestKm: 1500 },
    };
    expect(atlasFlightsResponseSchema.safeParse(flights).success).toBe(true);
    expect(atlasFlightsResponseSchema.safeParse({ ...flights, totals: {} }).success).toBe(false);
  });

  it('describes the people answer', () => {
    const badge = { id: 'countries-5', motif: 'globe', tier: 'bronze', titleKey: 'atlas.badge.countries', target: 5 };
    const person = { id: 1, countries: 3, continents: 1, regions: 4, flightKm: 0, codes: ['PT'], badges: [badge] };
    expect(atlasPeopleResponseSchema.safeParse({ people: [person] }).success).toBe(true);
    expect(
      atlasPeopleResponseSchema.safeParse({ people: [{ ...person, badges: [{ ...badge, tier: 'platinum' }] }] })
        .success,
    ).toBe(false);
  });
});
