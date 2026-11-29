// FE-ATLAS2-RENDER-001 to FE-ATLAS2-RENDER-040: the WebGL2 renderer of the Atlas globe, driven
// against a hand-written WebGL2 fake that records draws, uniforms and buffer lifetimes.
import { describe, expect, it } from 'vitest';

import { createFakeGl, GL, type FakeGl, type FakeGlOptions } from '../../../tests/helpers/fakeWebGl2';
import { GlobeRenderer, MAX_FEATURES, type ArcLayer, type DrawState, type GlobeTheme } from './GlobeRenderer';
import type { BuiltLayer, FillMesh, LineMesh } from './globeMesh';
import { FILL_FS, FILL_VS, LINE_FS, LINE_VS, PICK_FS, RIM_FS, SKY_FS, SKY_VS } from './globeShaders';

const DARK: GlobeTheme = {
  land: [0.19, 0.19, 0.2],
  ocean: [0.08, 0.08, 0.09],
  oceanDeep: [0.03, 0.03, 0.03],
  space0: [0.01, 0.01, 0.01],
  space1: [0.04, 0.04, 0.04],
  glow: [0.18, 0.18, 0.19],
  border: [0.05, 0.05, 0.06, 0.9],
  coast: [0.85, 0.85, 0.87, 0.14],
  regionBorder: [0.95, 0.95, 0.95, 0.5],
  selection: [1, 1, 1, 0.95],
  arc: [0.9, 0.9, 0.9, 0.8],
  dark: true,
};
const LIGHT: GlobeTheme = { ...DARK, dark: false };

function fill(tris: number): FillMesh {
  return {
    ll: new Float32Array(6),
    ref: new Float32Array(6),
    fid: new Float32Array(3),
    index: new Uint32Array(tris * 3),
  };
}

function lines(count: number): LineMesh {
  return { seg: new Float32Array(count * 4), count };
}

function layer(tris: number, coast: number, borders: number): BuiltLayer {
  return { fill: fill(tris), coast: lines(coast), borders: lines(borders) };
}

function arc(count: number, width = 2): ArcLayer {
  return { data: new Float32Array(count * 8), count, width };
}

function state(over: Partial<DrawState> = {}): DrawState {
  return {
    frame: { t: 0.25, k: 1, scale: 200, originX: 400, originY: 300, centerLon: 0.1, centerLat: 0.2 },
    dpr: 2,
    width: 800,
    height: 600,
    time: 1.5,
    revealStart: 0.75,
    hover: 3,
    selected: 7,
    ink: null,
    regionAlpha: 0,
    theme: DARK,
    arcs: [],
    arcProgress: 0.6,
    regionKeys: [],
    worldKey: 'w',
    selectedOutline: null,
    sun: [1, 0, 0],
    night: 0.5,
    ...over,
  };
}

function setup(opts: FakeGlOptions = {}): { fake: FakeGl; r: GlobeRenderer } {
  const fake = createFakeGl(opts);
  const r = new GlobeRenderer(fake.canvas());
  return { fake, r };
}

/** Fill draws with this triangle count. */
function fillDraws(fake: FakeGl, count: number) {
  return fake.drawsWith(FILL_FS).filter((d) => d.call === 'drawElements' && d.count === count);
}

function lineDraws(fake: FakeGl, instances: number) {
  return fake.drawsWith(LINE_FS).filter((d) => d.call === 'drawArraysInstanced' && d.instances === instances);
}

function deletedBuffers(fake: FakeGl): unknown[] {
  return fake.gl.deleteBuffer.mock.calls.map((c) => c[0]);
}

