import type { GlobeEngine } from '../../components/AtlasGlobe/GlobeEngine';
import { hexToRgb, rgbToBytes } from '../../components/AtlasGlobe/globeTheme';
import type { AtlasRegionRow } from '../../repo/atlasRepo';
import {
  countryColor,
  countryStatus,
  normalizeRegionName,
  wishlistRegionCodes,
  type AtlasData,
  type BucketItem,
} from './atlasModel';

/**
 * What the globe paints, worked out from the Atlas data. Pure apart from the
 * engine writes at the end, so the rules (planned shows only when switched on,
 * a wished-for region hatches just that region) stay in one readable place.
 */

// Map paint, not UI surfaces: planned and wishlist keep their classic colours.
const PLANNED = '#818cf8'; // theme-lint-disable: map paint for planned countries, as the classic Atlas drew them
const WISH = '#fbbf24'; // theme-lint-disable: map paint for the wishlist hatch, as the classic Atlas drew it

export type GlobeColorMode = 'country' | 'status' | 'year';

export interface GlobePaintInput {
  data: AtlasData | null;
  regions: Record<string, AtlasRegionRow[]>;
  bucket: BucketItem[];
  showPlanned: boolean;
  colorMode: GlobeColorMode;
  /** Only countries first visited up to this year show (time scrubber); null shows all. */
  year: number | null;
  /** Another traveller's visited countries to lay over the user's own; null for none. */
  compare?: string[] | null;
  /** With compare: show only the countries neither has been to. */
  gaps?: boolean;
  /** Country tints from plugin layers (atlasLayerProvider), by ISO A2, as hex. */
  pluginTint?: Map<string, string>;
  /** The regions view: a country with visited regions shows those, not itself, at every zoom. */
  regionView?: boolean;
}

/** How faintly a country shows under its own visited regions in the regions view (of 255). */
const UNDER_REGIONS = 40;

/** The countries the regions view draws as their regions: those with at least one visited region. */
export function regionViewCountries(regions: Record<string, AtlasRegionRow[]>): string[] {
  return Object.keys(regions).filter((a2) => regions[a2].some((r) => (r.status ?? 'visited') === 'visited'));
}

/** The plugin tones, the same palette the classic Atlas and the plugin map markers use. */
export const PLUGIN_TONES: Record<string, string> = {
  default: '#818cf8', // theme-lint-disable: plugin layer map paint
  success: '#10b981', // theme-lint-disable: plugin layer map paint
  warn: '#f59e0b', // theme-lint-disable: plugin layer map paint
  danger: '#ef4444', // theme-lint-disable: plugin layer map paint
};

// Overlay paint: shared countries mint, theirs only violet hatch, yours only soft blue.
const BOTH = '#2dd4bf'; // theme-lint-disable: comparison map paint
const THEIRS = '#a78bfa'; // theme-lint-disable: comparison map paint
const MINE = '#60a5fa'; // theme-lint-disable: comparison map paint

/** The overlay's three colours, for the legends that explain them. */
export const COMPARE_COLORS = { both: BOTH, theirs: THEIRS, mine: MINE };

function paintCompare(engine: GlobeEngine, input: GlobePaintInput, theirs: Set<string>): void {
  const m = engine.manifest;
  if (!m) return;
  const r = engine.renderer;
  const mine = new Set((input.data?.countries ?? []).filter((c) => countryStatus(c) === 'visited').map((c) => c.code));
  m.countries.forEach((c, i) => {
    const a2 = c.a2;
    const a = !!a2 && mine.has(a2);
    const b = !!a2 && theirs.has(a2);
    if (input.gaps) {
      if (a2 && !a && !b) r.setStatus(i, [...rgbToBytes(hexToRgb(WISH)), 70]);
      else r.setStatus(i, [0, 0, 0, 0]);
    } else if (a && b) r.setStatus(i, [...rgbToBytes(hexToRgb(BOTH)), 240]);
    else if (b) r.setStatus(i, [...rgbToBytes(hexToRgb(THEIRS)), 60], [255, 0, 0, 0]);
    else if (a) r.setStatus(i, [...rgbToBytes(hexToRgb(MINE)), 150]);
    else r.setStatus(i, [0, 0, 0, 0]);
  });
  for (const [a2, idx] of engine.regionIndex) {
    const base = engine.regionBase.get(a2);
    if (base !== undefined) r.clearStatus(base, base + idx.features.length);
  }
}

