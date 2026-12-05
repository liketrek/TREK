import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { buildLayer, buildOcean, densify, tessellate } from './globeMesh';

/** Two squares sharing one edge, as TopoJSON with that edge stored once. */
const TWO_SQUARES: Topology = {
  type: 'Topology',
  arcs: [
    [
      [10, 0],
      [10, 10],
    ], // shared
    [
      [10, 10],
      [0, 10],
      [0, 0],
      [10, 0],
    ],
    [
      [10, 0],
      [20, 0],
      [20, 10],
      [10, 10],
    ],
  ],
  objects: {
    countries: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: 0, arcs: [[0, 1]] },
        { type: 'Polygon', id: 1, arcs: [[~0, 2]] },
      ],
    },
  },
};

describe('globeMesh', () => {
  it('splits triangles until every edge is short enough', () => {
    const coords = [0, 0, 40, 0, 0, 40];
    const tris = tessellate(coords, [0, 1, 2], 8);
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
      for (const [p, q] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        expect(Math.hypot(coords[p * 2] - coords[q * 2], coords[p * 2 + 1] - coords[q * 2 + 1])).toBeLessThanOrEqual(
          8 + 1e-9
        );
      }
    }
    expect(tris.length / 3).toBeGreaterThan(10);
  });

  it('densifies lines without moving their ends', () => {
    const d = densify(
      [
        [0, 0],
        [10, 0],
      ],
      2
    );
    expect(d).toHaveLength(6);
    expect(d[0]).toEqual([0, 0]);
    expect(d[5]).toEqual([10, 0]);
  });

  it('builds fills with the right ids and the shared border once', () => {
    const layer = buildLayer(TWO_SQUARES, 'countries', 100, (n) => 40 + n);
    const ids = new Set(Array.from(layer.fill.fid));
    expect(ids).toEqual(new Set([40, 41]));
    expect(layer.fill.index.length % 3).toBe(0);
    // The shared edge is one border segment, the outline is the coast.
    expect(layer.borders.count).toBe(1);
    expect(layer.coast.count).toBeGreaterThanOrEqual(6);
    // Everything leaves in radians.
    expect(Math.max(...Array.from(layer.fill.ll))).toBeLessThanOrEqual((20 * Math.PI) / 180 + 1e-6);
  });

  it('covers the whole sphere with the ocean grid', () => {
    const o = buildOcean(30);
    expect(o.index.length).toBe((360 / 30) * (180 / 30) * 6);
  });
});
