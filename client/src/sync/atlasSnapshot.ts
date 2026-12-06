/**
 * The globe Atlas as this device last read it, and the account's queued Atlas
 * writes laid over it.
 *
 * `atlasSnapshot` holds each Atlas read as the server last answered it. A write
 * made offline, or online behind an older one still queued, is not written
 * there: it waits in userMutationQueue as the only copy of it, and every read,
 * online or offline, lays the writes still on their way over the answer. So a
 * fresh server answer cannot hide a mark that has not gone out yet, and a write
 * the server refused for good stops showing once it is parked. Once a write
 * went through, its answer is laid into the stored rows (reconcileAtlasWrite),
 * so the device keeps it when it goes offline again before the next read.
 *
 * Every step here is idempotent: a read that raced a replay may already hold
 * the write, and laying it over once more must change nothing.
 */
import { continentForCountry, type VisitStatus } from '@trek/shared';
import { apiClient } from '../api/client';
import { offlineDb, type AtlasSnapshotPart, type UserQueuedMutation } from '../db/offlineDb';

/** The resources of the Atlas writes in the account queue. */
export const ATLAS_RESOURCE = {
  country: 'atlasCountry',
  region: 'atlasRegion',
  bucket: 'atlasBucket',
} as const;

type AtlasWrite = Pick<UserQueuedMutation, 'resource' | 'method' | 'entity' | 'body'>;

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : {};
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** The code or id the write's entity names, `atlasCountry:DE` → `DE`. */
function keyOf(w: AtlasWrite): string {
  return w.entity.slice(w.resource.length + 1);
}

// ── Countries (the stats read) ────────────────────────────────────────────────

interface StatsCountry {
  code: string;
  status?: VisitStatus;
  offline?: { directMark: boolean; placeStatus?: VisitStatus | null };
  placeCount?: number;
  tripCount?: number;
}

interface StatsShape {
  countries: StatsCountry[];
  stats?: Record<string, number | undefined>;
  continents?: Record<string, number>;
  continentsPlanned?: Record<string, number>;
}

function asStats(data: unknown): StatsShape | null {
  return Array.isArray(fields(data).countries) ? (data as StatsShape) : null;
}

function bump(counts: Record<string, number> | undefined, key: string, by: number): Record<string, number> {
  return { ...counts, [key]: Math.max(0, (counts?.[key] ?? 0) + by) };
}

function total(s: StatsShape, key: string, by: number): Record<string, number | undefined> {
  return { ...s.stats, [key]: Math.max(0, (s.stats?.[key] ?? 0) + by) };
}

function placeStatusOf(country: StatsCountry | undefined): VisitStatus | null | undefined {
  if (country?.offline) return country.offline.placeStatus;
  if (!country || !(country.placeCount || country.tripCount)) return null;
  return country.status === 'visited' ? undefined : country.status;
}

/** Add a visit without losing a direct mark, or the status left by the country's places. */
function markCountry(data: unknown, code: string, directMark: boolean): unknown {
  const s = asStats(data);
  if (!s) return data;
  const known = s.countries.find((c) => c.code === code);
  const status = known?.status ?? (known ? 'visited' : null);
  const offline = { directMark: directMark || !!known?.offline?.directMark, placeStatus: placeStatusOf(known) };
  if (status === 'visited') {
    // An older read cannot tell what marked the country. A regional mark cannot settle that.
    if (!directMark || known?.offline?.directMark) return data;
    return { ...s, countries: s.countries.map((c) => (c.code === code ? { ...c, offline } : c)) };
  }

  const continent = continentForCountry(code);
  const visited = {
    ...(known ?? { code, tripCount: 0, placeCount: 0 }),
    firstVisit: null,
    lastVisit: null,
    status: 'visited' as const,
    offline,
  };
  const next: StatsShape = {
    ...s,
    countries: known ? s.countries.map((c) => (c.code === code ? visited : c)) : [...s.countries, visited],
    stats: total(s, 'totalCountries', 1),
    continents: bump(s.continents, continent, 1),
  };
  if (status === 'idea') return { ...next, stats: total(next, 'totalCountriesIdea', -1) };
  if (status !== 'planned') return next;
  return {
    ...next,
    stats: total(next, 'totalCountriesPlanned', -1),
    continentsPlanned: bump(s.continentsPlanned, continent, -1),
  };
}

