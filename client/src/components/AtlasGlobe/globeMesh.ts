/**
 * Turns a TopoJSON level of detail into GPU-ready arrays: triangles for the
 * fills, segments for the borders. Pure, so the worker and the tests share it.
 *
 * Coordinates leave here in radians. Each fill vertex carries the centre of its
 * polygon as the reference the shader unwraps longitude against, so a polygon
 * that crosses the back of the globe stays in one piece.
 */
import earcut from 'earcut';
import type { LineString, MultiLineString, MultiPolygon, Polygon, Position } from 'geojson';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

const RAD = Math.PI / 180;

export interface FillMesh {
  /** lon, lat per vertex (radians) */
  ll: Float32Array;
  /** reference lon, lat per vertex (radians) */
  ref: Float32Array;
  /** feature id per vertex */
  fid: Float32Array;
  index: Uint32Array;
}

export interface LineMesh {
  /** per segment: a.lon, a.lat, b.lon, b.lat (radians) */
  seg: Float32Array;
  count: number;
}

export interface BuiltLayer {
  fill: FillMesh;
  coast: LineMesh;
  borders: LineMesh;
}

/** Splits triangles until no edge is longer than maxEdge degrees, so they bend with the sphere. */
export function tessellate(coords: number[], tris: number[], maxEdge: number): number[] {
  const out: number[] = [];
  const mid = new Map<string, number>();
  const midpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    let m = mid.get(key);
    if (m === undefined) {
      m = coords.length / 2;
      coords.push((coords[a * 2] + coords[b * 2]) / 2, (coords[a * 2 + 1] + coords[b * 2 + 1]) / 2);
      mid.set(key, m);
    }
    return m;
  };
  const len = (a: number, b: number): number =>
    Math.hypot(coords[a * 2] - coords[b * 2], coords[a * 2 + 1] - coords[b * 2 + 1]);
  const stack: Array<[number, number, number]> = [];
  for (let i = 0; i < tris.length; i += 3) stack.push([tris[i], tris[i + 1], tris[i + 2]]);
  while (stack.length) {
    const [a, b, c] = stack.pop() as [number, number, number];
    const ab = len(a, b);
    const bc = len(b, c);
    const ca = len(c, a);
    const m = Math.max(ab, bc, ca);
    if (m <= maxEdge) {
      out.push(a, b, c);
    } else if (m === ab) {
      const d = midpoint(a, b);
      stack.push([a, d, c], [d, b, c]);
    } else if (m === bc) {
      const d = midpoint(b, c);
      stack.push([a, b, d], [a, d, c]);
    } else {
      const d = midpoint(c, a);
      stack.push([a, b, d], [d, b, c]);
    }
  }
  return out;
}

/** Inserts points so no segment is longer than maxEdge degrees. */
export function densify(line: Position[], maxEdge: number): Position[] {
  const out: Position[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1];
    const [x1, y1] = line[i];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxEdge));
    for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  return out;
}

function polygonsOf(g: Polygon | MultiPolygon | null): Position[][][] {
  if (!g) return [];
  return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
}

function centreOf(ring: Position[]): [number, number] {
  let w = Infinity;
  let e = -Infinity;
  let s = Infinity;
  let n = -Infinity;
  for (const [x, y] of ring) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [(w + e) / 2, (s + n) / 2];
}

class Grow {
  data: Float32Array;
  length = 0;
  constructor(n = 4096) {
    this.data = new Float32Array(n);
  }
  push(...v: number[]): void {
    if (this.length + v.length > this.data.length) {
      const next = new Float32Array(Math.max(this.data.length * 2, this.length + v.length));
      next.set(this.data);
      this.data = next;
    }
    for (const x of v) this.data[this.length++] = x;
  }
  done(): Float32Array {
    return this.data.slice(0, this.length);
  }
}

function linesOf(ml: MultiLineString | LineString, maxEdge: number): LineMesh {
  const seg = new Grow();
  const parts = ml.type === 'MultiLineString' ? ml.coordinates : [ml.coordinates];
  for (const part of parts) {
    if (part.length < 2) continue;
    const d = densify(part, maxEdge);
    for (let i = 1; i < d.length; i++) seg.push(d[i - 1][0] * RAD, d[i - 1][1] * RAD, d[i][0] * RAD, d[i][1] * RAD);
  }
  const arr = seg.done();
  return { seg: arr, count: arr.length / 4 };
}

/**
 * Builds one layer. `ids` maps a topology feature's numeric id to the id the
 * status texture knows it by (countries: their manifest index; regions: a block
 * reserved for that country).
 */
export function buildLayer(
  topo: Topology,
  objectName: string,
  maxEdge: number,
  ids: (topoId: number) => number
): BuiltLayer {
  const obj = topo.objects[objectName] as GeometryCollection;
  const fc = feature(topo, obj);
  const ll = new Grow(1 << 16);
  const ref = new Grow(1 << 16);
  const fid = new Grow(1 << 15);
  let index: number[] = [];
  let vbase = 0;
  for (const f of fc.features) {
    const id = ids(Number(f.id));
    for (const poly of polygonsOf(f.geometry as Polygon | MultiPolygon)) {
      if (!poly.length || poly[0].length < 4) continue;
      const flat: number[] = [];
      const holes: number[] = [];
      poly.forEach((ring, ri) => {
        if (ri > 0) holes.push(flat.length / 2);
        for (let i = 0; i < ring.length - 1; i++) flat.push(ring[i][0], ring[i][1]);
      });
      const tris = tessellate(flat, earcut(flat, holes, 2), maxEdge);
      const [cx, cy] = centreOf(poly[0]);
      for (let i = 0; i < flat.length; i += 2) {
        ll.push(flat[i] * RAD, flat[i + 1] * RAD);
        ref.push(cx * RAD, cy * RAD);
        fid.push(id);
      }
      for (const t of tris) index.push(vbase + t);
      vbase += flat.length / 2;
    }
    if (index.length > 1 << 20) index = index.slice();
  }
  const coast = mesh(topo, obj, (a, b) => a === b) as MultiLineString;
  const borders = mesh(topo, obj, (a, b) => a !== b) as MultiLineString;
  return {
    fill: { ll: ll.done(), ref: ref.done(), fid: fid.done(), index: Uint32Array.from(index) },
    coast: linesOf(coast, maxEdge),
    borders: linesOf(borders, maxEdge),
  };
}

/** A latitude/longitude grid over the whole sphere, the ocean the land sits on. */
export function buildOcean(step = 6): FillMesh {
  const ll: number[] = [];
  const ref: number[] = [];
  const fid: number[] = [];
  const index: number[] = [];
  let v = 0;
  for (let lon = -180; lon < 180; lon += step) {
    for (let lat = -90; lat < 90; lat += step) {
      const cx = (lon + step / 2) * RAD;
      const cy = (lat + step / 2) * RAD;
      for (const [x, y] of [
        [lon, lat],
        [lon + step, lat],
        [lon + step, lat + step],
        [lon, lat + step],
      ]) {
        ll.push(x * RAD, Math.min(90, y) * RAD);
        ref.push(cx, cy);
        fid.push(0);
      }
      index.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
  }
  return {
    ll: Float32Array.from(ll),
    ref: Float32Array.from(ref),
    fid: Float32Array.from(fid),
    index: Uint32Array.from(index),
  };
}
