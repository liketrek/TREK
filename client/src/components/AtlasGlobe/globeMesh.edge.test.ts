// FE-ATLAS2-PAINT-501 to FE-ATLAS2-PAINT-510: the branches of the mesh builder the main
// globeMesh tests leave out (each split direction, holes, multipolygons, growth).
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { buildLayer, densify, tessellate } from './globeMesh';

const RAD = Math.PI / 180;

/** A square with a hole, a two-part country, a sliver too thin to fill and a feature without geometry. */
const SHAPES: Topology = {
  type: 'Topology',
  arcs: [
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ],
    [
      [3, 3],
      [3, 7],
      [7, 7],
      [7, 3],
      [3, 3],
    ],
    [
      [20, 0],
      [22, 0],
      [22, 2],
      [20, 2],
      [20, 0],
    ],
    [
      [30, 0],
      [32, 0],
      [32, 2],
      [30, 2],
      [30, 0],
    ],
    [
      [40, 0],
      [41, 1],
      [40, 0],
    ],
  ],
  objects: {
    countries: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: 0, arcs: [[0], [1]] },
        { type: 'MultiPolygon', id: 1, arcs: [[[2]], [[3]]] },
        { type: 'Polygon', id: 2, arcs: [[4]] },
        { type: null, id: 3 },
      ],
    },
  },
};

/** Many small squares, apart from each other: enough vertices to make every buffer grow. */
const GRID_SIDE = 95;
const GRID: Topology = {
  type: 'Topology',
  arcs: Array.from({ length: GRID_SIDE * GRID_SIDE }, (_, k) => {
    const x = (k % GRID_SIDE) * 2 - 100;
    const y = Math.floor(k / GRID_SIDE) * 1.5 - 70;
    return [
      [x, y],
      [x + 0.5, y],
      [x + 0.5, y + 0.5],
      [x, y + 0.5],
      [x, y],
    ];
  }),
  objects: {
    grid: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'MultiPolygon', id: 0, arcs: Array.from({ length: GRID_SIDE * GRID_SIDE }, (_, k) => [[k]]) },
      ],
    },
  },
};

function edgeLengths(coords: number[], tris: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    for (const [p, q] of [
      [t[0], t[1]],
      [t[1], t[2]],
      [t[2], t[0]],
    ]) {
      out.push(Math.hypot(coords[p * 2] - coords[q * 2], coords[p * 2 + 1] - coords[q * 2 + 1]));
    }
  }
  return out;
}

describe('tessellate', () => {
  it('FE-ATLAS2-PAINT-501: keeps a triangle that is already small enough as it is', () => {
    const coords = [0, 0, 1, 0, 0, 1];
    expect(tessellate(coords, [0, 1, 2], 5)).toEqual([0, 1, 2]);
    expect(coords).toHaveLength(6);
  });

  it('FE-ATLAS2-PAINT-502: splits the first edge when it is the longest', () => {
    const coords = [0, 0, 10, 0, 5, 1];
    expect(tessellate(coords, [0, 1, 2], 9)).toEqual([3, 1, 2, 0, 3, 2]);
    expect(coords.slice(6)).toEqual([5, 0]);
  });

  it('FE-ATLAS2-PAINT-503: splits the second edge when it is the longest', () => {
    const coords = [0, 0, 1, 0, 0, 10];
    expect(tessellate(coords, [0, 1, 2], 10.01)).toEqual([0, 3, 2, 0, 1, 3]);
    expect(coords.slice(6)).toEqual([0.5, 5]);
  });

  it('FE-ATLAS2-PAINT-504: splits the closing edge when it is the longest', () => {
    const coords = [0, 0, 5, 1, 10, 0];
    expect(tessellate(coords, [0, 1, 2], 9)).toEqual([3, 1, 2, 0, 1, 3]);
    expect(coords.slice(6)).toEqual([5, 0]);
  });

  it('FE-ATLAS2-PAINT-505: two triangles sharing a long edge share its midpoint', () => {
    const coords = [0, 0, 10, 0, 10, 10, 0, 10];
    const tris = tessellate(coords, [0, 1, 2, 0, 2, 3], 12);
    expect(tris).toHaveLength(12);
    // One new vertex for the shared diagonal, not one per triangle.
    expect(coords).toHaveLength(10);
    expect(coords.slice(8)).toEqual([5, 5]);
    expect(Math.max(...edgeLengths(coords, tris))).toBeLessThanOrEqual(12);
  });
});

