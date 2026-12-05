/**
 * Country and region names over the globe. A small pool of absolutely placed
 * elements moved with transform only; the largest countries win when two
 * labels would overlap.
 */
import type { GlobeEngine } from './GlobeEngine';

export interface GlobeLabel {
  el: HTMLDivElement;
  key: string;
}

interface Candidate {
  key: string;
  text: string;
  x: number;
  y: number;
  rank: number;
  region: boolean;
  fade: number;
}

const MAX_LABELS = 150;
const MAX_REGION_LABELS = 120;
/**
 * Region names start here, well after the region fills have faded in: on a
 * phone at 14, on a wider screen, which shows far more at once, only at 18.
 */
const REGION_LABEL_ZOOM_PHONE = 14;
const REGION_LABEL_ZOOM_WIDE = 18;
/** The width below which the globe counts as on a phone, as GlobeEngine lays it out. */
const NARROW_WIDTH = 640;

function minAreaFor(zoom: number): number {
  // Square degrees a country needs before its name shows at this zoom.
  return 700 / Math.pow(zoom, 2.4);
}

export function placeLabels(
  host: HTMLDivElement,
  pool: GlobeLabel[],
  engine: GlobeEngine,
  labelFor: (a2: string) => string | null,
  labelRegionsOf?: (a2: string) => boolean
): void {
  const m = engine.manifest;
  if (!m) return;
  const zoom = engine.zoom;
  const { width } = engine.vp;
  const cands: Candidate[] = [];

  const regionsOn = zoom >= (width < NARROW_WIDTH ? REGION_LABEL_ZOOM_PHONE : REGION_LABEL_ZOOM_WIDE);
  const named = regionsOn ? regionCandidates(engine, cands) : new Set<string>();
  countryCandidates(engine, cands, named, labelFor, labelRegionsOf);
  // A name on screen keeps its place against a near equal one, so two labels
  // that overlap while the globe turns do not take turns frame by frame.
  const shown = new Set(pool.filter((l) => l.key && l.el.style.opacity !== '0').map((l) => l.key));
  const held = (c: Candidate) => (shown.has(c.key) ? (c.region ? c.rank + 3e5 : c.rank * 1.5) : c.rank);
  cands.sort((a, b) => held(b) - held(a));
  let regionCount = 0;

  const placed: Array<[number, number, number, number]> = [];
  const chosen: Candidate[] = [];
  for (const c of cands) {
    if (chosen.length >= MAX_LABELS) break;
    if (c.region && regionCount >= MAX_REGION_LABELS) continue;
    const w = c.text.length * (c.region ? 6.2 : 6.6) + 8;
    const h = 16;
    const box: [number, number, number, number] = [c.x - w / 2, c.y - h / 2, c.x + w / 2, c.y + h / 2];
    if (placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    placed.push(box);
    chosen.push(c);
    if (c.region) regionCount++;
  }

  // Every name keeps its own element while it shows; an element only takes a
  // new name once its old one is gone, so no label jumps to another's place.
  const wanted = new Set(chosen.map((c) => c.key));
  const byKey = new Map(pool.filter((l) => wanted.has(l.key)).map((l) => [l.key, l]));
  const free = pool.filter((l) => !wanted.has(l.key));
  for (const l of free) {
    if (l.el.style.opacity !== '0') l.el.style.opacity = '0';
  }
  for (const c of chosen) {
    let l = byKey.get(c.key);
    if (!l) {
      l = free.pop();
      if (!l) {
        const el = document.createElement('div');
        el.className = 'atlas-globe-label text-caption';
        host.appendChild(el);
        l = { el, key: '' };
        pool.push(l);
      }
      l.key = c.key;
      l.el.textContent = c.text;
      l.el.dataset.region = c.region ? '1' : '';
    }
    l.el.style.transform = `translate3d(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    l.el.style.opacity = String(Math.max(0, Math.min(1, c.fade)));
  }
}

/**
 * From the region label zoom on, every country in view with regions names
 * them, and its own name gives way (Kansas, not "United States" above it).
 * The regions nearest the middle of the view come first, the country under the
 * middle ahead of all; the collision check keeps it from being a wall.
 * Returns the countries whose regions were named.
 */
function regionCandidates(engine: GlobeEngine, cands: Candidate[]): Set<string> {
  const { width, height } = engine.vp;
  const focus = centreCountry(engine);
  const named = new Set<string>();
  const cx = width / 2;
  const cy = height / 2;
  for (const [a2, idx] of engine.regionIndex) {
    for (const f of idx.features) {
      if (!f.anchor) continue;
      const p = engine.project(f.anchor[0], f.anchor[1]);
      if (p.visible < 0.1 || p.x < 0 || p.x > width || p.y < 0 || p.y > height) continue;
      named.add(a2);
      const near = 1 - Math.min(1, Math.hypot(p.x - cx, p.y - cy) / Math.hypot(cx, cy));
      cands.push({
        key: `${a2}:${f.code ?? f.name}`,
        text: f.nameEn ?? f.name ?? '',
        x: p.x,
        y: p.y,
        rank: (a2 === focus ? 2e7 : 1e7) + near * 1e6,
        region: true,
        fade: engine.regionAlpha,
      });
    }
  }
  return named;
}

/** Country names, the large ones first; the user's own countries are named earlier than the rest. */
function countryCandidates(
  engine: GlobeEngine,
  cands: Candidate[],
  named: Set<string>,
  labelFor: (a2: string) => string | null,
  labelRegionsOf?: (a2: string) => boolean
): void {
  const m = engine.manifest;
  if (!m) return;
  const { width, height } = engine.vp;
  const minArea = minAreaFor(engine.zoom);
  const regionA = engine.regionAlpha;
  for (const c of m.countries) {
    if (!c.a2 || !c.anchor || named.has(c.a2)) continue;
    const mine = labelRegionsOf ? labelRegionsOf(c.a2) : false;
    if (c.area < minArea * (mine ? 0.3 : 1)) continue;
    const p = engine.project(c.anchor[0], c.anchor[1]);
    if (p.visible < 0.12 || p.x < -40 || p.x > width + 40 || p.y < -20 || p.y > height + 20) continue;
    const text = labelFor(c.a2);
    if (!text) continue;
    cands.push({
      key: c.a2,
      text,
      x: p.x,
      y: p.y,
      rank: c.area * (mine ? 4 : 1) * (1 - regionA * 0.7),
      region: false,
      fade: Math.min(1, p.visible * 4) * (1 - regionA * 0.55),
    });
  }
}

/** The country whose label anchor sits nearest the middle of the view. */
function centreCountry(engine: GlobeEngine): string | null {
  const under = engine.focusCountry();
  if (under) return engine.regionIndex.has(under) ? under : null;
  // Open water in the middle (a coast, a lake): the country with regions whose
  // label point is nearest to the middle of the view.
  const m = engine.manifest;
  if (!m) return null;
  const { width, height } = engine.vp;
  let best: string | null = null;
  let bestD = Math.min(width, height) * 0.35;
  for (const a2 of engine.regionIndex.keys()) {
    const c = m.countries.find((x) => x.a2 === a2);
    if (!c?.anchor) continue;
    const p = engine.project(c.anchor[0], c.anchor[1]);
    if (p.visible <= 0) continue;
    const d = Math.hypot(p.x - width / 2, p.y - height / 2);
    if (d < bestD) {
      bestD = d;
      best = a2;
    }
  }
  return best;
}
