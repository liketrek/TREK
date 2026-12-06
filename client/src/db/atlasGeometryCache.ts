import Dexie, { type Table } from 'dexie';
import type { Topology } from 'topojson-specification';

export interface AtlasMeshManifest {
  version: number;
  lods: string[];
  regionLods: string[];
  world: Record<string, string>;
  countries: Array<{
    a2: string | null;
    a3: string;
    name: string;
    anchor: [number, number] | null;
    bbox: number[];
    area: number;
  }>;
  regions: Record<string, { bbox: number[]; counted: number; total: number; index: string }>;
  /** [a2, code, name, nameEn, lon, lat] per region */
  regionSearch?: string;
  attribution: string[];
}

export interface AtlasMeshBase {
  manifest: AtlasMeshManifest;
  topology: Topology;
}

// These public geometry files are the same for every account. Keep one pair
// per server origin in IndexedDB so it also works without a Service Worker.
const db = new Dexie('trek-atlas-geometry');
db.version(1).stores({ geometry: '' });
const geometry: Table<AtlasMeshBase, string> = db.table('geometry');
const KEY = 'base';

export async function keepAtlasGeometry(base: AtlasMeshBase): Promise<void> {
  await geometry.put(base, KEY);
}

export async function keptAtlasGeometry(): Promise<AtlasMeshBase | undefined> {
  return geometry.get(KEY);
}