/** Counts for the comparison banner. */
export function compareCounts(
  mine: string[],
  theirs: string[]
): { both: number; theirsOnly: number; mineOnly: number } {
  const a = new Set(mine);
  const b = new Set(theirs);
  let both = 0;
  for (const c of a) if (b.has(c)) both++;
  return { both, theirsOnly: b.size - both, mineOnly: a.size - both };
}

function lighten(hex: string, f: number): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return rgbToBytes([r + (1 - r) * f, g + (1 - g) * f, b + (1 - b) * f]);
}

const STATUS_VISITED = '#38bdf8'; // theme-lint-disable: map paint for "colour by status"

function yearColor(year: number, first: number, last: number): string {
  const p = last > first ? (year - first) / (last - first) : 1;
  const hue = 200 + p * 120;
  return hslHex(hue, 0.72, 0.6);
}

function hslHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

export function paintGlobe(engine: GlobeEngine, input: GlobePaintInput): void {
  const m = engine.manifest;
  if (!m) return;
  if (input.compare) {
    paintCompare(engine, input, new Set(input.compare));
    return;
  }
  const r = engine.renderer;
  const byCode = new Map((input.data?.countries ?? []).map((c) => [c.code, c]));
  const visitYears = (input.data?.countries ?? [])
    .map((c) => (c.firstVisit ? Number(c.firstVisit.slice(0, 4)) : Number.NaN))
    .filter((y) => !Number.isNaN(y));
  const firstYear = visitYears.length ? Math.min(...visitYears) : new Date().getFullYear();
  const lastYear = visitYears.length ? Math.max(...visitYears) : firstYear;
  const order = [...(input.data?.countries ?? [])]
    .filter((c) => countryStatus(c) === 'visited')
    .sort((a, b) => (a.firstVisit ?? '9999').localeCompare(b.firstVisit ?? '9999'))
    .map((c) => c.code);
  const wishCountries = new Set(
    input.bucket.filter((b) => !b.region_code && b.country_code).map((b) => b.country_code as string)
  );
  const wishRegions = wishlistRegionCodes(input.bucket);
  // Countries with visited regions: zoomed in, the rest of the country steps far back so those
  // regions stand out (the spare fx channel tells the shader); in the regions view, also zoomed out.
  const withVisitedRegions = new Set(regionViewCountries(input.regions));
  const byRegions = input.regionView ? withVisitedRegions : new Set<string>();
  const visitYear = (a2: string | null | undefined): number | null => {
    const first = a2 ? byCode.get(a2)?.firstVisit : null;
    return first ? Number(first.slice(0, 4)) : null;
  };
  const visitedBy = (year: number | null) => input.year === null || (year !== null && year <= input.year);

  m.countries.forEach((c, i) => {
    const a2 = c.a2;
    const hasRegions = a2 ? engine.renderer.hasRegion(`${a2}:r0`) || engine.renderer.hasRegion(`${a2}:r1`) : false;
    const reveal = a2 ? Math.round((Math.max(0, order.indexOf(a2)) / Math.max(1, order.length)) * 255) : 0;
    const row = a2 ? byCode.get(a2) : undefined;
    const status = row ? countryStatus(row) : null;
    const year = visitYear(a2);
    const inYear = visitedBy(year);
    const marked = !!a2 && withVisitedRegions.has(a2) && inYear;
    const fx: [number, number, number, number] = [0, reveal, hasRegions ? 255 : 0, marked ? 255 : 0];
    if (status === 'visited' && inYear) {
      const hex =
        input.colorMode === 'status'
          ? STATUS_VISITED
          : input.colorMode === 'year' && year
            ? yearColor(year, firstYear, lastYear)
            : countryColor(c.a3);
      // In the regions view, once its regions are drawn, the country only shows faintly beneath them.
      const strength = hasRegions && a2 && byRegions.has(a2) ? UNDER_REGIONS : 235;
      r.setStatus(i, [...rgbToBytes(hexToRgb(hex)), strength], fx);
    } else if (status && status !== 'visited' && input.showPlanned) {
      r.setStatus(i, [...rgbToBytes(hexToRgb(PLANNED)), 95], fx);
    } else if (a2 && input.pluginTint?.has(a2)) {
      r.setStatus(i, [...rgbToBytes(hexToRgb(input.pluginTint.get(a2) as string)), 90], fx);
    } else if (a2 && wishCountries.has(a2)) {
      r.setStatus(i, [...rgbToBytes(hexToRgb(WISH)), 0], [255, reveal, fx[2], fx[3]]);
    } else {
      r.setStatus(i, [0, 0, 0, 0], fx);
    }
  });

  for (const [a2, idx] of engine.regionIndex) {
    const base = engine.regionBase.get(a2);
    if (base === undefined) continue;
    const rows = input.regions[a2] ?? [];
    const country = m.countries.find((c) => c.a2 === a2);
    const countryHex = country ? countryColor(country.a3) : STATUS_VISITED;
    const inYear = visitedBy(visitYear(a2));
    const codes = new Map<string, AtlasRegionRow>();
    const names = new Map<string, AtlasRegionRow>();
    for (const row of rows) {
      codes.set(row.code, row);
      names.set(normalizeRegionName(row.name), row);
    }
    idx.features.forEach((f, j) => {
      const row =
        (f.code ? codes.get(f.code) : undefined) ??
        names.get(normalizeRegionName(f.name ?? '')) ??
        (f.nameEn ? names.get(normalizeRegionName(f.nameEn)) : undefined);
      const visitedRow = row && (row.status ?? 'visited') === 'visited';
      const visited = visitedRow && inYear;
      const planned = row && !visitedRow && input.showPlanned;
      if (visited) r.setStatus(base + j, [...lighten(countryHex, 0.18), 245]);
      else if (planned) r.setStatus(base + j, [...rgbToBytes(hexToRgb(PLANNED)), 110]);
      else if (f.code && wishRegions.has(f.code))
        r.setStatus(base + j, [...rgbToBytes(hexToRgb(WISH)), 0], [255, 0, 0, 0]);
      else r.setStatus(base + j, [0, 0, 0, 0]);
    });
  }
}

/** How many of a country's counted regions are visited, for "32 of 50". */
export function regionProgress(
  engine: GlobeEngine,
  a2: string,
  rows: AtlasRegionRow[],
  // Which arrival of region files this answer is for; the memo above keys on it.
  _loaded?: number
): { visited: number; total: number } | null {
  const idx = engine.regionIndex.get(a2);
  const entry = engine.manifest?.regions[a2];
  if (!entry) return null;
  const total = entry.counted;
  if (!idx) {
    const v = rows.filter((r) => (r.status ?? 'visited') === 'visited').length;
    return { visited: Math.min(v, total), total };
  }
  const codes = new Set(rows.filter((r) => (r.status ?? 'visited') === 'visited').map((r) => r.code));
  const names = new Set(
    rows.filter((r) => (r.status ?? 'visited') === 'visited').map((r) => normalizeRegionName(r.name))
  );
  let visited = 0;
  for (const f of idx.features) {
    if (!f.counted) continue;
    if (
      (f.code && codes.has(f.code)) ||
      names.has(normalizeRegionName(f.name ?? '')) ||
      (f.nameEn && names.has(normalizeRegionName(f.nameEn)))
    )
      visited++;
  }
  return { visited, total };
}
