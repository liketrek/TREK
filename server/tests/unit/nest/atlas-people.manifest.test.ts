/**
 * AtlasPeopleService over a built globe manifest: the region totals of the
 * "x of n" badges come from the manifest's `counted` per country, read once and
 * kept. The rest covers the shapes the Atlas reads answer with: a status left
 * out counts as visited, a country without a first visit has no year, a flight
 * route over the antimeridian earns the date line, and the opt-out setting is
 * read in every spelling the settings store hands back.
 *
 * The manifest is read once per process, so this file is the one that sees it
 * built; atlas-people.no-manifest.test.ts sees it missing.
 */
import { Users } from '../../../src/db/entities/Users.entity';
import { AtlasFlightsService } from '../../../src/nest/atlas/atlas-flights.service';
import { AtlasPeopleService } from '../../../src/nest/atlas/atlas-people.service';
import { AtlasService } from '../../../src/nest/atlas/atlas.service';
import { SettingsService } from '../../../src/nest/settings/settings.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { getRepositoryToken } from '@mikro-orm/nestjs';

import fs from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let people: AtlasPeopleService;

const MANIFEST = JSON.stringify({ regions: { FR: { counted: 6 }, DE: { counted: 16 } } });
const realRead = fs.readFileSync.bind(fs);
const manifestReads = vi.fn();
vi.spyOn(fs, 'readFileSync').mockImplementation(((file: fs.PathOrFileDescriptor, options?: unknown) => {
  if (String(file).replace(/\\/g, '/').endsWith('assets/atlas-mesh/manifest.json')) {
    manifestReads();
    return MANIFEST;
  }
  return realRead(file, options as BufferEncoding);
}) as unknown as typeof fs.readFileSync);

let userSettings: Record<string, unknown> = {};
const settings = {
  getUserSettings: vi.fn(async () => userSettings),
  getAppSetting: vi.fn(async (): Promise<string | null> => null),
};

let statsAnswer: { countries: Array<Record<string, unknown>>; streak?: number } = { countries: [] };
let regionsAnswer: { regions?: Record<string, Array<{ code: string; status?: string }>> } = {};
let bucketAnswer: Array<{ visited_at?: string | null }> = [];
let flightsAnswer = {
  routes: [] as Array<{ a: { lng: number }; b: { lng: number } }>,
  airports: [],
  totals: { flights: 0, km: 0, airports: 0, longestKm: 0 },
};

const atlas = {
  stats: vi.fn(async () => statsAnswer),
  visitedRegions: vi.fn(async () => regionsAnswer),
  bucketList: vi.fn(async () => bucketAnswer),
};
const users = {
  listOthersNonGuest: vi.fn(async () =>
    Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, username: `u${i + 1}`, avatar: null })),
  ),
};
const flights = { flights: vi.fn(async () => flightsAnswer) };

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [],
    providers: [
      AtlasPeopleService,
      { provide: SettingsService, useValue: settings },
      { provide: AtlasService, useValue: atlas },
      { provide: AtlasFlightsService, useValue: flights },
      { provide: getRepositoryToken(Users), useValue: users },
    ],
  });
  people = t.get(AtlasPeopleService);
});

beforeEach(() => {
  userSettings = {};
  statsAnswer = { countries: [] };
  regionsAnswer = {};
  bucketAnswer = [];
  flightsAnswer = { routes: [], airports: [], totals: { flights: 0, km: 0, airports: 0, longestKm: 0 } };
});

afterAll(async () => {
  await t.close();
  db.close();
  vi.restoreAllMocks();
});

const regionRows = (country: string, n: number, status?: string) =>
  Array.from({ length: n }, (_, i) => ({ code: `${country}-${i}`, ...(status ? { status } : {}) }));

