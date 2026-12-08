import { Users } from '../../db/entities/Users.entity';
import type { UsersRepository } from '../../db/repositories/Users.repository';
import { SettingsService } from '../settings/settings.service';
import { AtlasFlightsService } from './atlas-flights.service';
import { AtlasService } from './atlas.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import { computeBadges, continentForCountry, crossesDateline, type Badge } from '@trek/shared';

import fs from 'node:fs';
import path from 'node:path';

/** The setting a user flips to leave the comparison; everyone else is visible. */
const ATLAS_HIDDEN_SETTING = 'atlas_hidden';
export const ATLAS_PEOPLE_MAX = 200;

export interface AtlasPerson {
  id: number;
  countries: number;
  continents: number;
  regions: number;
  flightKm: number;
  /** Visited countries by ISO A2, for laying one map over another. No trips, dates or places. */
  codes: string[];
  /** The badges this traveller has earned (same rules as the user's own Passport). */
  badges: Array<Pick<Badge, 'id' | 'motif' | 'tier' | 'titleKey' | 'params' | 'year' | 'target'>>;
}

// __dirname is server/dist/nest/atlas at runtime and server/src/nest/atlas under vitest.
const MANIFEST = path.join(__dirname, '..', '..', '..', 'assets', 'atlas-mesh', 'manifest.json');
let regionTotals: Record<string, number> | null = null;

/** How many regions count for "x of n" per country, from the built globe manifest. */
function countedRegions(): Record<string, number> {
  if (regionTotals) return regionTotals;
  try {
    const m = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) as { regions?: Record<string, { counted: number }> };
    regionTotals = Object.fromEntries(Object.entries(m.regions ?? {}).map(([k, v]) => [k, v.counted]));
  } catch {
    regionTotals = {};
  }
  return regionTotals;
}

/**
 * The travellers of an instance, as far as Atlas shows them: counts, the
 * visited countries and the earned badges, never trips, places or dates.
 * Every account is visible unless they switched themselves off in the Atlas
 * (`atlas_hidden`). Guest members are never, since they cannot sign in to
 * hide, and nobody is while the admin has switched the comparison off
 * (`atlas_compare_enabled`). The directory of users itself is the app's
 * existing one (/api/auth/users); this only answers for the ids it is asked about.
 */
@Injectable()
export class AtlasPeopleService {
  constructor(
    private readonly atlas: AtlasService,
    private readonly flights: AtlasFlightsService,
    private readonly settings: SettingsService,
    @InjectRepository(Users) private readonly users: UsersRepository,
  ) {}

  async isHidden(userId: number): Promise<boolean> {
    const s = await this.settings.getUserSettings(userId);
    const v = s[ATLAS_HIDDEN_SETTING];
    return v === true || v === 'true' || v === 1 || v === '1';
  }

  /** The admin switch `atlas_compare_enabled`: on until an admin stores 'false'. */
  async compareEnabled(): Promise<boolean> {
    return (await this.settings.getAppSetting('atlas_compare_enabled')) !== 'false';
  }

  async people(ids: number[]): Promise<AtlasPerson[]> {
    if (!(await this.compareEnabled())) return [];
    const wanted = [...new Set(ids)].slice(0, ATLAS_PEOPLE_MAX);
    // Guests never sign in, so they could never hide; only real accounts are compared.
    const accounts = new Set((await this.users.listOthersNonGuest(0)).map((user) => user.id));
    const asked = wanted.filter((id) => accounts.has(id));
    // Each traveller is read on their own; the order of the answer is the order asked.
    const answers = await Promise.all(
      asked.map(async (id) => ((await this.isHidden(id)) ? null : await this.person(id))),
    );
    return answers.filter((p): p is AtlasPerson => p !== null);
  }

  /** Every badge of one user, earned or not, the way their Passport judges them. */
  async badges(userId: number): Promise<Badge[]> {
    return (await this.profile(userId)).badges;
  }

  private async person(id: number): Promise<AtlasPerson> {
    const { person, badges } = await this.profile(id);
    return {
      ...person,
      badges: badges
        .filter((b) => b.earned)
        .map(({ id: bid, motif, tier, titleKey, params, year, target }) => ({
          id: bid,
          motif,
          tier,
          titleKey,
          params,
          year,
          target,
        })),
    };
  }

  /**
   * One traveller's counts and badges, read through the Atlas reads the user's
   * own Atlas uses.
   *
   * @txIndependent its only writes are those reads' region cache refreshes, each
   * complete on its own and safe to repeat; nothing ties one to the other.
   * @txStandalone for the same reason nothing a caller does around them needs
   * to share their transaction.
   */
  private async profile(id: number): Promise<{ person: Omit<AtlasPerson, 'badges'>; badges: Badge[] }> {
    const stats = await this.atlas.stats(id);
    const visited = (stats.countries as Array<{ code: string; status?: string; firstVisit?: string | null }>).filter(
      (c) => (c.status ?? 'visited') === 'visited',
    );
    const codes = visited.map((c) => c.code);
    const continents = codes.map((c) => continentForCountry(c)).filter((c): c is string => !!c);
    const { regions } = await this.atlas.visitedRegions(id);
    const totals = countedRegions();
    let regionCount = 0;
    const perCountry: Array<{ country: string; visited: number; total: number }> = [];
    for (const [country, rows] of Object.entries(regions ?? {})) {
      const n = rows.filter((r) => (r.status ?? 'visited') === 'visited').length;
      regionCount += n;
      perCountry.push({ country, visited: n, total: totals[country] ?? rows.length });
    }
    const fl = await this.flights.flights(id);
    const bucket = await this.atlas.bucketList(id);
    const badges = computeBadges({
      countries: visited.map((c) => ({ code: c.code, year: c.firstVisit ? Number(c.firstVisit.slice(0, 4)) : null })),
      continents,
      regions: perCountry,
      flights: {
        count: fl.totals.flights,
        km: fl.totals.km,
        longestKm: fl.totals.longestKm,
        crossesDateline: fl.routes.some((r) => crossesDateline(r.a.lng, r.b.lng)),
      },
      streak: Number((stats as { streak?: number }).streak ?? 0),
      wishesReached: bucket.filter((b) => !!(b as { visited_at?: string | null }).visited_at).length,
    });
    return {
      person: {
        id,
        countries: codes.length,
        continents: new Set(continents).size,
        regions: regionCount,
        flightKm: fl.totals.km,
        codes,
      },
      badges,
    };
  }
}
