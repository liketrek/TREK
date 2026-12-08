/**
 * AtlasPeopleService while the globe manifest cannot be read (not built, or
 * broken): the region totals fall back to the rows each country answers with,
 * and the manifest is not tried again for every traveller. The manifest is read
 * once per process, so this file is the one that sees it missing;
 * atlas-people.manifest.test.ts sees it built.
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
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let people: AtlasPeopleService;

const realRead = fs.readFileSync.bind(fs);
const manifestReads = vi.fn();
vi.spyOn(fs, 'readFileSync').mockImplementation(((file: fs.PathOrFileDescriptor, options?: unknown) => {
  if (String(file).replace(/\\/g, '/').endsWith('assets/atlas-mesh/manifest.json')) {
    manifestReads();
    return '{ not json';
  }
  return realRead(file, options as BufferEncoding);
}) as unknown as typeof fs.readFileSync);

const settings = {
  getUserSettings: vi.fn(async () => ({})),
  getAppSetting: vi.fn(async (): Promise<string | null> => null),
};
const atlas = {
  stats: vi.fn(async () => ({ countries: [{ code: 'FR', status: 'visited', firstVisit: '2020-03-01' }] })),
  visitedRegions: vi.fn(async () => ({
    regions: { FR: Array.from({ length: 6 }, (_, i) => ({ code: `FR-${i}`, status: 'visited' })) },
  })),
  bucketList: vi.fn(async () => []),
};
const users = {
  listOthersNonGuest: vi.fn(async () =>
    Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, username: `u${i + 1}`, avatar: null })),
  ),
};
const flights = {
  flights: vi.fn(async () => ({
    routes: [],
    airports: [],
    totals: { flights: 0, km: 0, airports: 0, longestKm: 0 },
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

afterAll(async () => {
  await t.close();
  db.close();
  vi.restoreAllMocks();
});

describe('AtlasPeopleService without a readable manifest', () => {
  it("ATLAS2-REST-010: counts a country's own rows as its total, so all six visited earn the country", async () => {
    const badges = await people.badges(1);
    expect(badges.find((b) => b.id === 'regions-all-FR')).toMatchObject({ earned: true, current: 6, target: 6 });
    expect(badges.find((b) => b.id === 'regions-next-FR')).toBeUndefined();
    expect(badges.find((b) => b.id === 'countries-1')).toMatchObject({ year: 2020, country: 'FR' });
  });

  it('ATLAS2-REST-011: does not try the broken manifest again for the next traveller', async () => {
    const [person] = await people.people([2]);
    expect(person.regions).toBe(6);
    expect(person.badges.map((b) => b.id)).toContain('regions-all-FR');
    expect(manifestReads).toHaveBeenCalledTimes(1);
  });
});