/** A direct unmark leaves the country painted by its own places, if any. */
function unmarkCountry(data: unknown, code: string): unknown {
  const s = asStats(data);
  const known = s?.countries.find((c) => c.code === code);
  if (!s || !known || (known.status ?? 'visited') !== 'visited') return data;
  const placeStatus = placeStatusOf(known);
  if (placeStatus === undefined) return data;
  const continent = continentForCountry(code);
  const next: StatsShape = {
    ...s,
    countries: placeStatus
      ? s.countries.map((c) =>
          c.code === code ? { ...c, status: placeStatus, offline: { directMark: false, placeStatus } } : c
        )
      : s.countries.filter((c) => c.code !== code),
    stats: total(s, 'totalCountries', -1),
    continents: bump(s.continents, continent, -1),
  };
  if (placeStatus === 'visited') {
    return { ...s, countries: next.countries };
  }
  if (placeStatus === 'idea') return { ...next, stats: total(next, 'totalCountriesIdea', 1) };
  if (placeStatus !== 'planned') return next;
  return {
    ...next,
    stats: total(next, 'totalCountriesPlanned', 1),
    continentsPlanned: bump(s.continentsPlanned, continent, 1),
  };
}

// ── Regions ───────────────────────────────────────────────────────────────────

interface RegionRow {
  code: string;
  name: string;
  placeCount: number;
  status?: VisitStatus;
  /** The status the region's places give it without the mark. */
  placeStatus?: VisitStatus;
  /** Marked by hand, the server's own name for it. */
  manuallyMarked?: boolean;
}

type Regions = Record<string, RegionRow[]>;

function asRegions(data: unknown): Regions | null {
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Regions) : null;
}

function markRegion(data: unknown, code: string, name: string, countryCode: string): unknown {
  const regions = asRegions(data);
  if (!regions) return data;
  const rows = regions[countryCode] ?? [];
  const known = rows.find((r) => r.code === code);
  if (known?.status === 'visited' && (known.manuallyMarked || known.placeStatus)) return data;
  const placeStatus = known?.placeCount ? (known.placeStatus ?? known.status) : undefined;
  const marked: RegionRow = {
    ...(known ?? { code, name, placeCount: 0 }),
    status: 'visited',
    manuallyMarked: true,
    ...(placeStatus ? { placeStatus } : {}),
  };
  return { ...regions, [countryCode]: known ? rows.map((r) => (r.code === code ? marked : r)) : [...rows, marked] };
}

function countryOfRegion(regions: Regions, code: string): string | undefined {
  return Object.keys(regions).find((cc) => (regions[cc] ?? []).some((r) => r.code === code));
}

/** The server hides an explicitly removed region, even if it has places. */
function unmarkRegion(data: unknown, code: string): unknown {
  const regions = asRegions(data);
  if (!regions) return data;
  const country = countryOfRegion(regions, code);
  if (!country) return data;
  const rows = regions[country].filter((r) => r.code !== code);
  if (rows.length) return { ...regions, [country]: rows };
  const remaining = { ...regions };
  delete remaining[country];
  return remaining;
}

function clearCountryRegions(data: unknown, country: string): unknown {
  const regions = asRegions(data);
  const current = regions?.[country];
  if (!regions || !current) return data;
  const withPlaces = current
    .filter((r) => r.placeCount > 0)
    .map((r) => {
      const { placeStatus, ...row } = r;
      delete row.manuallyMarked;
      return placeStatus ? { ...row, status: placeStatus } : row;
    });
  if (withPlaces.length) return { ...regions, [country]: withPlaces };
  const remaining = { ...regions };
  delete remaining[country];
  return remaining;
}

// ── One write over one read ───────────────────────────────────────────────────

function lastRegionCountry(data: unknown, w: AtlasWrite): string | undefined {
  if (w.resource !== ATLAS_RESOURCE.region || w.method !== 'DELETE') return;
  const regions = asRegions(data);
  const country = regions && countryOfRegion(regions, keyOf(w));
  if (regions && country && regions[country].length === 1) return country;
}

