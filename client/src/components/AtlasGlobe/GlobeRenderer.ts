/**
 * WebGL2 renderer of the Atlas globe. Owns the GPU state only: programs,
 * layer buffers, the status textures and the picking target. What to show
 * comes in through setStatus()/setLayer() and one draw() per frame.
 *
 * Colours live in two small textures indexed by feature id, so marking a
 * country rewrites four bytes instead of rebuilding geometry.
 */
import type { FrameParams } from './globeMath';
import type { BuiltLayer, FillMesh, LineMesh } from './globeMesh';
import { FILL_FS, FILL_VS, LINE_FS, LINE_VS, PICK_FS, RIM_FS, SKY_FS, SKY_VS } from './globeShaders';

const STATUS_TEX_W = 256;
const STATUS_TEX_H = 64;
export const MAX_FEATURES = STATUS_TEX_W * STATUS_TEX_H;

export type Rgb = [number, number, number];

export interface GlobeTheme {
  land: Rgb;
  ocean: Rgb;
  oceanDeep: Rgb;
  space0: Rgb;
  space1: Rgb;
  glow: Rgb;
  border: [number, number, number, number];
  coast: [number, number, number, number];
  regionBorder: [number, number, number, number];
  selection: [number, number, number, number];
  arc: [number, number, number, number];
  dark: boolean;
}

export interface ArcLayer {
  /** per segment: a.lon, a.lat, b.lon, b.lat, hA, hB, sA, sB */
  data: Float32Array;
  count: number;
  width: number;
}

export interface DrawState {
  frame: FrameParams;
  dpr: number;
  width: number;
  height: number;
  time: number;
  revealStart: number;
  hover: number;
  selected: number;
  ink: { id: number; lon: number; lat: number; radius: number } | null;
  regionAlpha: number;
  /** Countries whose regions show at full strength at every zoom (the regions view). */
  pinnedRegions?: ReadonlySet<string>;
  theme: GlobeTheme;
  arcs: ArcLayer[];
  arcProgress: number;
  /** Region layers to draw, by key. */
  regionKeys: string[];
  worldKey: string;
  selectedOutline: LineMesh | null;
  /** Unit vector to the sun in earth-fixed coordinates. */
  sun: [number, number, number];
  night: number;
}

interface Program {
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
  a: Record<string, number>;
}

interface GpuFill {
  vao: WebGLVertexArrayObject;
  pickVao: WebGLVertexArrayObject;
  count: number;
  buffers: WebGLBuffer[];
}

interface GpuLines {
  vao: WebGLVertexArrayObject;
  count: number;
  buffers: WebGLBuffer[];
}

interface GpuLayer {
  fill: GpuFill;
  coast: GpuLines;
  borders: GpuLines;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type) as WebGLShader;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Atlas globe shader failed: ${log ?? 'unknown'}`);
  }
  return s;
}

function link(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
  const prog = gl.createProgram() as WebGLProgram;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Atlas globe program failed: ${gl.getProgramInfoLog(prog) ?? 'unknown'}`);
  }
  const u: Program['u'] = {};
  const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(prog, i);
    if (info) u[info.name] = gl.getUniformLocation(prog, info.name);
  }
  const a: Program['a'] = {};
  const m = gl.getProgramParameter(prog, gl.ACTIVE_ATTRIBUTES) as number;
  for (let i = 0; i < m; i++) {
    const info = gl.getActiveAttrib(prog, i);
    if (info) a[info.name] = gl.getAttribLocation(prog, info.name);
  }
  return { prog, u, a };
}

/** How many region layers (a country at one detail) stay on the GPU at most. */
const MAX_REGION_LAYERS = 64;

