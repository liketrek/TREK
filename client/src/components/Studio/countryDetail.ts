import { useEffect, useSyncExternalStore } from 'react';

import { COUNTRY_SHAPES, type CountryShape } from './countryShapes';

/**
 * The finer country outlines, loaded when a map needs them (#3056).
 *
 * `countryShapes.ts` is the coarse set every map draws from the bundle: cut
 * for a whole country at stamp size, it leaves out islands below a share of
 * their mainland, Hawaii among them. The finer set lives beside the app as one
 * static file per country (`public/country-detail/`, built by
 * scripts/build-country-detail.mjs) and is fetched here, once per country per
 * page load, by the maps whose route is small enough to show what it adds.
 *
 * Until a file is in, and whenever it cannot be fetched (offline, a proxy that
 * does not serve it, a test), the coarse shape is drawn: a map is never empty
 * for want of the finer one. The print view waits for them first
 * (`mapDetailReady` in printReady.ts), so a printed page has the islands the
 * editor showed.
 *
 * What is loaded is kept for the page's life. It is a cache of files that do
 * not change while the app runs, read by every map at once, so it sits here
 * rather than in each map's state.
 */

/** How long one file may take before the coarse outline stands in for good. */
const LOAD_TIMEOUT_MS = 10_000;

/** A country's finer shape, or null where there is none or it would not load. */
const loaded = new Map<string, CountryShape | null>();
const inFlight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;

const notify = () => {
  version += 1;
  for (const listener of listeners) listener();
};

/** Only the countries the coarse set knows have a file; anything else is not fetched at all. */
const codeOf = (code: string): string | null => {
  const upper = code.toUpperCase();
  return /^[A-Z]{2}$/.test(upper) && COUNTRY_SHAPES[upper] ? upper : null;
};

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * A path of moves, lines and closes in plain numbers, nothing else. The trip
 * PDF writes `d` into an SVG string as it is, so a file that says more (a quote,
 * a tag) from a stale cache or a proxy in between is refused, not printed.
 */
const PLAIN_PATH = /^M[\d\s.,MLZmlz-]*$/;

/** The file's contents as a shape, or null for anything that is not one. */
export function readCountryDetail(raw: unknown): CountryShape | null {
  if (!raw || typeof raw !== 'object') return null;
  const { d, w, h, b } = raw as Record<string, unknown>;
  if (typeof d !== 'string' || !PLAIN_PATH.test(d) || !isNumber(w) || !isNumber(h)) return null;
  const box: unknown[] = Array.isArray(b) ? b : [];
  if (box.length !== 4 || !box.every(isNumber)) return null;
  return { d, w, h, b: [box[0], box[1], box[2], box[3]] };
}

async function fetchDetail(code: string): Promise<CountryShape | null> {
  try {
    const res = await fetch(`/country-detail/${code}.json`, { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    if (!res.ok) return null;
    return readCountryDetail(await res.json());
  } catch {
    // Offline, timed out or not served: the coarse outline is the answer, and it is already drawn.
    return null;
  }
}

/** Load one country's finer outline; resolves once it is in or known to be missing, never rejects. */
function loadOne(code: string): Promise<void> {
  if (loaded.has(code)) return Promise.resolve();
  const running = inFlight.get(code);
  if (running !== undefined) return running;
  const load = fetchDetail(code).then((shape) => {
    loaded.set(code, shape);
    inFlight.delete(code);
    notify();
  });
  inFlight.set(code, load);
  return load;
}

/**
 * Load the finer outlines of these countries; resolves when every one has
 * settled, or after `ceilingMs` when given, whichever comes first. Never
 * rejects: a file that does not come leaves its country coarse.
 */
export async function preloadCountryDetail(codes: readonly string[], ceilingMs?: number): Promise<void> {
  const known = [...new Set(codes.map(codeOf).filter((c): c is string => c !== null))];
  const all = Promise.all(known.map(loadOne));
  if (ceilingMs === undefined) {
    await all;
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ceiling = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ceilingMs);
  });
  await Promise.race([all, ceiling]);
  clearTimeout(timer);
}

/** Whether a country's finer outline is in, or known not to come; a country without one counts as settled. */
export function countryDetailSettled(code: string): boolean {
  const known = codeOf(code);
  return !known || loaded.has(known);
}

/** The finer outlines already in, of these countries. */
export function countryDetailShapes(codes: readonly string[]): Map<string, CountryShape> {
  const out = new Map<string, CountryShape>();
  for (const code of codes) {
    const known = codeOf(code);
    const shape = known ? loaded.get(known) : undefined;
    if (known && shape) out.set(known, shape);
  }
  return out;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => version;

/**
 * The finer outlines of these countries that are in, keyed by code, loading
 * the rest. An empty list loads nothing, which is how a map that does not want
 * them asks. The component draws again as each one arrives.
 */
export function useCountryDetail(codes: readonly string[]): Map<string, CountryShape> {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const key = codes.join(',');
  useEffect(() => {
    if (!key) return;
    void preloadCountryDetail(key.split(','));
  }, [key]);
  return countryDetailShapes(codes);
}