describe('densify', () => {
  it('FE-ATLAS2-PAINT-506: leaves a short line and a single point alone and cuts a diagonal evenly', () => {
    expect(
      densify(
        [
          [0, 0],
          [1, 1],
        ],
        5
      )
    ).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(densify([[3, 4]], 1)).toEqual([[3, 4]]);
    const d = densify(
      [
        [0, 0],
        [3, 4],
      ],
      2
    );
    expect(d).toEqual([
      [0, 0],
      [1, 4 / 3],
      [2, 8 / 3],
      [3, 4],
    ]);
  });
});

describe('buildLayer', () => {
  const layer = buildLayer(SHAPES, 'countries', 100, (n) => 10 + n);

  it('FE-ATLAS2-PAINT-507: fills a polygon with its hole, both parts of a multipolygon, and skips slivers and empty features', () => {
    const fid = Array.from(layer.fill.fid);
    // The square with its hole first, then the two parts; the sliver and the empty feature add nothing.
    // (How many vertices the cut adds along the edges is the builder's business, not this test's.)
    const firstOther = fid.indexOf(11);
    expect(firstOther).toBeGreaterThanOrEqual(8);
    expect(fid.slice(0, firstOther).every((v) => v === 10)).toBe(true);
    expect(fid.slice(firstOther).every((v) => v === 11)).toBe(true);
    expect(fid.length - firstOther).toBeGreaterThanOrEqual(8);
    expect(layer.fill.ll).toHaveLength(fid.length * 2);
    expect(layer.fill.ref).toHaveLength(fid.length * 2);
    expect(layer.fill.index.length % 3).toBe(0);
    expect(Math.min(...layer.fill.index)).toBe(0);
    expect(Math.max(...layer.fill.index)).toBe(fid.length - 1);
  });

  it('FE-ATLAS2-PAINT-508: the hole stays empty and every vertex refers to the centre of its own outline', () => {
    const idx = Array.from(layer.fill.index.slice(0, 24));
    // The hole's own vertices (4 to 7) never make up one triangle together.
    for (let i = 0; i < idx.length; i += 3) {
      expect(idx.slice(i, i + 3).every((v) => v >= 4)).toBe(false);
    }
    expect(layer.fill.ref[0]).toBeCloseTo(5 * RAD);
    expect(layer.fill.ref[1]).toBeCloseTo(5 * RAD);
    expect(layer.fill.ref[8 * 2]).toBeCloseTo(21 * RAD);
    expect(layer.fill.ref[12 * 2]).toBeCloseTo(31 * RAD);
    expect(layer.fill.ll[8 * 2]).toBeCloseTo(20 * RAD);
  });

  it('FE-ATLAS2-PAINT-509: draws every outline as coast when no border is shared', () => {
    expect(layer.borders.count).toBe(0);
    expect(layer.borders.seg).toHaveLength(0);
    // Outer square, hole, two parts (four sides each) and the sliver's two sides.
    expect(layer.coast.count).toBe(18);
    expect(layer.coast.seg).toHaveLength(18 * 4);
  });

  it('FE-ATLAS2-PAINT-510: grows its buffers for a country of many parts and keeps every part', () => {
    const grid = buildLayer(GRID, 'grid', 5, () => 7);
    const vertices = grid.fill.fid.length;
    // Four corners a square, past the 32768 the id buffer starts with.
    expect(vertices).toBe(GRID_SIDE * GRID_SIDE * 4);
    expect(vertices).toBeGreaterThan(1 << 15);
    expect(grid.fill.ll).toHaveLength(vertices * 2);
    expect(grid.fill.ref).toHaveLength(vertices * 2);
    expect(grid.fill.fid.every((v) => v === 7)).toBe(true);
    // Two triangles a square; reduce, since spread would overflow the argument list.
    expect(grid.fill.index.length).toBe(GRID_SIDE * GRID_SIDE * 6);
    expect(grid.fill.index.reduce((m, v) => Math.max(m, v), 0)).toBe(vertices - 1);
    // Every side of every square is coast: no two parts share one.
    expect(grid.coast.count).toBe(GRID_SIDE * GRID_SIDE * 4);
    expect(grid.borders.count).toBe(0);
  });
});
