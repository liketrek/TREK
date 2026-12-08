import type { Topology } from 'topojson-specification';
import apiClient from '../api/client';
import {
  keepAtlasGeometry,
  keptAtlasGeometry,
  type AtlasMeshBase,
  type AtlasMeshManifest,
} from '../db/atlasGeometryCache';
import { offlineDb, type AtlasSnapshotPart } from '../db/offlineDb';
import {
  ATLAS_RESOURCE,
  keepAtlasPart,
  keptAtlasPart,
  reconcileAtlasWrite,
  withWaitingWrites,
} from '../sync/atlasSnapshot';
import { generateUUID, mutationQueue } from '../sync/mutationQueue';
import { userMutationQueue } from '../sync/userMutationQueue';
import { isNetworkError, onlineThenCache } from './withOfflineFallback';

/**
 * Reads and writes of the globe Atlas, offline-first.
 *
 * Reads go to the server first and keep its answer in Dexie (`atlasSnapshot`,
 * one row per read); offline, or when the request never reached the server,
 * the kept answer is served. Writes go straight to the server online and wait
 * in the account's own queue (sync/userMutationQueue) offline, or online while
 * an older Atlas write is still queued, so they keep their order. Every read
 * lays the writes still waiting over its answer (sync/atlasSnapshot), so a
 * mark made offline shows at once and a fresh server answer cannot hide it.
 *
 * The people directory, country details and new wishes are online only.
 * The coarse globe geometry is kept separately from the account's data.
 */

export interface AtlasRegionRow {
  code: string;
  name: string;
  placeCount: number;
  status?: 'visited' | 'planned' | 'idea';
  manuallyMarked?: boolean;
}

interface AtlasFlightAirport {
  code: string | null;
  name: string;
  lat: number;
  lng: number;
}

export interface AtlasFlights {
  routes: Array<{
    a: AtlasFlightAirport;
    b: AtlasFlightAirport;
    count: number;
    km: number;
    firstDate: string | null;
    lastDate: string | null;
  }>;
  airports: Array<AtlasFlightAirport & { count: number }>;
  totals: { flights: number; km: number; airports: number; longestKm: number };
}

export interface AtlasPerson {
  id: number;
  countries: number;
  continents: number;
  regions: number;
  flightKm: number;
  codes: string[];
  badges: Array<
    Pick<import('@trek/shared').Badge, 'id' | 'motif' | 'tier' | 'titleKey' | 'params' | 'year' | 'target'>
  >;
}

interface AtlasDirectoryUser {
  id: number;
  username: string;
  avatar_url?: string | null;
}

/** Thrown by a read offline when this device never read it online. */
export const ATLAS_NOT_CACHED = 'The Atlas has not been opened online on this device yet';
/** The server answers for at most this many ids per request (ATLAS_PEOPLE_MAX). */
const PEOPLE_PER_REQUEST = 200;
const MESH_FILE = /^[A-Za-z0-9-]{2,24}\.[0-9a-f]{12}\.json$/;

async function fetchMesh(path: string): Promise<unknown> {
  const res = await apiClient.get(`/addons/atlas/mesh/${path}`, { timeout: 30000 });
  return res.data;
}

async function fetchMeshBase(): Promise<AtlasMeshBase> {
  const manifest = (await fetchMesh('manifest')) as AtlasMeshManifest | null;
  const file = manifest?.world?.l0;
  if (!manifest || !Array.isArray(manifest.countries) || typeof file !== 'string' || !MESH_FILE.test(file)) {
    throw new Error('Invalid Atlas mesh manifest');
  }
  const topology = (await fetchMesh(`world/${file}`)) as Topology | null;
  if (topology?.type !== 'Topology' || !Array.isArray(topology.arcs) || !topology.objects?.countries) {
    throw new Error('Invalid Atlas world mesh');
  }
  const base = { manifest, topology };
  try {
    await keepAtlasGeometry(base);
  } catch {
    // The pair is usable online even when storage is denied or full.
  }
  return base;
}

/**
 * Network first, the kept answer when there is none, and the waiting writes
 * laid over either. `fetch` answers what the read returns, unwrapped.
 */
async function readThrough<T>(part: AtlasSnapshotPart, fetch: () => Promise<T>): Promise<T> {
  return onlineThenCache(
    async () => {
      const account = offlineDb.name;
      const data = await fetch();
      if (account !== offlineDb.name) return data;
      try {
        await keepAtlasPart(part, data);
      } catch {
        // A full or disabled cache still allows an online read.
      }
      if (account !== offlineDb.name) return data;
      return (await withWaitingWrites(part, data).catch(() => data)) as T;
    },
    async () => {
      const kept = await keptAtlasPart(part);
      if (!kept) throw new Error(ATLAS_NOT_CACHED);
      return (await withWaitingWrites(part, kept.data)) as T;
    }
  );
}

interface WriteSpec {
  method: 'POST' | 'DELETE';
  url: string;
  body?: unknown;
  resource: string;
  /** `<resource>:<code or id>`: the later writes to one entity wait behind a parked one. */
  entity: string;
}

/**
 * Send a write now, or queue it: offline, or while an older Atlas write is
 * queued (see mustQueue). A request that never reached the server is queued
 * too, under the same idempotency key, so a write whose answer was lost on the
 * way is not made twice. A write that went through is laid into the kept
 * reads, so it stays there offline.
 */
