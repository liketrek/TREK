/**
 * AtlasPeopleService: who the Atlas comparison answers for. Everybody asked
 * for is visible unless they hid themselves (`atlas_hidden`), nobody is while
 * the admin has switched the comparison off (`atlas_compare_enabled`), and a
 * traveller goes out with counts, codes and earned badges only. The caller's
 * own badges (list_atlas_badges) come with the unearned ones and their progress.
 */
import { Users } from '../../../src/db/entities/Users.entity';
import { AtlasFlightsService } from '../../../src/nest/atlas/atlas-flights.service';
import { AtlasPeopleService } from '../../../src/nest/atlas/atlas-people.service';
import { AtlasService } from '../../../src/nest/atlas/atlas.service';
import { SettingsService } from '../../../src/nest/settings/settings.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { getRepositoryToken } from '@mikro-orm/nestjs';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let people: AtlasPeopleService;

const hidden = new Set<number>();
const guests = new Set<number>();
let compare: string | null = null;

const settings = {
  getUserSettings: vi.fn(async (id: number) => (hidden.has(id) ? { atlas_hidden: true } : {})),
  getAppSetting: vi.fn(async () => compare),
};
const FIVE = ['FR', 'DE', 'IT', 'ES', 'PT'];
const atlas = {
  stats: vi.fn(async () => ({
    countries: [
      ...FIVE.map((code, i) => ({ code, status: 'visited', firstVisit: `${2015 + i}-06-01` })),
      { code: 'JP', status: 'planned', firstVisit: null },
    ],
    streak: 2,
  })),
  visitedRegions: vi.fn(async () => ({
    regions: { FR: [{ code: 'FR-IDF', name: 'Île-de-France', status: 'visited' }] },
  })),
  bucketList: vi.fn(async () => [{ id: 1, visited_at: '2020-01-01' }]),
};
const accounts = (ids: number[]) => ids.map((id) => ({ id, username: `u${id}`, avatar: null }));
const everyone = Array.from({ length: 500 }, (_, i) => i + 1);
const users = { listOthersNonGuest: vi.fn(async () => accounts(everyone.filter((id) => !guests.has(id)))) };
const flights = {
  flights: vi.fn(async () => ({
    routes: [],
    airports: [],
    totals: { flights: 2, km: 1800, airports: 2, longestKm: 900 },
  })),
};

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
  hidden.clear();
  guests.clear();
  compare = null;
  vi.clearAllMocks();
});

afterAll(async () => {
  await t.close();
  db.close();
});

describe('AtlasPeopleService', () => {
  it('ATPEOPLE-001: answers every traveller asked for once, with counts, visited codes and earned badges only', async () => {
    const answer = await people.people([4, 5, 4]);
    expect(answer.map((p) => p.id)).toEqual([4, 5]);
    expect(answer[0]).toMatchObject({ countries: 5, continents: 1, regions: 1, flightKm: 1800, codes: FIVE });
    expect(answer[0].badges.map((b) => b.id)).toEqual(expect.arrayContaining(['countries-5', 'wishes-1']));
    expect(answer[0].badges.every((b) => !('earned' in b) && !('current' in b))).toBe(true);
  });

  it('ATPEOPLE-002: leaves out whoever hid themselves', async () => {
    hidden.add(5);
    expect((await people.people([4, 5])).map((p) => p.id)).toEqual([4]);
    expect(await people.isHidden(5)).toBe(true);
    expect(await people.isHidden(4)).toBe(false);
  });

  it('ATPEOPLE-002b: never answers for guest members, who cannot sign in to hide themselves', async () => {
    guests.add(5);
    expect((await people.people([5, 4])).map((p) => p.id)).toEqual([4]);
    expect(atlas.stats).toHaveBeenCalledTimes(1);
    expect(users.listOthersNonGuest).toHaveBeenCalled();
  });

  it('ATPEOPLE-003: answers nobody while the admin switch is off, without reading anybody', async () => {
    compare = 'false';
    expect(await people.people([4, 5])).toEqual([]);
    expect(atlas.stats).not.toHaveBeenCalled();
    expect(settings.getAppSetting).toHaveBeenCalledWith('atlas_compare_enabled');
    compare = 'true';
    expect(await people.people([4])).toHaveLength(1);
  });

  it('ATPEOPLE-004: the own badges come earned and unearned, with their progress', async () => {
    const badges = await people.badges(4);
    const five = badges.find((b) => b.id === 'countries-5');
    const ten = badges.find((b) => b.id === 'countries-10');
    expect(five).toMatchObject({ earned: true, current: 5, target: 5, year: 2019 });
    expect(ten).toMatchObject({ earned: false, current: 5, target: 10 });
  });
});