describe('GlobeRenderer setup', () => {
  it('FE-ATLAS2-RENDER-001: throws when the canvas has no WebGL2 context', () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
    expect(() => new GlobeRenderer(canvas)).toThrow('WebGL2 unavailable');
  });

  it('FE-ATLAS2-RENDER-002: asks for an opaque, antialiased webgl2 context', () => {
    const fake = createFakeGl();
    const canvas = fake.canvas();
    const r = new GlobeRenderer(canvas);
    expect(r.gl).toBe(fake.gl);
    expect(canvas.getContext).toHaveBeenCalledWith('webgl2', {
      antialias: true,
      alpha: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    });
  });

  it('FE-ATLAS2-RENDER-003: links the five programs from the right shader pairs', () => {
    const { fake } = setup();
    expect(fake.programs.map((p) => p.srcs)).toEqual([
      [FILL_VS, FILL_FS],
      [FILL_VS, PICK_FS],
      [LINE_VS, LINE_FS],
      [SKY_VS, SKY_FS],
      [SKY_VS, RIM_FS],
    ]);
    expect(fake.gl.linkProgram).toHaveBeenCalledTimes(5);
  });

  it('FE-ATLAS2-RENDER-004: makes two 256x64 nearest-filtered status textures', () => {
    const { fake } = setup();
    expect(fake.textures).toHaveLength(2);
    const sizes = fake.gl.texImage2D.mock.calls.map((c) => [c[3], c[4]]);
    expect(sizes).toEqual([
      [256, 64],
      [256, 64],
    ]);
    expect(fake.gl.texParameteri).toHaveBeenCalledWith(GL.TEXTURE_2D, GL.TEXTURE_MIN_FILTER, GL.NEAREST);
    expect(fake.gl.texParameteri).toHaveBeenCalledWith(GL.TEXTURE_2D, GL.TEXTURE_MAG_FILTER, GL.NEAREST);
    expect(MAX_FEATURES).toBe(256 * 64);
  });

  it('FE-ATLAS2-RENDER-005: a shader that fails to compile throws with its log and is deleted', () => {
    const fake = createFakeGl({ compileOk: (src) => src !== PICK_FS, shaderLog: 'syntax error at 3' });
    expect(() => new GlobeRenderer(fake.canvas())).toThrow('Atlas globe shader failed: syntax error at 3');
    expect(fake.gl.deleteShader).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-RENDER-006: a compile failure without a log says unknown', () => {
    const fake = createFakeGl({ compileOk: () => false, shaderLog: null });
    expect(() => new GlobeRenderer(fake.canvas())).toThrow('Atlas globe shader failed: unknown');
  });

  it('FE-ATLAS2-RENDER-007: a program that fails to link throws with its log, or unknown', () => {
    const withLog = createFakeGl({ linkOk: false, programLog: 'varying mismatch' });
    expect(() => new GlobeRenderer(withLog.canvas())).toThrow('Atlas globe program failed: varying mismatch');
    const noLog = createFakeGl({ linkOk: false, programLog: null });
    expect(() => new GlobeRenderer(noLog.canvas())).toThrow('Atlas globe program failed: unknown');
  });

  it('FE-ATLAS2-RENDER-008: binds the full-screen quad for the sky and the rim', () => {
    const { fake } = setup();
    // a_pos is attribute 0 of both SKY_VS programs, set up once inside the quad VAO each.
    const quadAttr = fake.gl.vertexAttribPointer.mock.calls.filter((c) => c[0] === 0 && c[1] === 2 && c[4] === 0);
    expect(quadAttr.length).toBeGreaterThanOrEqual(2);
    const quadData = fake.buffers.find((b) => b.data instanceof Float32Array && b.data.length === 8);
    expect(Array.from(quadData?.data as Float32Array)).toEqual([-1, -1, 1, -1, -1, 1, 1, 1]);
  });

  it('FE-ATLAS2-RENDER-009: skips attributes a compiler dropped or placed at -1', () => {
    const { fake, r } = setup({
      attribLocation: (fs, name, i) => {
        if (fs === RIM_FS && name === 'a_pos') return null;
        if (fs === PICK_FS && name === 'a_ref') return -1;
        if (fs === LINE_FS && name === 'a_h') return null;
        if (fs === LINE_FS && name === 'a_s') return -1;
        return i;
      },
    });
    expect(fake.programWith(RIM_FS).attribs).toEqual([]);
    r.setWorld('w', layer(2, 1, 1));
    r.draw(state({ arcs: [arc(3)] }));
    expect(fake.gl.enableVertexAttribArray.mock.calls.some((c) => c[0] === -1)).toBe(false);
    expect(fake.gl.vertexAttribPointer.mock.calls.some((c) => c[0] === -1)).toBe(false);
    // Only a_a and a_b get a divisor once a_h and a_s are gone.
    const line = fake.programWith(LINE_FS);
    const divisorLocs = new Set(fake.gl.vertexAttribDivisor.mock.calls.map((c) => c[0]));
    expect(divisorLocs).toEqual(new Set([line.attribLoc.get('a_a'), line.attribLoc.get('a_b')]));
  });
});