async function write(spec: WriteSpec): Promise<void> {
  const id = generateUUID();
  const body = spec.body ?? null;
  const account = offlineDb.name;
  if (!(await userMutationQueue.mustQueue(spec.entity, []).catch(() => false))) {
    try {
      await apiClient.request({
        method: spec.method,
        url: spec.url,
        data: spec.body,
        headers: { 'X-Idempotency-Key': id },
      });
      if (account === offlineDb.name) {
        try {
          await reconcileAtlasWrite({ ...spec, body });
        } catch {
          // The server accepted the write. A later online read can repair the cached copy.
        }
      }
      return;
    } catch (err) {
      if (!isNetworkError(err)) throw err;
    }
  }
  if (account !== offlineDb.name) return;
  await userMutationQueue.enqueue({
    id,
    method: spec.method,
    url: spec.url,
    ids: {},
    body,
    resource: spec.resource,
    entity: spec.entity,
  });
  mutationQueue.sendSoon();
}

export const atlasRepo = {
  /** Everyone on this instance (the app's user directory) with their Atlas counts. */
  async people(): Promise<Array<AtlasPerson & { username: string; avatar_url: string | null }>> {
    const dir = ((await apiClient.get('/auth/users')).data?.users ?? []) as AtlasDirectoryUser[];
    if (!dir.length) return [];
    const people: AtlasPerson[] = [];
    for (let i = 0; i < dir.length; i += PEOPLE_PER_REQUEST) {
      const ids = dir
        .slice(i, i + PEOPLE_PER_REQUEST)
        .map((u) => u.id)
        .join(',');
      const answer = (await apiClient.get('/addons/atlas/people', { params: { ids } })).data?.people;
      people.push(...((answer ?? []) as AtlasPerson[]));
    }
    const byId = new Map(dir.map((u) => [u.id, u]));
    return people.map((p) => ({
      ...p,
      username: byId.get(p.id)?.username ?? '?',
      avatar_url: byId.get(p.id)?.avatar_url ?? null,
    }));
  },

  async flights(): Promise<AtlasFlights> {
    return readThrough('flights', async () => (await apiClient.get('/addons/atlas/flights')).data as AtlasFlights);
  },

  /** A file below /api/addons/atlas/mesh/ (the manifest or a hashed topology). */
  mesh: fetchMesh,

  /** Load the manifest and its coarse mesh as one revision, also from disk when offline. */
  async meshBase(): Promise<AtlasMeshBase> {
    return onlineThenCache(fetchMeshBase, async () => {
      const base = await keptAtlasGeometry();
      if (!base) throw new Error(ATLAS_NOT_CACHED);
      return base;
    });
  },

  async stats(): Promise<unknown> {
    return readThrough(
      'stats',
      async () => (await apiClient.get('/addons/atlas/stats', { params: { offline: 1 } })).data as unknown
    );
  },

  async regions(): Promise<Record<string, AtlasRegionRow[]>> {
    return readThrough('regions', async () => {
      const res = await apiClient.get('/addons/atlas/regions', { params: { offline: 1 } });
      return (res.data?.regions ?? {}) as Record<string, AtlasRegionRow[]>;
    });
  },

  async bucketList(): Promise<unknown[]> {
    return readThrough('bucketList', async () => {
      const res = await apiClient.get('/addons/atlas/bucket-list');
      return (res.data?.items ?? []) as unknown[];
    });
  },

  async countryDetail(code: string): Promise<unknown> {
    return (await apiClient.get(`/addons/atlas/country/${code}`)).data;
  },

  async markCountry(code: string): Promise<void> {
    await write({
      method: 'POST',
      url: `/addons/atlas/country/${code}/mark`,
      resource: ATLAS_RESOURCE.country,
      entity: `${ATLAS_RESOURCE.country}:${code}`,
    });
  },

  async unmarkCountry(code: string): Promise<void> {
    await write({
      method: 'DELETE',
      url: `/addons/atlas/country/${code}/mark`,
      resource: ATLAS_RESOURCE.country,
      entity: `${ATLAS_RESOURCE.country}:${code}`,
    });
  },

  async markRegion(code: string, name: string, countryCode: string): Promise<void> {
    await write({
      method: 'POST',
      url: `/addons/atlas/region/${code}/mark`,
      body: { name, country_code: countryCode },
      resource: ATLAS_RESOURCE.region,
      entity: `${ATLAS_RESOURCE.region}:${code}`,
    });
  },

  async unmarkRegion(code: string): Promise<void> {
    await write({
      method: 'DELETE',
      url: `/addons/atlas/region/${code}/mark`,
      resource: ATLAS_RESOURCE.region,
      entity: `${ATLAS_RESOURCE.region}:${code}`,
    });
  },

  /** Online only: the server refuses a wish that is on the list already (409). */
  async addBucketItem(data: Record<string, unknown>): Promise<unknown> {
    const account = offlineDb.name;
    const item = (await apiClient.post('/addons/atlas/bucket-list', data)).data?.item as unknown;
    if (account !== offlineDb.name) return item;
    try {
      const kept = await keptAtlasPart('bucketList');
      if (account === offlineDb.name && kept && Array.isArray(kept.data) && item) {
        await keepAtlasPart('bucketList', [item, ...kept.data]);
      }
    } catch {
      // The wish already exists on the server. An online refresh can restore its offline copy.
    }
    return item;
  },

  async deleteBucketItem(id: number): Promise<void> {
    await write({
      method: 'DELETE',
      url: `/addons/atlas/bucket-list/${id}`,
      resource: ATLAS_RESOURCE.bucket,
      entity: `${ATLAS_RESOURCE.bucket}:${id}`,
    });
  },
};