describe('AtlasPeopleService over a built manifest', () => {
  it("ATLAS2-REST-001: measures a country's regions against the manifest's counted total, read once", async () => {
    // Three of FR's six counted regions: half of them. Without the manifest the
    // three rows alone would be all there is, and under five no badge counts.
    regionsAnswer = { regions: { FR: regionRows('FR', 3, 'visited') } };
    const badges = await people.badges(1);
    expect(badges.find((b) => b.id === 'regions-half-FR')).toMatchObject({ earned: true, current: 3, target: 3 });
    expect(badges.find((b) => b.id === 'regions-next-FR')).toMatchObject({ earned: false, current: 3, target: 6 });

    await people.badges(2);
    expect(manifestReads).toHaveBeenCalledTimes(1);
  });

  it('ATLAS2-REST-002: a country the manifest does not list counts its own rows, and only visited rows count', async () => {
    regionsAnswer = {
      regions: {
        IT: [...regionRows('IT', 5), { code: 'IT-X', status: 'planned' }],
      },
    };
    const [person] = await people.people([3]);
    expect(person.regions).toBe(5);
    const badges = await people.badges(3);
    // 5 visited of the 6 rows IT answered with, the planned one counting toward the total only.
    expect(badges.find((b) => b.id === 'regions-half-IT')).toMatchObject({ earned: true, target: 3 });
  });

  it('ATLAS2-REST-003: a country without a status is visited, a planned one is not, and no first visit means no year', async () => {
    statsAnswer = {
      countries: [
        { code: 'DE' },
        { code: 'JP', status: 'planned' },
        { code: 'FR', status: 'visited', firstVisit: null },
      ],
    };
    const [person] = await people.people([4]);
    expect(person).toMatchObject({ id: 4, countries: 2, continents: 1, codes: ['DE', 'FR'] });
    const first = person.badges.find((b) => b.id === 'countries-1');
    expect(first).toMatchObject({ year: null, tier: 'bronze', titleKey: 'atlas.badge.first' });
    expect(Object.keys(first ?? {}).sort()).toEqual(['id', 'motif', 'params', 'target', 'tier', 'titleKey', 'year']);
  });

  it('ATLAS2-REST-004: answers with no regions at all, no streak and no reached wishes', async () => {
    bucketAnswer = [{ visited_at: null }, {}];
    const [person] = await people.people([5]);
    expect(person).toMatchObject({ regions: 0, countries: 0, continents: 0, flightKm: 0, codes: [] });
    expect(person.badges).toEqual([]);
    const badges = await people.badges(5);
    expect(badges.find((b) => b.id === 'wishes-1')).toMatchObject({ earned: false, current: 0 });
    expect(badges.find((b) => b.id === 'streak-3')).toMatchObject({ earned: false, current: 0 });
  });

  it('ATLAS2-REST-005: a flight route over the antimeridian earns the date line, the streak and the wishes count', async () => {
    flightsAnswer = {
      routes: [{ a: { lng: 151.2 }, b: { lng: -118.4 } }],
      airports: [],
      totals: { flights: 1, km: 12000, airports: 2, longestKm: 12000 },
    };
    statsAnswer = { countries: [{ code: 'AU', status: 'visited', firstVisit: '2019-01-05' }], streak: 3 };
    bucketAnswer = [{ visited_at: '2019-01-05' }];
    const [person] = await people.people([6]);
    const ids = person.badges.map((b) => b.id);
    expect(ids).toEqual(
      expect.arrayContaining(['flights-dateline', 'flights-1', 'flights-longhaul', 'streak-3', 'wishes-1', 'equator']),
    );
    expect(ids).not.toContain('flights-ultra');
    expect(person.flightKm).toBe(12000);
    expect(person.badges.find((b) => b.id === 'countries-1')?.year).toBe(2019);
  });

  it('ATLAS2-REST-006: a route that stays on one side of the antimeridian earns no date line', async () => {
    flightsAnswer = {
      routes: [{ a: { lng: 8.5 }, b: { lng: -73.7 } }],
      airports: [],
      totals: { flights: 1, km: 6200, airports: 2, longestKm: 6200 },
    };
    const badges = await people.badges(7);
    expect(badges.find((b) => b.id === 'flights-dateline')).toMatchObject({ earned: false, current: 0 });
  });

  it.each([true, 'true', 1, '1'])('ATLAS2-REST-007: the opt-out stored as %j reads as hidden', async (v) => {
    userSettings = { atlas_hidden: v };
    expect(await people.isHidden(8)).toBe(true);
    expect(settings.getUserSettings).toHaveBeenCalledWith(8);
  });

  it.each([false, 'false', 0, '0', null, undefined, 'yes'])(
    'ATLAS2-REST-007b: a setting of %j does not hide anyone',
    async (v) => {
      userSettings = { atlas_hidden: v };
      expect(await people.isHidden(8)).toBe(false);
    },
  );

  it('ATLAS2-REST-008: the comparison is on while the admin stored nothing or anything but false', async () => {
    settings.getAppSetting.mockResolvedValueOnce(null);
    expect(await people.compareEnabled()).toBe(true);
    settings.getAppSetting.mockResolvedValueOnce('true');
    expect(await people.compareEnabled()).toBe(true);
    settings.getAppSetting.mockResolvedValueOnce('false');
    expect(await people.compareEnabled()).toBe(false);
  });

  it('ATLAS2-REST-009: asks for at most 200 travellers, each once, in the order asked', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => 1000 + i);
    atlas.stats.mockClear();
    const answer = await people.people([...ids, 1000, 1001]);
    expect(answer).toHaveLength(200);
    expect(answer[0].id).toBe(1000);
    expect(answer[199].id).toBe(1199);
    expect(atlas.stats).toHaveBeenCalledTimes(200);
  });
});