describe('GlobeRenderer draw', () => {
  it('FE-ATLAS2-RENDER-010: sets every uniform it uses on a location its shaders declare', () => {
    const { fake, r } = setup();
    r.setOcean(fill(5));
    r.setWorld('w', layer(2, 1, 1));
    r.setRegion('DE', layer(4, 1, 1));
    r.draw(
      state({
        regionAlpha: 1,
        regionKeys: ['DE'],
        arcs: [arc(2)],
        selectedOutline: lines(2),
        ink: { id: 1, lon: 0, lat: 0, radius: 1 },
      })
    );
    const methods = [
      fake.gl.uniform1f,
      fake.gl.uniform1i,
      fake.gl.uniform2f,
      fake.gl.uniform4f,
      fake.gl.uniform3fv,
      fake.gl.uniform4fv,
    ];
    for (const m of methods) {
      for (const call of m.mock.calls) expect(call[0]).toBeDefined();
    }
  });

  it('FE-ATLAS2-RENDER-011: sizes the viewport in device pixels and draws the sky first', () => {
    const { fake, r } = setup();
    r.draw(state({ width: 800.4, height: 600, dpr: 2 }));
    expect(fake.gl.viewport).toHaveBeenCalledWith(0, 0, 1601, 1200);
    expect(fake.enabled.has(GL.BLEND)).toBe(true);
    expect(fake.enabled.has(GL.DEPTH_TEST)).toBe(false);
    const first = fake.draws[0];
    expect(first.program?.srcs[1]).toBe(SKY_FS);
    expect(first.call).toBe('drawArrays');
    expect(first.mode).toBe(GL.TRIANGLE_STRIP);
    expect(first.count).toBe(4);
    expect(first.values.u_viewport).toEqual([1601, 1200]);
    expect(first.values.u_globe).toEqual([800, 600]);
    expect(first.values.u_radius).toBe(400);
    expect(first.values.u_t).toBe(0.25);
    expect(first.values.u_time).toBe(1.5);
    expect(first.values.u_space0).toEqual(DARK.space0);
    expect(first.values.u_space1).toEqual(DARK.space1);
    expect(first.values.u_dark).toBe(1);
  });

  it('FE-ATLAS2-RENDER-012: draws the rim last, over the limb, and unbinds the VAO', () => {
    const { fake, r } = setup();
    r.draw(state());
    const last = fake.draws[fake.draws.length - 1];
    expect(last.program?.srcs[1]).toBe(RIM_FS);
    expect(last.values.u_glow).toEqual(DARK.glow);
    expect(last.values.u_radius).toBe(400);
    expect(fake.gl.bindVertexArray).toHaveBeenLastCalledWith(null);
  });

  it('FE-ATLAS2-RENDER-013: passes the projection to the fill program in device pixels', () => {
    const { fake, r } = setup();
    r.setOcean(fill(5));
    r.draw(state());
    const [ocean] = fillDraws(fake, 15);
    expect(ocean.values.u_center).toEqual([0.1, 0.2]);
    expect(ocean.values.u_scale).toBe(400);
    expect(ocean.values.u_origin).toEqual([800, 600]);
    expect(ocean.values.u_viewport).toEqual([1600, 1200]);
    expect(ocean.values.u_status).toBe(0);
    expect(ocean.values.u_fx).toBe(1);
    expect(ocean.values.u_hover).toBe(3);
    expect(ocean.values.u_selected).toBe(7);
    expect(ocean.values.u_revealStart).toBe(0.75);
    expect(ocean.values.u_sun).toEqual([1, 0, 0]);
    expect(ocean.values.u_night).toBe(0.5);
    expect(ocean.values.u_dpr).toBe(2);
  });

  it('FE-ATLAS2-RENDER-014: draws the ocean in mode 1 only once it is set', () => {
    const { fake, r } = setup();
    r.draw(state());
    expect(fake.drawsWith(FILL_FS)).toHaveLength(0);
    r.setOcean(fill(5));
    r.draw(state());
    const ocean = fillDraws(fake, 15);
    expect(ocean).toHaveLength(1);
    expect(ocean[0].values.u_mode).toBe(1);
    expect(ocean[0].mode).toBe(GL.TRIANGLES);
  });

  it('FE-ATLAS2-RENDER-015: dark mode lights a hovered country up and keeps the limb darker', () => {
    const { fake, r } = setup();
    r.setOcean(fill(1));
    r.draw(state({ theme: DARK }));
    const [d] = fillDraws(fake, 3);
    expect(d.values.u_shadeMin).toBe(0.42);
    expect(d.values.u_hoverTint).toEqual([1, 1, 1, 0.09]);
  });

  it('FE-ATLAS2-RENDER-016: light mode tints a hovered country blue and keeps the limb bright', () => {
    const { fake, r } = setup();
    r.setOcean(fill(1));
    r.draw(state({ theme: LIGHT }));
    const [d] = fillDraws(fake, 3);
    expect(d.values.u_shadeMin).toBe(0.82);
    expect(d.values.u_hoverTint).toEqual([0.42, 0.56, 0.82, 0.16]);
    expect(fake.drawsWith(SKY_FS)[0].values.u_dark).toBe(0);
  });

  it('FE-ATLAS2-RENDER-017: hands the ink spot over in radians, or a neutral one without ink', () => {
    const { fake, r } = setup();
    r.setOcean(fill(1));
    r.draw(state({ ink: { id: 42, lon: 180, lat: -90, radius: 0.3 } }));
    r.draw(state({ ink: null }));
    const [withInk, without] = fillDraws(fake, 3);
    expect(withInk.values.u_inkId).toBe(42);
    const [inkLon, inkLat] = withInk.values.u_inkLL as number[];
    expect(inkLon).toBeCloseTo(Math.PI);
    expect(inkLat).toBeCloseTo(-Math.PI / 2);
    expect(withInk.values.u_inkR).toBe(0.3);
    expect(without.values.u_inkId).toBe(-1);
    expect(without.values.u_inkLL).toEqual([0, 0]);
    expect(without.values.u_inkR).toBe(0);
  });
});