function applyToStats(data: unknown, w: AtlasWrite, regions: unknown): unknown {
  if (w.resource === ATLAS_RESOURCE.country) {
    if (w.method === 'POST') return markCountry(data, keyOf(w), true);
    if (w.method === 'DELETE') return unmarkCountry(data, keyOf(w));
  }
  if (w.resource === ATLAS_RESOURCE.region && w.method === 'POST') {
    const code = text(fields(w.body).country_code);
    if (code) return markCountry(data, code, false);
  }
  const country = lastRegionCountry(regions, w);
  if (!country) return data;
  const row = asStats(data)?.countries.find((c) => c.code === country);
  return row?.offline?.directMark === false ? unmarkCountry(data, country) : data;
}

function applyToRegions(data: unknown, w: AtlasWrite): unknown {
  if (w.resource === ATLAS_RESOURCE.country && w.method === 'DELETE') return clearCountryRegions(data, keyOf(w));
  if (w.resource !== ATLAS_RESOURCE.region) return data;
  const body = fields(w.body);
  const country = text(body.country_code);
  if (w.method === 'POST' && country) return markRegion(data, keyOf(w), text(body.name) ?? keyOf(w), country);
  if (w.method === 'DELETE') return unmarkRegion(data, keyOf(w));
  return data;
}

/** What one Atlas read reads as once the write is laid over it. */
function applyAtlasWrite(part: AtlasSnapshotPart, data: unknown, w: AtlasWrite, regions?: unknown): unknown {
  switch (part) {
    case 'stats':
      return applyToStats(data, w, regions);
    case 'regions':
      return applyToRegions(data, w);
    case 'bucketList': {
      if (w.resource !== ATLAS_RESOURCE.bucket || w.method !== 'DELETE' || !Array.isArray(data)) return data;
      const id = Number(keyOf(w));
      return data.filter((item) => fields(item).id !== id);
    }
    default:
      return data;
  }
}

// ── Reading and keeping ───────────────────────────────────────────────────────

/** The Atlas writes still on their way, oldest first. A parked one is not laid over: the server did not take it. */
async function waitingWrites(): Promise<UserQueuedMutation[]> {
  const rows = await offlineDb.userMutationQueue.where('status').anyOf(['pending', 'syncing']).sortBy('createdAt');
  return rows.filter((row) => row.resource.startsWith('atlas'));
}

/** A read with every Atlas write still on its way laid over it, in the order they were made. */
export async function withWaitingWrites(part: AtlasSnapshotPart, data: unknown): Promise<unknown> {
  const writes = await waitingWrites();
  if (part !== 'stats' || !writes.some((w) => w.resource === ATLAS_RESOURCE.region && w.method === 'DELETE')) {
    return writes.reduce((out, w) => applyAtlasWrite(part, out, w), data);
  }
  let regions: unknown = (await keptAtlasPart('regions'))?.data ?? {};
  for (const w of writes) {
    data = applyToStats(data, w, regions);
    regions = applyToRegions(regions, w);
  }
  return data;
}

/** Keep a read's answer as the server gave it. */
export async function keepAtlasPart(part: AtlasSnapshotPart, data: unknown): Promise<void> {
  await offlineDb.atlasSnapshot.put({ part, data });
}

/** The kept answer of a read, or undefined when this device never read it. */
export async function keptAtlasPart(part: AtlasSnapshotPart): Promise<{ data: unknown } | undefined> {
  return offlineDb.atlasSnapshot.get(part);
}

/** Apply a write the server accepted to the kept reads. */
export async function reconcileAtlasWrite(w: AtlasWrite): Promise<void> {
  const account = offlineDb.name;
  const needsStats = await offlineDb.transaction('rw', offlineDb.atlasSnapshot, async () => {
    const rows = await offlineDb.atlasSnapshot.toArray();
    const regions = rows.find((row) => row.part === 'regions')?.data;
    for (const row of rows) {
      const next = applyAtlasWrite(row.part, row.data, w, regions);
      if (next !== row.data) await offlineDb.atlasSnapshot.put({ part: row.part, data: next });
    }
    const country = lastRegionCountry(regions, w);
    const stats = rows.find((row) => row.part === 'stats')?.data;
    const known = country && asStats(stats)?.countries.find((c) => c.code === country);
    return !!known && !known.offline;
  });
  // An old snapshot cannot distinguish a direct mark from a country's last region.
  if (!needsStats || account !== offlineDb.name) return;
  try {
    const { data } = await apiClient.get('/addons/atlas/stats', { params: { offline: 1 } });
    if (account === offlineDb.name) await keepAtlasPart('stats', data);
  } catch {
    // The mutation already synced. The next online read can refresh this snapshot.
  }
}