export class GlobeRenderer {
  readonly gl: WebGL2RenderingContext;
  private fillP: Program;
  private pickP: Program;
  private lineP: Program;
  private skyP: Program;
  private rimP: Program;
  private quad: WebGLVertexArrayObject;
  private quadBuf: WebGLBuffer | null = null;
  private cornerBuf: WebGLBuffer;
  private statusTex: WebGLTexture;
  private fxTex: WebGLTexture;
  private status = new Uint8Array(MAX_FEATURES * 4);
  private fx = new Uint8Array(MAX_FEATURES * 4);
  private statusDirty = true;
  private ocean: GpuFill | null = null;
  private worlds = new Map<string, GpuLayer>();
  private regions = new Map<string, GpuLayer>();
  private arcs = new Map<ArcLayer, GpuLines>();
  private outline: { src: LineMesh; gpu: GpuLines } | null = null;
  private pickFbo: WebGLFramebuffer | null = null;
  private pickTex: WebGLTexture | null = null;
  private pickSize = [0, 0];
  private last: DrawState | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.fillP = link(gl, FILL_VS, FILL_FS);
    this.pickP = link(gl, FILL_VS, PICK_FS);
    this.lineP = link(gl, LINE_VS, LINE_FS);
    this.skyP = link(gl, SKY_VS, SKY_FS);
    this.rimP = link(gl, SKY_VS, RIM_FS);
    this.quad = this.makeQuad();
    this.cornerBuf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    this.statusTex = this.makeTex();
    this.fxTex = this.makeTex();
  }

  private makeTex(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, STATUS_TEX_W, STATUS_TEX_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  private makeQuad(): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(vao);
    const b = gl.createBuffer();
    this.quadBuf = b;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    for (const p of [this.skyP, this.rimP]) {
      const loc = p.a.a_pos;
      if (loc === undefined) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    return vao;
  }

  /** rgba: colour + fill strength. fx: hatch, reveal order (0..255), regions loaded, visited regions. */
  setStatus(
    id: number,
    rgba: [number, number, number, number],
    fx: [number, number, number, number] = [0, 0, 0, 0]
  ): void {
    if (id < 0 || id >= MAX_FEATURES) return;
    this.status.set(rgba, id * 4);
    this.fx.set(fx, id * 4);
    this.statusDirty = true;
  }

  clearStatus(from: number, to: number): void {
    this.status.fill(0, from * 4, to * 4);
    this.fx.fill(0, from * 4, to * 4);
    this.statusDirty = true;
  }

  private uploadFill(m: FillMesh): GpuFill {
    const gl = this.gl;
    const buffers: WebGLBuffer[] = [];
    const make = (data: Float32Array | Uint32Array, target: number): WebGLBuffer => {
      const b = gl.createBuffer() as WebGLBuffer;
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      buffers.push(b);
      return b;
    };
    const llB = make(m.ll, gl.ARRAY_BUFFER);
    const refB = make(m.ref, gl.ARRAY_BUFFER);
    const fidB = make(m.fid, gl.ARRAY_BUFFER);
    const idxB = make(m.index, gl.ELEMENT_ARRAY_BUFFER);
    const vaoFor = (p: Program): WebGLVertexArrayObject => {
      const vao = gl.createVertexArray() as WebGLVertexArrayObject;
      gl.bindVertexArray(vao);
      const bind = (name: string, buf: WebGLBuffer, size: number): void => {
        const loc = p.a[name];
        if (loc === undefined || loc < 0) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      };
      bind('a_ll', llB, 2);
      bind('a_ref', refB, 2);
      bind('a_fid', fidB, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxB);
      gl.bindVertexArray(null);
      return vao;
    };
    return { vao: vaoFor(this.fillP), pickVao: vaoFor(this.pickP), count: m.index.length, buffers };
  }

  private uploadLines(seg: Float32Array, count: number, stride: 4 | 8): GpuLines {
    const gl = this.gl;
    const p = this.lineP;
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.enableVertexAttribArray(p.a.a_corner);
    gl.vertexAttribPointer(p.a.a_corner, 2, gl.FLOAT, false, 0, 0);
    const b = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, seg, gl.STATIC_DRAW);
    const bytes = stride * 4;
    const attr = (name: string, offset: number): void => {
      const loc = p.a[name];
      if (loc === undefined || loc < 0) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, bytes, offset);
      gl.vertexAttribDivisor(loc, 1);
    };
    attr('a_a', 0);
    attr('a_b', 8);
    if (stride === 8) {
      attr('a_h', 16);
      attr('a_s', 24);
    }
    gl.bindVertexArray(null);
    return { vao, count, buffers: [b] };
  }

  private uploadLayer(l: BuiltLayer): GpuLayer {
    return {
      fill: this.uploadFill(l.fill),
      coast: this.uploadLines(l.coast.seg, l.coast.count, 4),
      borders: this.uploadLines(l.borders.seg, l.borders.count, 4),
    };
  }

  private freeLayer(g: GpuLayer | null): void {
    if (!g) return;
    const gl = this.gl;
    for (const part of [g.fill, g.coast, g.borders]) {
      for (const b of part.buffers) gl.deleteBuffer(b);
      gl.deleteVertexArray(part.vao);
    }
    gl.deleteVertexArray(g.fill.pickVao);
  }

  setOcean(m: FillMesh): void {
    this.ocean = this.uploadFill(m);
  }

  setWorld(key: string, l: BuiltLayer): void {
    const next = this.uploadLayer(l);
    this.freeLayer(this.worlds.get(key) ?? null);
    this.worlds.set(key, next);
  }

  hasWorld(key: string): boolean {
    return this.worlds.has(key);
  }

  /**
   * Keeps a country's regions on the GPU. Past MAX_REGION_LAYERS the ones held
   * longest go (never one of `inUse`, the layers drawn now): a long session
   * over many countries would otherwise keep every region it ever touched.
   * Gone ones come back from the browser cache when they are wanted again.
   */
  setRegion(key: string, l: BuiltLayer, inUse: ReadonlySet<string> = new Set()): void {
    const next = this.uploadLayer(l);
    this.freeLayer(this.regions.get(key) ?? null);
    this.regions.delete(key);
    this.regions.set(key, next);
    for (const old of [...this.regions.keys()]) {
      if (this.regions.size <= MAX_REGION_LAYERS) break;
      if (old === key || inUse.has(old)) continue;
      this.freeLayer(this.regions.get(old) ?? null);
      this.regions.delete(old);
    }
  }

  /** Marks a region layer as just used, so it is the last to go. */
  touchRegion(key: string): void {
    const layer = this.regions.get(key);
    if (!layer) return;
    this.regions.delete(key);
    this.regions.set(key, layer);
  }

  hasRegion(key: string): boolean {
    return this.regions.has(key);
  }

  private arcGpu(a: ArcLayer): GpuLines {
    let g = this.arcs.get(a);
    if (!g) {
      g = this.uploadLines(a.data, a.count, 8);
      this.arcs.set(a, g);
    }
    return g;
  }

  /** Frees the arc buffers of layers no longer drawn. */
  private pruneArcs(keep: ArcLayer[]): void {
    for (const [k, v] of this.arcs) {
      if (keep.includes(k)) continue;
      for (const b of v.buffers) this.gl.deleteBuffer(b);
      this.gl.deleteVertexArray(v.vao);
      this.arcs.delete(k);
    }
  }

  private outlineGpu(m: LineMesh): GpuLines {
    if (this.outline?.src === m) return this.outline.gpu;
    if (this.outline) {
      for (const b of this.outline.gpu.buffers) this.gl.deleteBuffer(b);
      this.gl.deleteVertexArray(this.outline.gpu.vao);
    }
    const gpu = this.uploadLines(m.seg, m.count, 4);
    this.outline = { src: m, gpu };
    return gpu;
  }

  private setProjection(p: Program, s: DrawState): void {
    const gl = this.gl;
    const f = s.frame;
    gl.uniform2f(p.u.u_center, f.centerLon, f.centerLat);
    gl.uniform1f(p.u.u_t, f.t);
    gl.uniform1f(p.u.u_scale, f.scale * s.dpr);
    gl.uniform2f(p.u.u_origin, f.originX * s.dpr, f.originY * s.dpr);
    gl.uniform2f(p.u.u_viewport, s.width * s.dpr, s.height * s.dpr);
  }

  private get world(): GpuLayer | null {
    return this.last ? (this.worlds.get(this.last.worldKey) ?? null) : null;
  }

  draw(s: DrawState): void {
    const gl = this.gl;
    this.last = s;
    const W = Math.round(s.width * s.dpr);
    const H = Math.round(s.height * s.dpr);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const th = s.theme;
    const f = s.frame;

    // Sky
    gl.useProgram(this.skyP.prog);
    gl.uniform2f(this.skyP.u.u_viewport, W, H);
    gl.uniform2f(this.skyP.u.u_globe, f.originX * s.dpr, f.originY * s.dpr);
    gl.uniform1f(this.skyP.u.u_radius, f.scale * s.dpr);
    gl.uniform1f(this.skyP.u.u_t, f.t);
    gl.uniform1f(this.skyP.u.u_time, s.time);
    gl.uniform3fv(this.skyP.u.u_space0, th.space0);
    gl.uniform3fv(this.skyP.u.u_space1, th.space1);
    gl.uniform3fv(this.skyP.u.u_glow, th.glow);
    gl.uniform1f(this.skyP.u.u_dark, th.dark ? 1 : 0);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (this.statusDirty) {
      gl.bindTexture(gl.TEXTURE_2D, this.statusTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, STATUS_TEX_W, STATUS_TEX_H, gl.RGBA, gl.UNSIGNED_BYTE, this.status);
      gl.bindTexture(gl.TEXTURE_2D, this.fxTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, STATUS_TEX_W, STATUS_TEX_H, gl.RGBA, gl.UNSIGNED_BYTE, this.fx);
      this.statusDirty = false;
    }

    // Fills
    const p = this.fillP;
    gl.useProgram(p.prog);
    this.setProjection(p, s);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.statusTex);
    gl.uniform1i(p.u.u_status, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fxTex);
    gl.uniform1i(p.u.u_fx, 1);
    gl.uniform3fv(p.u.u_land, th.land);
    gl.uniform3fv(p.u.u_ocean, th.ocean);
    gl.uniform3fv(p.u.u_oceanDeep, th.oceanDeep);
    gl.uniform1f(p.u.u_time, s.time);
    gl.uniform1f(p.u.u_revealStart, s.revealStart);
    gl.uniform1i(p.u.u_hover, s.hover);
    gl.uniform1i(p.u.u_selected, s.selected);
    gl.uniform1i(p.u.u_inkId, s.ink ? s.ink.id : -1);
    gl.uniform2f(p.u.u_inkLL, s.ink ? (s.ink.lon * Math.PI) / 180 : 0, s.ink ? (s.ink.lat * Math.PI) / 180 : 0);
    gl.uniform1f(p.u.u_inkR, s.ink ? s.ink.radius : 0);
    gl.uniform1f(p.u.u_dpr, s.dpr);
    gl.uniform1f(p.u.u_layerAlpha, 1);
    gl.uniform3fv(p.u.u_sun, s.sun);
    gl.uniform1f(p.u.u_night, s.night);
    gl.uniform1f(p.u.u_shadeMin, th.dark ? 0.42 : 0.82);
    // Dark mode lights a hovered country up; on near-white land in light mode it tints it blue.
    if (th.dark) gl.uniform4f(p.u.u_hoverTint, 1, 1, 1, 0.09);
    else gl.uniform4f(p.u.u_hoverTint, 0.42, 0.56, 0.82, 0.16);
    if (this.ocean) {
      gl.uniform1i(p.u.u_mode, 1);
      gl.bindVertexArray(this.ocean.vao);
      gl.drawElements(gl.TRIANGLES, this.ocean.count, gl.UNSIGNED_INT, 0);
    }
    // A pinned country's regions show whatever the zoom; the rest fade in with it.
    const pinnedKey = (k: string) => !!s.pinnedRegions?.has(k.slice(0, k.indexOf(':')));
    const fillAlpha = (k: string) => (pinnedKey(k) ? 1 : s.regionAlpha);
    const regionsOn = s.regionKeys.some((k) => this.regions.has(k) && fillAlpha(k) > 0.001);
    if (this.world) {
      gl.uniform1i(p.u.u_mode, 0);
      gl.uniform1f(p.u.u_dimBase, 1);
      gl.uniform1f(p.u.u_regionFade, s.regionAlpha);
      gl.bindVertexArray(this.world.fill.vao);
      gl.drawElements(gl.TRIANGLES, this.world.fill.count, gl.UNSIGNED_INT, 0);
    }
    if (regionsOn) {
      gl.uniform1i(p.u.u_mode, 2);
      for (const k of s.regionKeys) {
        const r = this.regions.get(k);
        if (!r) continue;
        gl.uniform1f(p.u.u_layerAlpha, fillAlpha(k));
        gl.bindVertexArray(r.fill.vao);
        gl.drawElements(gl.TRIANGLES, r.fill.count, gl.UNSIGNED_INT, 0);
      }
    }

    // Lines
    const lp = this.lineP;
    gl.useProgram(lp.prog);
    this.setProjection(lp, s);
    gl.uniform1f(lp.u.u_lift, 0);
    gl.uniform1f(lp.u.u_progress, 2);
    gl.uniform1f(lp.u.u_glow, 0);
    const lines = (g: GpuLines, color: number[], width: number): void => {
      if (!g.count) return;
      gl.uniform4fv(lp.u.u_color, color);
      gl.uniform1f(lp.u.u_width, width * s.dpr);
      gl.bindVertexArray(g.vao);
      gl.vertexAttrib2f(lp.a.a_h, 0, 0);
      gl.vertexAttrib2f(lp.a.a_s, 0, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, g.count);
    };
    if (regionsOn) {
      for (const k of s.regionKeys) {
        const r = this.regions.get(k);
        if (!r) continue;
        // Zoomed out, a pinned country's inner borders stay faint, so it does not turn into a web.
        const c = [...th.regionBorder];
        c[3] *= pinnedKey(k) ? Math.max(s.regionAlpha, 0.45) : s.regionAlpha;
        lines(r.borders, c, 0.7);
      }
    }
    if (this.world) {
      lines(this.world.borders, th.border, 0.8);
      lines(this.world.coast, th.coast, 0.9);
    }
    if (s.selectedOutline) {
      gl.uniform1f(lp.u.u_glow, 0.55);
      lines(this.outlineGpu(s.selectedOutline), th.selection, 1.8);
      gl.uniform1f(lp.u.u_glow, 0);
    }
    if (this.arcs.size > s.arcs.length) this.pruneArcs(s.arcs);
    if (s.arcs.length) {
      gl.uniform1f(lp.u.u_lift, 1);
      gl.uniform1f(lp.u.u_progress, s.arcProgress);
      for (const a of s.arcs) {
        const g = this.arcGpu(a);
        gl.uniform4fv(lp.u.u_color, th.arc);
        gl.uniform1f(lp.u.u_width, a.width * s.dpr);
        gl.uniform1f(lp.u.u_glow, 0.35);
        gl.bindVertexArray(g.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, g.count);
      }
      gl.uniform1f(lp.u.u_lift, 0);
    }

    // Rim light over the limb
    gl.useProgram(this.rimP.prog);
    gl.uniform2f(this.rimP.u.u_viewport, W, H);
    gl.uniform2f(this.rimP.u.u_globe, f.originX * s.dpr, f.originY * s.dpr);
    gl.uniform1f(this.rimP.u.u_radius, f.scale * s.dpr);
    gl.uniform1f(this.rimP.u.u_t, f.t);
    gl.uniform3fv(this.rimP.u.u_glow, th.glow);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /** Feature id under a CSS-pixel position, or -1. Renders an id pass of the last frame. */
  pick(x: number, y: number, includeRegions: boolean): number {
    const s = this.last;
    if (!s) return -1;
    const gl = this.gl;
    const W = Math.round(s.width * s.dpr);
    const H = Math.round(s.height * s.dpr);
    if (!this.pickFbo || this.pickSize[0] !== W || this.pickSize[1] !== H) {
      if (this.pickTex) gl.deleteTexture(this.pickTex);
      if (this.pickFbo) gl.deleteFramebuffer(this.pickFbo);
      this.pickTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.pickTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.pickFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.pickTex, 0);
      this.pickSize = [W, H];
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const p = this.pickP;
    gl.useProgram(p.prog);
    this.setProjection(p, s);
    if (this.world) {
      gl.bindVertexArray(this.world.fill.pickVao);
      gl.drawElements(gl.TRIANGLES, this.world.fill.count, gl.UNSIGNED_INT, 0);
    }
    if (includeRegions) {
      for (const k of s.regionKeys) {
        const r = this.regions.get(k);
        if (!r) continue;
        gl.bindVertexArray(r.fill.pickVao);
        gl.drawElements(gl.TRIANGLES, r.fill.count, gl.UNSIGNED_INT, 0);
      }
    }
    const px = new Uint8Array(4);
    gl.readPixels(Math.round(x * s.dpr), H - Math.round(y * s.dpr) - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    const id = px[0] + (px[1] << 8) + (px[2] << 16);
    return id - 1;
  }

  /**
   * Gives back everything this renderer put on the GPU. The context itself is
   * left alive: React mounts twice in development and the second engine takes
   * over the same canvas, so whatever stayed behind here would pile up on it
   * with every visit to the Atlas.
   */
  dispose(): void {
    const gl = this.gl;
    for (const w of this.worlds.values()) this.freeLayer(w);
    this.worlds.clear();
    for (const r of this.regions.values()) this.freeLayer(r);
    this.regions.clear();
    const freeLines = (l: GpuLines) => {
      for (const b of l.buffers) gl.deleteBuffer(b);
      gl.deleteVertexArray(l.vao);
    };
    if (this.ocean) {
      freeLines(this.ocean);
      gl.deleteVertexArray(this.ocean.pickVao);
      this.ocean = null;
    }
    for (const a of this.arcs.values()) freeLines(a);
    this.arcs.clear();
    if (this.outline) freeLines(this.outline.gpu);
    this.outline = null;
    if (this.pickTex) gl.deleteTexture(this.pickTex);
    if (this.pickFbo) gl.deleteFramebuffer(this.pickFbo);
    this.pickTex = null;
    this.pickFbo = null;
    gl.deleteTexture(this.statusTex);
    gl.deleteTexture(this.fxTex);
    gl.deleteVertexArray(this.quad);
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.cornerBuf);
    for (const p of [this.fillP, this.pickP, this.lineP, this.skyP, this.rimP]) gl.deleteProgram(p.prog);
  }
}