describe('GlobeRenderer status textures', () => {
  it('FE-ATLAS2-RENDER-018: uploads status and fx once at the first draw, then only when dirty', () => {
    const { fake, r } = setup();
    r.draw(state());
    expect(fake.statusUploads).toHaveLength(2);
    r.draw(state());
    expect(fake.statusUploads).toHaveLength(2);
  });

  it('FE-ATLAS2-RENDER-019: writes a feature colour and effects at its four bytes', () => {
    const { fake, r } = setup();
    r.draw(state());
    r.setStatus(3, [10, 20, 30, 40], [1, 2, 3, 4]);
    r.draw(state());
    const [status, fx] = fake.statusUploads.slice(2);
    expect(Array.from(status.slice(12, 16))).toEqual([10, 20, 30, 40]);
    expect(Array.from(fx.slice(12, 16))).toEqual([1, 2, 3, 4]);
    expect(status.length).toBe(MAX_FEATURES * 4);
  });

  it('FE-ATLAS2-RENDER-020: leaves the effects empty when only a colour is given', () => {
    const { fake, r } = setup();
    r.setStatus(5, [9, 9, 9, 255], [7, 7, 7, 7]);
    r.setStatus(5, [1, 2, 3, 4]);
    r.draw(state());
    const [status, fx] = fake.statusUploads;
    expect(Array.from(status.slice(20, 24))).toEqual([1, 2, 3, 4]);
    expect(Array.from(fx.slice(20, 24))).toEqual([0, 0, 0, 0]);
  });

  it('FE-ATLAS2-RENDER-021: ignores ids outside the texture without marking it dirty', () => {
    const { fake, r } = setup();
    r.draw(state());
    r.setStatus(-1, [1, 1, 1, 1]);
    r.setStatus(MAX_FEATURES, [1, 1, 1, 1]);
    r.draw(state());
    expect(fake.statusUploads).toHaveLength(2);
  });

  it('FE-ATLAS2-RENDER-022: clearStatus zeroes a range of ids and re-uploads', () => {
    const { fake, r } = setup();
    r.setStatus(1, [1, 1, 1, 1], [1, 1, 1, 1]);
    r.setStatus(2, [2, 2, 2, 2], [2, 2, 2, 2]);
    r.setStatus(4, [4, 4, 4, 4], [4, 4, 4, 4]);
    r.draw(state());
    r.clearStatus(1, 3);
    r.draw(state());
    const [status, fx] = fake.statusUploads.slice(2);
    expect(Array.from(status.slice(4, 12))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(Array.from(fx.slice(4, 12))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(Array.from(status.slice(16, 20))).toEqual([4, 4, 4, 4]);
  });
});

describe('GlobeRenderer world layers', () => {
  it('FE-ATLAS2-RENDER-023: draws the world named by the frame, in mode 0 with its lines', () => {
    const { fake, r } = setup();
    expect(r.hasWorld('w')).toBe(false);
    r.setWorld('w', layer(2, 3, 4));
    expect(r.hasWorld('w')).toBe(true);
    r.draw(state({ regionAlpha: 0.4 }));
    const [world] = fillDraws(fake, 6);
    expect(world.values.u_mode).toBe(0);
    expect(world.values.u_dimBase).toBe(1);
    expect(world.values.u_regionFade).toBe(0.4);
    const [borders] = lineDraws(fake, 4);
    expect(borders.values.u_color).toEqual(DARK.border);
    expect(borders.values.u_width).toBeCloseTo(1.6);
    expect(borders.values.u_lift).toBe(0);
    expect(borders.values.u_progress).toBe(2);
    const [coast] = lineDraws(fake, 3);
    expect(coast.values.u_color).toEqual(DARK.coast);
    expect(coast.values.u_width).toBeCloseTo(1.8);
    expect(coast.count).toBe(6);
  });

  it('FE-ATLAS2-RENDER-024: draws no world when the frame names one that is not loaded', () => {
    const { fake, r } = setup();
    r.setWorld('w', layer(2, 3, 4));
    r.draw(state({ worldKey: 'w-fine' }));
    expect(fillDraws(fake, 6)).toHaveLength(0);
    expect(fake.drawsWith(LINE_FS)).toHaveLength(0);
  });

  it('FE-ATLAS2-RENDER-025: skips a line mesh without segments', () => {
    const { fake, r } = setup();
    r.setWorld('w', layer(2, 0, 4));
    r.draw(state());
    const instanced = fake.drawsWith(LINE_FS);
    expect(instanced).toHaveLength(1);
    expect(instanced[0].instances).toBe(4);
  });

  it('FE-ATLAS2-RENDER-026: replacing a world frees the old one after the new one is up', () => {
    const { fake, r } = setup();
    const first = layer(2, 3, 4);
    r.setWorld('w', first);
    const oldBuffers = [
      fake.bufferOf(first.fill.ll),
      fake.bufferOf(first.fill.index),
      fake.bufferOf(first.coast.seg),
      fake.bufferOf(first.borders.seg),
    ];
    const second = layer(1, 1, 1);
    r.setWorld('w', second);
    const deleted = deletedBuffers(fake);
    for (const b of oldBuffers) expect(deleted).toContain(b);
    expect(deleted).not.toContain(fake.bufferOf(second.fill.ll));
    // fill, pick, coast and border VAOs of the old layer.
    expect(fake.gl.deleteVertexArray).toHaveBeenCalledTimes(4);
    r.draw(state());
    expect(fillDraws(fake, 3)).toHaveLength(1);
  });

  it('FE-ATLAS2-RENDER-027: uploads fill attributes with the element buffer bound to the VAO', () => {
    const { fake, r } = setup();
    const l = layer(2, 1, 1);
    r.setWorld('w', l);
    expect(fake.gl.bufferData).toHaveBeenCalledWith(GL.ELEMENT_ARRAY_BUFFER, l.fill.index, GL.STATIC_DRAW);
    expect(fake.gl.bufferData).toHaveBeenCalledWith(GL.ARRAY_BUFFER, l.fill.fid, GL.STATIC_DRAW);
    const fillProg = fake.programWith(FILL_FS);
    expect(fake.gl.vertexAttribPointer).toHaveBeenCalledWith(fillProg.attribLoc.get('a_fid'), 1, GL.FLOAT, false, 0, 0);
  });
});

describe('GlobeRenderer region layers', () => {
  it('FE-ATLAS2-RENDER-028: draws loaded regions in mode 2 over the world with faded borders', () => {
    const { fake, r } = setup();
    r.setWorld('w', layer(1, 0, 0));
    r.setRegion('DE', layer(4, 1, 5));
    expect(r.hasRegion('DE')).toBe(true);
    r.draw(state({ regionAlpha: 0.5, regionKeys: ['FR', 'DE'] }));
    const [region] = fillDraws(fake, 12);
    expect(region.values.u_mode).toBe(2);
    expect(region.values.u_layerAlpha).toBe(0.5);
    const [borders] = lineDraws(fake, 5);
    expect(borders.values.u_color).toEqual([0.95, 0.95, 0.95, 0.25]);
    expect(borders.values.u_width).toBeCloseTo(1.4);
    // The theme is not changed by the fade.
    expect(DARK.regionBorder[3]).toBe(0.5);
  });

  it('FE-ATLAS2-RENDER-049: a pinned country draws its regions in full while zoomed out, with faint inner borders', () => {
    const { fake, r } = setup();
    r.setRegion('DE:r0', layer(4, 1, 5));
    r.draw(state({ regionAlpha: 0, regionKeys: ['DE:r0'], pinnedRegions: new Set(['DE']) }));
    const [region] = fillDraws(fake, 12);
    expect(region.values.u_mode).toBe(2);
    expect(region.values.u_layerAlpha).toBe(1);
    const [borders] = lineDraws(fake, 5);
    expect((borders.values.u_color as number[])[3]).toBeCloseTo(DARK.regionBorder[3] * 0.45);
  });

  it('FE-ATLAS2-RENDER-029: does not draw regions faded out below the threshold', () => {
    const { fake, r } = setup();
    r.setRegion('DE', layer(4, 1, 5));
    r.draw(state({ regionAlpha: 0.0005, regionKeys: ['DE'] }));
    expect(fillDraws(fake, 12)).toHaveLength(0);
    expect(lineDraws(fake, 5)).toHaveLength(0);
  });

  it('FE-ATLAS2-RENDER-030: does not switch to region mode when none of the keys is loaded', () => {
    const { fake, r } = setup();
    r.setOcean(fill(1));
    r.draw(state({ regionAlpha: 1, regionKeys: ['FR'] }));
    expect(fake.drawsWith(FILL_FS).every((d) => d.values.u_mode !== 2)).toBe(true);
    expect(fake.drawsWith(FILL_FS)[0].values.u_layerAlpha).toBe(1);
  });

  it('FE-ATLAS2-RENDER-031: replacing a region frees the old layer and keeps one entry', () => {
    const { fake, r } = setup();
    const first = layer(4, 1, 1);
    r.setRegion('DE', first);
    r.setRegion('DE', layer(2, 1, 1));
    expect(deletedBuffers(fake)).toContain(fake.bufferOf(first.fill.index));
    r.draw(state({ regionAlpha: 1, regionKeys: ['DE'] }));
    expect(fillDraws(fake, 12)).toHaveLength(0);
    expect(fillDraws(fake, 6)).toHaveLength(1);
  });

  it('FE-ATLAS2-RENDER-032: past 64 region layers drops the one held longest', () => {
    const { fake, r } = setup();
    const oldest = layer(1, 1, 1);
    r.setRegion('r0', oldest);
    for (let i = 1; i <= 64; i++) r.setRegion(`r${i}`, layer(1, 1, 1));
    expect(r.hasRegion('r0')).toBe(false);
    expect(r.hasRegion('r1')).toBe(true);
    expect(r.hasRegion('r64')).toBe(true);
    expect(deletedBuffers(fake)).toContain(fake.bufferOf(oldest.fill.ll));
  });

  it('FE-ATLAS2-RENDER-033: never drops a region in use, the next oldest goes instead', () => {
    const { r } = setup();
    for (let i = 0; i < 64; i++) r.setRegion(`r${i}`, layer(1, 1, 1));
    r.setRegion('r64', layer(1, 1, 1), new Set(['r0']));
    expect(r.hasRegion('r0')).toBe(true);
    expect(r.hasRegion('r1')).toBe(false);
    expect(r.hasRegion('r64')).toBe(true);
  });

  it('FE-ATLAS2-RENDER-034: touching a region makes it the last to go; an unknown key is a no-op', () => {
    const { r } = setup();
    for (let i = 0; i < 64; i++) r.setRegion(`r${i}`, layer(1, 1, 1));
    r.touchRegion('r0');
    r.touchRegion('nope');
    expect(r.hasRegion('nope')).toBe(false);
    r.setRegion('r64', layer(1, 1, 1));
    expect(r.hasRegion('r0')).toBe(true);
    expect(r.hasRegion('r1')).toBe(false);
  });
});

describe('GlobeRenderer outline and arcs', () => {
  it('FE-ATLAS2-RENDER-035: draws the selected outline glowing, uploading it once per mesh', () => {
    const { fake, r } = setup();
    const outline = lines(7);
    r.draw(state({ selectedOutline: outline }));
    r.draw(state({ selectedOutline: outline }));
    const uploads = fake.gl.bufferData.mock.calls.filter((c) => c[1] === outline.seg);
    expect(uploads).toHaveLength(1);
    const draws = lineDraws(fake, 7);
    expect(draws).toHaveLength(2);
    expect(draws[0].values.u_glow).toBe(0.55);
    expect(draws[0].values.u_color).toEqual(DARK.selection);
    expect(draws[0].values.u_width).toBeCloseTo(3.6);
    expect(fake.programWith(LINE_FS).values.u_glow).toBe(0);
  });

  it('FE-ATLAS2-RENDER-036: a new outline frees the buffer of the previous one', () => {
    const { fake, r } = setup();
    const a = lines(7);
    r.draw(state({ selectedOutline: a }));
    const aBuffer = fake.bufferOf(a.seg);
    expect(deletedBuffers(fake)).not.toContain(aBuffer);
    const b = lines(9);
    r.draw(state({ selectedOutline: b }));
    expect(deletedBuffers(fake)).toContain(aBuffer);
    expect(lineDraws(fake, 9)).toHaveLength(1);
  });

  it('FE-ATLAS2-RENDER-037: draws arcs lifted with their progress, width and glow', () => {
    const { fake, r } = setup();
    const a = arc(5, 3);
    r.draw(state({ arcs: [a], arcProgress: 0.6 }));
    const [d] = lineDraws(fake, 5);
    expect(d.values.u_lift).toBe(1);
    expect(d.values.u_progress).toBe(0.6);
    expect(d.values.u_glow).toBe(0.35);
    expect(d.values.u_width).toBe(6);
    expect(d.values.u_color).toEqual(DARK.arc);
    expect(fake.programWith(LINE_FS).values.u_lift).toBe(0);
    // An arc carries heights and progress too: stride of eight floats, four attributes per instance.
    const line = fake.programWith(LINE_FS);
    expect(fake.gl.vertexAttribPointer).toHaveBeenCalledWith(line.attribLoc.get('a_s'), 2, GL.FLOAT, false, 32, 24);
    expect(fake.gl.vertexAttribDivisor).toHaveBeenCalledWith(line.attribLoc.get('a_h'), 1);
  });

  it('FE-ATLAS2-RENDER-038: keeps an arc on the GPU across frames and frees the ones no longer drawn', () => {
    const { fake, r } = setup();
    const keep = arc(5);
    const gone = arc(6);
    r.draw(state({ arcs: [keep, gone] }));
    r.draw(state({ arcs: [keep] }));
    r.draw(state({ arcs: [keep] }));
    expect(fake.gl.bufferData.mock.calls.filter((c) => c[1] === keep.data)).toHaveLength(1);
    const deleted = deletedBuffers(fake);
    expect(deleted).toContain(fake.bufferOf(gone.data));
    expect(deleted).not.toContain(fake.bufferOf(keep.data));
    expect(lineDraws(fake, 5)).toHaveLength(3);
    expect(lineDraws(fake, 6)).toHaveLength(1);
  });
});

describe('GlobeRenderer picking', () => {
  it('FE-ATLAS2-RENDER-039: returns -1 before any frame was drawn', () => {
    const { fake, r } = setup({ pixel: [9, 0, 0, 255] });
    expect(r.pick(10, 10, true)).toBe(-1);
    expect(fake.framebuffers).toHaveLength(0);
  });

  it('FE-ATLAS2-RENDER-040: decodes the id under the pointer from the pick pass', () => {
    const { fake, r } = setup({ pixel: [5, 1, 0, 255] });
    r.setWorld('w', layer(2, 1, 1));
    r.draw(state());
    expect(r.pick(10.2, 20.4, false)).toBe(5 + 256 - 1);
    expect(fake.gl.readPixels).toHaveBeenCalledWith(
      20,
      1200 - 41 - 1,
      1,
      1,
      GL.RGBA,
      GL.UNSIGNED_BYTE,
      expect.any(Uint8Array)
    );
    const picks = fake.drawsWith(PICK_FS);
    expect(picks).toHaveLength(1);
    expect(picks[0].count).toBe(6);
    expect(picks[0].framebuffer).toBe(fake.framebuffers[0]);
    expect(picks[0].values.u_scale).toBe(400);
    expect(fake.gl.bindFramebuffer).toHaveBeenLastCalledWith(GL.FRAMEBUFFER, null);
    expect(fake.enabled.has(GL.BLEND)).toBe(true);
    expect(fake.gl.clearColor).toHaveBeenCalledWith(0, 0, 0, 0);
  });

  it('FE-ATLAS2-RENDER-041: answers -1 on empty sea', () => {
    const { r } = setup();
    r.draw(state());
    expect(r.pick(1, 1, true)).toBe(-1);
  });

  it('FE-ATLAS2-RENDER-042: reuses the pick target while the size holds and rebuilds it on resize', () => {
    const { fake, r } = setup();
    r.draw(state());
    r.pick(1, 1, false);
    r.pick(2, 2, false);
    expect(fake.framebuffers).toHaveLength(1);
    expect(fake.gl.deleteFramebuffer).not.toHaveBeenCalled();
    const firstTex = fake.textures[fake.textures.length - 1];
    r.draw(state({ width: 400 }));
    r.pick(1, 1, false);
    expect(fake.framebuffers).toHaveLength(2);
    expect(fake.gl.deleteFramebuffer).toHaveBeenCalledWith(fake.framebuffers[0]);
    expect(fake.gl.deleteTexture).toHaveBeenCalledWith(firstTex);
    const sized = fake.gl.texImage2D.mock.calls.map((c) => [c[3], c[4]]);
    expect(sized).toContainEqual([1600, 1200]);
    expect(sized).toContainEqual([800, 1200]);
  });

  it('FE-ATLAS2-RENDER-043: draws loaded regions into the pick pass only when asked to', () => {
    const { fake, r } = setup();
    r.setWorld('w', layer(2, 1, 1));
    r.setRegion('DE', layer(4, 1, 1));
    r.draw(state({ regionKeys: ['DE', 'FR'], regionAlpha: 1 }));
    r.pick(1, 1, false);
    expect(fake.drawsWith(PICK_FS).map((d) => d.count)).toEqual([6]);
    r.pick(1, 1, true);
    expect(fake.drawsWith(PICK_FS).map((d) => d.count)).toEqual([6, 6, 12]);
  });

  it('FE-ATLAS2-RENDER-044: picks without a world when the frame names none that is loaded', () => {
    const { fake, r } = setup({ pixel: [3, 0, 0, 255] });
    r.draw(state({ worldKey: 'none' }));
    expect(r.pick(1, 1, false)).toBe(2);
    expect(fake.drawsWith(PICK_FS)).toHaveLength(0);
  });
});

describe('GlobeRenderer dispose', () => {
  it('FE-ATLAS2-RENDER-045: frees every world and region layer and forgets them', () => {
    const { fake, r } = setup();
    const w = layer(2, 1, 1);
    const reg = layer(3, 1, 1);
    r.setWorld('w', w);
    r.setRegion('DE', reg);
    r.dispose();
    expect(r.hasWorld('w')).toBe(false);
    expect(r.hasRegion('DE')).toBe(false);
    const deleted = deletedBuffers(fake);
    expect(deleted).toContain(fake.bufferOf(w.fill.ll));
    expect(deleted).toContain(fake.bufferOf(reg.borders.seg));
    // World and region: fill, pick, coast and borders each; then the quad.
    expect(fake.gl.deleteVertexArray).toHaveBeenCalledTimes(9);
  });

  it('FE-ATLAS2-RENDER-048: gives back the programs, textures and shared buffers too, so a revisit leaks nothing', () => {
    const { fake, r } = setup();
    r.dispose();
    expect(fake.gl.deleteProgram).toHaveBeenCalledTimes(5);
    // The status and fx textures; no pick texture before the first pick.
    expect(fake.gl.deleteTexture).toHaveBeenCalledTimes(2);
    expect(fake.gl.deleteFramebuffer).not.toHaveBeenCalled();
    expect(fake.gl.deleteBuffer).toHaveBeenCalledTimes(2);
  });
});

describe('globe shaders', () => {
  it('FE-ATLAS2-RENDER-046: every shader is GLSL ES 3.00 with high precision', () => {
    for (const src of [FILL_VS, FILL_FS, PICK_FS, LINE_VS, LINE_FS, SKY_VS, SKY_FS, RIM_FS]) {
      expect(src.startsWith('#version 300 es\n')).toBe(true);
      expect(src).toContain('precision highp float;');
    }
  });

  it('FE-ATLAS2-RENDER-047: the fill and line vertex shaders share the projection the picker relies on', () => {
    for (const src of [FILL_VS, LINE_VS]) {
      expect(src).toContain('vec4 project(vec2 ll, vec2 ref)');
      expect(src).toContain('uniform vec2 u_center;');
    }
    // pick() subtracts one again: id 0 stays "nothing here".
    expect(PICK_FS).toContain('int id = v_fid + 1;');
  });
});
