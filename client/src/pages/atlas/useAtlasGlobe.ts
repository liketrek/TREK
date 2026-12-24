import { computeBadges, continentForCountry, crossesDateline, type Badge } from '@trek/shared';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AtlasGlobeHandle } from '../../components/AtlasGlobe/AtlasGlobe';
import type { AtlasMeshManifest, GlobeEngine, GlobeHit } from '../../components/AtlasGlobe/GlobeEngine';
import { arcSegments } from '../../components/AtlasGlobe/globeMath';
import type { GlobePin } from '../../components/AtlasGlobe/GlobePins';
import type { ArcLayer } from '../../components/AtlasGlobe/GlobeRenderer';
import type { GlobeSkyHandle } from '../../components/AtlasGlobe/GlobeSky';
import { useToast } from '../../components/shared/Toast';
import { getCurrentPositionOnce } from '../../hooks/useGeolocation';
import { useIsDark } from '../../hooks/useIsDark';
import { usePlaceLanguage } from '../../hooks/usePlaceLanguage';
import { useTranslation } from '../../i18n';
import { isNativeApp } from '../../native/platform';
import { atlasBucketRepo } from '../../repo/atlasBucketRepo';
import { atlasPluginLayersRepo, type PluginAtlasLayer } from '../../repo/atlasPluginLayersRepo';
import { atlasRepo, type AtlasFlights, type AtlasPerson } from '../../repo/atlasRepo';
import { useAddonStore } from '../../store/addonStore';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useServerPing } from '../../sync/useServerPing';
import { getApiErrorMessage } from '../../types';
import { PLUGIN_TONES, paintGlobe, regionProgress, regionViewCountries, type GlobeColorMode } from './atlasGlobePaint';
import { countryStatus, type AtlasData, type BucketItem, type CountryDetail } from './atlasModel';
import { useAtlasBucket } from './useAtlasBucket';
import type { AtlasConfirmAction, VisitedRegionMap } from './useAtlasCountryActions';
import { useCountryNames } from './useCountryNames';
import { locatePlace, useGlobePlaceSearch, type GlobePlaceHit } from './useGlobePlaceSearch';

/** Lower case without diacritics, so "zurich" finds Zürich. */
function foldSearch(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const SHOW_PLANNED_KEY = 'trek_atlas_show_planned';
const REGION_VIEW_KEY = 'trek_atlas_region_view';
/** Tries of the first read after the first one fails (1, 2, 4, 8, 16 s apart). */
const LOAD_RETRIES = 5;

/** A layer switch as this device left it (planned countries #1048, the regions view), off until then. */
function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean): void {
  try {
    window.localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // Storage blocked: the switch still works for this visit.
  }
}

export type AtlasHubTab = 'overview' | 'badges' | 'wishlist' | 'dawarich' | 'tours' | 'travellers';

type GlobeSelection =
  | { kind: 'country'; a2: string; index: number }
  | { kind: 'region'; a2: string; code: string | null; name: string | null };

interface GlobeHover {
  hit: GlobeHit;
  x: number;
  y: number;
}

/**
 * State of the globe Atlas: the user's Atlas data, what is selected and
 * hovered, the layer switches, and the mark/unmark flows. The engine itself
 * lives in AtlasGlobe; this hook only paints it and reacts to it.
 */
/**
 * The refs of the globe and the sky, made by the view that renders them and
 * handed in: kept out of the returned state, so reading that state while
 * rendering never counts as reading a ref.
 */
export interface AtlasGlobeRefs {
  globeRef: React.RefObject<AtlasGlobeHandle | null>;
  skyRef: React.RefObject<GlobeSkyHandle | null>;
}

export function useAtlasGlobe({ globeRef, skyRef }: AtlasGlobeRefs) {
  const { t, language } = useTranslation();
  const dark = useIsDark();
  const toast = useToast();
  const resolveName = useCountryNames(language);
  const [data, setData] = useState<AtlasData | null>(null);
  const [regions, setRegions] = useState<VisitedRegionMap>({});
  const placeLang = usePlaceLanguage();
  const bucketState = useAtlasBucket({ t, placeLang });
  const bucket = bucketState.bucketList;
  const setBucket = bucketState.setBucketList;
  const [manifest, setManifest] = useState<AtlasMeshManifest | null>(null);
  const [selection, setSelection] = useState<GlobeSelection | null>(null);
  const [hover, setHover] = useState<GlobeHover | null>(null);
  const [showPlanned, setShowPlannedState] = useState(() => readFlag(SHOW_PLANNED_KEY));
  const setShowPlanned = useCallback((on: boolean) => {
    setShowPlannedState(on);
    writeFlag(SHOW_PLANNED_KEY, on);
  }, []);
  // The regions view: a country with visited regions shows those regions at every zoom.
  const [regionView, setRegionViewState] = useState(() => readFlag(REGION_VIEW_KEY));
  const setRegionView = useCallback((on: boolean) => {
    setRegionViewState(on);
    writeFlag(REGION_VIEW_KEY, on);
  }, []);
  const [colorMode, setColorMode] = useState<GlobeColorMode>('country');
  const [year, setYear] = useState<number | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [globeError, setGlobeError] = useState<string | null>(null);
  const [regionTick, setRegionTick] = useState(0);
  const [flights, setFlights] = useState<AtlasFlights | null>(null);
  const [showFlights, setShowFlights] = useState(false);
  // Dawarich (addon) is a tab of the hub; an entry from the wishlist or the
  // numbers opens it on the question it asked, as the classic side panel did.
  const dawarichEnabled = useAddonStore((st) => st.isEnabled('dawarich'));
  const [dawarichSub, setDawarichSub] = useState<'wishes' | 'countries'>('wishes');

  const reload = useCallback(async () => {
    const [stats, regs, items, fl] = await Promise.all([
      atlasRepo.stats(),
      atlasRepo.regions(),
      atlasRepo.bucketList(),
      atlasRepo.flights().catch(() => null),
    ]);
    setData(stats as AtlasData);
    setRegions(regs as VisitedRegionMap);
    setBucket(items as BucketItem[]);
    setFlights(fl);
  }, [setBucket]);

  // Flight arcs, grouped by how often a route was flown so busy routes draw thicker (#1369).
  const arcLayers = useMemo<ArcLayer[]>(() => {
    if (!flights?.routes.length) return [];
    const buckets = new Map<number, Array<{ a: [number, number]; b: [number, number] }>>();
    for (const r of flights.routes) {
      const w = Math.min(4, 1 + Math.floor(Math.log2(r.count)));
      const list = buckets.get(w) ?? [];
      list.push({ a: [r.a.lng, r.a.lat], b: [r.b.lng, r.b.lat] });
      buckets.set(w, list);
    }
    return [...buckets.entries()].map(([w, routes]) => ({ ...arcSegments(routes), width: 0.9 + w * 0.7 }));
  }, [flights]);

  useEffect(() => {
    if (!manifest) return;
    globeRef.current?.engine?.setArcs(showFlights ? arcLayers : []);
  }, [arcLayers, showFlights, manifest, globeRef]);

  // The first read, tried again with growing pauses before it counts as failed:
  // a server that restarts or a connection that drops for a moment answers
  // the next try, and the error card is only for a read that really failed.
  const [loadTry, setLoadTry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const attempt = (n: number) => {
      reload()
        .then(() => {
          if (!cancelled) setDataError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (n < LOAD_RETRIES) timer = window.setTimeout(() => attempt(n + 1), 1000 * 2 ** n);
          else setDataError(getApiErrorMessage(err, t('common.error')));
        });
    };
    attempt(0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [reload, t, loadTry]);
  /** The error card's retry: read the Atlas again, without reloading the page. */
  const retryLoad = useCallback(() => {
    setDataError(null);
    setGlobeError(null);
    setManifest(null);
    setLoadTry((n) => n + 1);
  }, []);

  // Another tab, the assistant or a Dawarich scan changed the Atlas: read it again.
  useServerPing('atlas:changed', true, async () => {
    await reload();
    setDataError(null);
  });

  const fetchJson = useCallback((path: string) => atlasRepo.mesh(path), []);

  // Plugin tints (atlasLayerProvider), as the classic Atlas drew them; each can be switched off.
  const [pluginLayers, setPluginLayers] = useState<PluginAtlasLayer[]>([]);
  const [hiddenPluginLayers, setHiddenPluginLayers] = useState<Set<string>>(new Set());
  useEffect(() => {
    let cancelled = false;
    void atlasPluginLayersRepo.layers().then((layers) => {
      if (!cancelled) setPluginLayers(layers);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const togglePluginLayer = useCallback((key: string) => {
    setHiddenPluginLayers((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const pluginTint = useMemo(() => {
    const tint = new Map<string, string>();
    // The last layer naming a country wins, as on the classic map.
    for (const layer of pluginLayers) {
      if (hiddenPluginLayers.has(`${layer.pluginId}:${layer.id}`)) continue;
      for (const c of layer.countries)
        tint.set(c.code.toUpperCase(), PLUGIN_TONES[c.tone] ?? PLUGIN_TONES.default ?? '#818cf8'); // theme-lint-disable: plugin layer fallback
    }
    return tint;
  }, [pluginLayers, hiddenPluginLayers]);

  const [compareCodes, setCompareCodes] = useState<string[] | null>(null);
  const [gapsOn, setGapsOn] = useState(false);
  const paintInput = useMemo(
    () => ({
      data,
      regions,
      bucket,
      showPlanned,
      colorMode,
      year,
      compare: compareCodes,
      gaps: gapsOn,
      pluginTint,
      regionView,
    }),
    [data, regions, bucket, showPlanned, colorMode, year, compareCodes, gapsOn, pluginTint, regionView]
  );
  const paint = useCallback((engine: GlobeEngine) => paintGlobe(engine, paintInput), [paintInput]);
  const paintKey = useMemo(() => [paintInput, regionTick], [paintInput, regionTick]);

  const labelFor = useCallback((a2: string) => resolveName(a2) || null, [resolveName]);
  const labelRegionsOf = useCallback(
    (a2: string) => !!data?.countries.some((c) => c.code === a2) || !!regions[a2]?.length || selection?.a2 === a2,
    [data, regions, selection]
  );

  const onReady = useCallback((m: AtlasMeshManifest) => setManifest(m), []);

  const onHover = useCallback((hit: GlobeHit | null, x: number, y: number) => {
    setHover(hit ? { hit, x, y } : null);
  }, []);

  const engine = useCallback((): GlobeEngine | null => globeRef.current?.engine ?? null, [globeRef]);

  const [locationCountry, setLocationCountry] = useState<string | null>(null);
  useEffect(() => {
    // The native location bridge has its own OS permission and can prompt independently of the webview.
    if (isNativeApp() || !navigator.permissions?.query) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function locateCountry() {
      try {
        const permission = await navigator.permissions.query({ name: 'geolocation' });
        if (signal.aborted || permission.state !== 'granted') return;
        const { lat, lng } = await getCurrentPositionOnce({ timeout: 5000, maximumAge: 60000 });
        if (signal.aborted) return;
        const location = await atlasBucketRepo.locate(lat, lng, signal);
        if (!signal.aborted) setLocationCountry(location.country_code);
      } catch {
        if (!signal.aborted) setLocationCountry(null);
      }
    }

    void locateCountry();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (manifest && locationCountry) engine()?.centerInitiallyOnCountry(locationCountry);
  }, [engine, locationCountry, manifest]);

  // Which countries the engine keeps their regions up for; the manifest marks the engine as ready.
  const pinnedCountries = useMemo(() => (regionView ? regionViewCountries(regions) : []), [regionView, regions]);
  useEffect(() => {
    engine()?.setPinnedRegions(pinnedCountries);
  }, [engine, pinnedCountries, manifest]);

  // Once the globe and the data are there, fetch in the background the regions
  // of the countries this user is most likely to zoom into: the visited ones
  // first, then the planned and the wished-for.
  useEffect(() => {
    const e = engine();
    if (!e || !manifest || !data) return;
    const visited = data.countries.filter((c) => countryStatus(c) === 'visited').map((c) => c.code);
    const planned = data.countries.filter((c) => countryStatus(c) !== 'visited').map((c) => c.code);
    const wished = bucket.map((b) => b.country_code).filter((c): c is string => !!c && c.length === 2);
    e.prefetchRegions([...visited, ...planned, ...wished]);
  }, [engine, manifest, data, bucket]);

  const selectCountry = useCallback(
    (a2: string, fly = true) => {
      const e = engine();
      const m = e?.manifest;
      if (!e || !m) return;
      const index = m.countries.findIndex((c) => c.a2 === a2);
      if (index < 0) return;
      setSelection({ kind: 'country', a2, index });
      e.setSelected(index, null);
      if (fly) {
        const c = m.countries[index];
        if (c.anchor) e.flyTo(c.anchor[0], c.anchor[1], Math.max(e.zoom, 1.15));
      }
      void e.loadRegionIndex(a2).then(() => setRegionTick((n) => n + 1));
    },
    [engine]
  );

  // ---- the classic Atlas dialogs: choose / unmark / bucket (shared with the phone) and the country detail
  const [confirmAction, setConfirmAction] = useState<AtlasConfirmAction | null>(null);
  const [bucketMonth, setBucketMonth] = useState(0);
  const [bucketYear, setBucketYear] = useState(0);
  const [detail, setDetail] = useState<{ a2: string; data: CountryDetail | null } | null>(null);

  /**
   * What a country opens, from a click or the search: its trips and places when
   * it has any (visited or planned), the unmark question for a bare mark, and
   * mark or wish for any other.
   */
  const openCountry = useCallback(
    (a2: string) => {
      const row = data?.countries.find((c) => c.code === a2);
      const name = resolveName(a2);
      const hasTrips = !!row && (row.placeCount > 0 || row.tripCount > 0);
      if (row && hasTrips && (countryStatus(row) === 'visited' || showPlanned)) {
        setDetail({ a2, data: null });
        atlasRepo
          .countryDetail(a2)
          .then((d) => setDetail((cur) => (cur?.a2 === a2 ? { a2, data: d as CountryDetail } : cur)))
          .catch(() => setDetail(null));
      } else if (row && countryStatus(row) === 'visited') {
        setConfirmAction({ type: 'unmark', code: a2, name });
      } else {
        setConfirmAction({ type: 'choose', code: a2, name });
      }
    },
    [data, resolveName, showPlanned]
  );

  const onSelect = useCallback(
    (hit: GlobeHit | null) => {
      const e = engine();
      if (!hit || !e) {
        setSelection(null);
        e?.setSelected(-1, null);
        return;
      }
      if (hit.kind === 'region') {
        setSelection(hit);
        e.setSelected(e.idOf(hit), null);
        if (!hit.code) return;
        const rows = regions[hit.a2] ?? [];
        const row = rows.find((r) => r.code === hit.code);
        const visited = !!row && (row.status ?? 'visited') === 'visited';
        const name = hit.name ?? hit.code;
        // Every visited region can be taken off, also one its places put there: a
        // place can sit in the wrong region, as the classic map allowed for.
        setConfirmAction({
          type: visited ? 'unmark-region' : 'choose-region',
          code: hit.a2,
          name,
          regionCode: hit.code,
          countryName: resolveName(hit.a2),
        });
        return;
      }
      if (!hit.a2) return;
      selectCountry(hit.a2, false);
      openCountry(hit.a2);
    },
    [engine, selectCountry, openCountry, regions, resolveName]
  );

  /** From the detail of a country marked by hand: ask to take the mark off. */
  const askUnmarkDetail = useCallback(() => {
    if (!detail) return;
    const a2 = detail.a2;
    setDetail(null);
    setConfirmAction({ type: 'unmark', code: a2, name: resolveName(a2) });
  }, [detail, resolveName]);

  const closeDialogs = useCallback(() => {
    setConfirmAction(null);
    setDetail(null);
    setSelection(null);
    engine()?.setSelected(-1, null);
  }, [engine]);

  const executeConfirmAction = useCallback(async () => {
    const a = confirmAction;
    if (!a) return;
    try {
      if (a.type === 'mark') await atlasRepo.markCountry(a.code);
      if (a.type === 'unmark') await atlasRepo.unmarkCountry(a.code);
      setConfirmAction(null);
      await reload();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    }
  }, [confirmAction, reload, toast, t]);

  // The bucket hook's delete: it reports a failure itself, so taking a country
  // off the wishlist from the dialog never fails silently.
  const handleDeleteBucketItem = bucketState.handleDeleteBucketItem;

  // A country that just turned visited, whichever dialog did it, gets the colour
  // running out from its centre and a shooting star.
  const visitedBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    // Until the Atlas has loaded there is nothing to compare with: the first
    // answer is what was already visited, not countries visited just now.
    if (!data) return;
    const now = new Set(data.countries.filter((c) => countryStatus(c) === 'visited').map((c) => c.code));
    const before = visitedBefore.current;
    visitedBefore.current = now;
    if (!before) return;
    const e = engine();
    const m = e?.manifest;
    if (!e || !m) return;
    for (const code of now) {
      if (before.has(code)) continue;
      const i = m.countries.findIndex((c) => c.a2 === code);
      const anchor = m.countries[i]?.anchor;
      if (i >= 0 && anchor) e.startInk(i, anchor[0], anchor[1]);
      skyRef.current?.shootingStar();
    }
  }, [data, engine, skyRef]);

  const countryRow = useMemo(() => {
    if (selection?.kind !== 'country') return null;
    return data?.countries.find((c) => c.code === selection.a2) ?? null;
  }, [selection, data]);

  // regionTick counts the region files arrived: the index of a selected country
  // can arrive after the selection, and the progress must follow it.
  const progress = useMemo(() => {
    const e = engine();
    if (!selection || !e) return null;
    return regionProgress(e, selection.a2, regions[selection.a2] ?? [], regionTick);
  }, [engine, selection, regions, regionTick]);

  const selectedRegionVisited = useMemo(() => {
    if (selection?.kind !== 'region') return false;
    const rows = regions[selection.a2] ?? [];
    return rows.some((r) => r.code === selection.code && (r.status ?? 'visited') === 'visited');
  }, [selection, regions]);

  const totals = useMemo(() => {
    const visited = (data?.countries ?? []).filter((c) => countryStatus(c) === 'visited');
    const continents = new Set(visited.map((c) => continentForCountry(c.code)).filter(Boolean));
    let regionCount = 0;
    for (const rows of Object.values(regions))
      regionCount += rows.filter((r) => (r.status ?? 'visited') === 'visited').length;
    const years = visited
      .map((c) => (c.firstVisit ? Number(c.firstVisit.slice(0, 4)) : Number.NaN))
      .filter((y) => !Number.isNaN(y));
    const perYear = new Map<number, number>();
    for (const y of years) perYear.set(y, (perYear.get(y) ?? 0) + 1);
    return {
      countries: visited.length,
      continents: continents.size,
      regions: regionCount,
      regionCountries: Object.keys(regions).length,
      trips: data?.stats.totalTrips ?? 0,
      places: data?.stats.totalPlaces ?? 0,
      days: data?.stats.totalDays ?? 0,
      firstYear: years.length ? Math.min(...years) : null,
      perYear,
    };
  }, [data, regions]);

  // ---- search: countries by their localised name, regions by either of their names
  const [query, setQuery] = useState('');
  const [regionRows, setRegionRows] = useState<Array<
    [string, string | null, string | null, string | null, number, number]
  > | null>(null);
  const loadRegionSearch = useCallback(() => {
    if (regionRows || !manifest?.regionSearch) return;
    atlasRepo
      .mesh(manifest.regionSearch)
      .then((rows) =>
        setRegionRows(rows as Array<[string, string | null, string | null, string | null, number, number]>)
      )
      .catch(() => setRegionRows([]));
  }, [regionRows, manifest]);

  /** A region's name by its ISO code, once the region search rows are loaded. */
  const regionNameOf = useCallback(
    (code: string) => {
      const row = regionRows?.find((r) => r[1] === code);
      return row ? (row[3] ?? row[2] ?? code) : code;
    },
    [regionRows]
  );

  const results = useMemo(() => {
    const q = foldSearch(query);
    if (!q || !manifest) return [];
    const out: Array<
      | { kind: 'country'; a2: string; name: string }
      | { kind: 'region'; a2: string; code: string | null; name: string; lon: number; lat: number }
    > = [];
    for (const c of manifest.countries) {
      if (!c.a2) continue;
      const name = resolveName(c.a2) || c.name;
      // As on the classic map: from the first letter, and the exact ISO code ("de") too.
      const byCode = q.length === 2 && c.a2.toLowerCase() === q;
      if (byCode || foldSearch(name).includes(q) || foldSearch(c.name).includes(q))
        out.push({ kind: 'country', a2: c.a2, name });
    }
    out.sort((a, b) => Number(!foldSearch(a.name).startsWith(q)) - Number(!foldSearch(b.name).startsWith(q)));
    const countries = out.slice(0, 8);
    const regionsHit: typeof out = [];
    for (const [a2, code, name, nameEn, lon, lat] of q.length < 2 ? [] : (regionRows ?? [])) {
      if (regionsHit.length >= 6) break;
      if ((name && foldSearch(name).includes(q)) || (nameEn && foldSearch(nameEn).includes(q))) {
        regionsHit.push({ kind: 'region', a2, code, name: nameEn ?? name ?? code ?? '', lon, lat });
      }
    }
    return [...countries, ...regionsHit];
  }, [query, manifest, regionRows, resolveName]);

  const pickResult = useCallback(
    (r: (typeof results)[number]) => {
      setQuery('');
      const e = engine();
      if (!e) return;
      if (r.kind === 'country') {
        const c = e.manifest?.countries.find((x) => x.a2 === r.a2);
        selectCountry(r.a2, false);
        if (c) e.flyToBox(c.bbox, 1.2, 6);
        // The search is the one way to tiny countries (Vatican City, Singapore),
        // so it opens what a click would.
        openCountry(r.a2);
        return;
      }
      e.flyTo(r.lon, r.lat, Math.max(e.zoom, 6.5));
      void e.loadRegionIndex(r.a2).then(() => {
        const hit = { kind: 'region' as const, a2: r.a2, code: r.code, name: r.name };
        setSelection(hit);
        e.setSelected(e.idOf(hit), null);
        setRegionTick((n) => n + 1);
      });
    },
    [engine, selectCountry, openCountry]
  );

  // Places from the geocoder under the countries and regions (#1115): the globe flies
  // there and the region's dialog opens, as on the classic map.
  const { placeHits, placesLoading } = useGlobePlaceSearch(query, placeLang);
  const pickPlace = useCallback(
    async (hit: GlobePlaceHit) => {
      setQuery('');
      const e = engine();
      if (e) e.flyTo(hit.lng, hit.lat, Math.max(e.zoom, 6.5));
      const info = await locatePlace(hit);
      if (!info?.country_code) return;
      if (!info.region_code || !info.region_name) {
        selectCountry(info.country_code, false);
        return;
      }
      const visited = (regions[info.country_code] ?? []).some(
        (r) => r.code === info.region_code && (r.status ?? 'visited') === 'visited'
      );
      setConfirmAction({
        type: visited ? 'unmark-region' : 'choose-region',
        code: info.country_code,
        name: info.region_name,
        regionCode: info.region_code,
        countryName: resolveName(info.country_code),
      });
    },
    [engine, regions, resolveName, selectCountry]
  );

  // Badges are rules over the data on screen; nothing is stored (shared/src/atlas/atlas-badges.ts).
  const badges = useMemo<Badge[]>(() => {
    const visited = (data?.countries ?? []).filter((c) => countryStatus(c) === 'visited');
    const regionTotals = manifest?.regions ?? {};
    return computeBadges({
      countries: visited.map((c) => ({ code: c.code, year: c.firstVisit ? Number(c.firstVisit.slice(0, 4)) : null })),
      continents: visited.map((c) => continentForCountry(c.code)).filter((x): x is string => !!x),
      regions: Object.entries(regions).map(([a2, rows]) => ({
        country: a2,
        visited: rows.filter((r) => (r.status ?? 'visited') === 'visited').length,
        total: regionTotals[a2]?.counted ?? rows.length,
      })),
      flights: {
        count: flights?.totals.flights ?? 0,
        km: flights?.totals.km ?? 0,
        longestKm: flights?.totals.longestKm ?? 0,
        crossesDateline: !!flights?.routes.some((r) => crossesDateline(r.a.lng, r.b.lng)),
        airports: flights?.totals.airports ?? 0,
      },
      streak: data?.streak ?? 0,
      wishesReached: bucket.filter((b) => !!b.visited_at).length,
    });
  }, [data, regions, manifest, flights, bucket]);
  const [passportOpen, setPassportOpen] = useState(false);
  const [passportTab, setPassportTab] = useState<AtlasHubTab>('overview');
  const [profileId, setProfileId] = useState<number | null>(null);
  const openPassport = useCallback((tab: AtlasHubTab) => {
    setPassportTab(tab);
    setProfileId(null);
    setPassportOpen(true);
  }, []);

  // ---- travellers: everyone on the instance is visible unless they hide themselves
  type Person = AtlasPerson & { username: string; avatar_url: string | null };
  const [people, setPeople] = useState<Person[] | null>(null);
  const [compareWith, setCompareWith] = useState<Person | null>(null);
  const hidden = useSettingsStore((st) => (st.settings as unknown as Record<string, unknown>).atlas_hidden === true);
  const updateSetting = useSettingsStore((st) => st.updateSetting);
  const me = useAuthStore((st) => st.user);
  const compareEnabled = useAuthStore((st) => st.atlasCompareEnabled);
  const loadPeople = useCallback(() => {
    atlasRepo
      .people()
      .then(setPeople)
      .catch(() => setPeople([]));
  }, []);
  const setHidden = useCallback(
    (v: boolean) => {
      void (updateSetting as (k: string, v: unknown) => Promise<void>)('atlas_hidden', v);
    },
    [updateSetting]
  );
  const ranking = useMemo(() => {
    if (!people) return null;
    const mine: Person = {
      id: me?.id ?? 0,
      username: me?.username ?? '',
      avatar_url: (me as { avatar_url?: string } | null)?.avatar_url ?? null,
      countries: totals.countries,
      continents: totals.continents,
      regions: totals.regions,
      flightKm: flights?.totals.km ?? 0,
      codes: [],
      badges: [],
    };
    return [...people, mine].sort((a, b) => b.countries - a.countries || b.continents - a.continents);
  }, [people, me, totals, flights]);

  const flyToPoint = useCallback(
    (lon: number, lat: number) => {
      setPassportOpen(false);
      engine()?.flyTo(lon, lat, 6);
    },
    [engine]
  );

  const pins = useMemo<GlobePin[]>(
    () =>
      bucket
        .filter((b) => b.lat != null && b.lng != null)
        .map((b): GlobePin => ({
          key: String(b.id),
          lon: Number(b.lng),
          lat: Number(b.lat),
          title: b.name,
          reached: !!b.visited_at,
          onClick: () => openPassport('wishlist'),
        })),
    [bucket, openPassport]
  );

  const zoomIn = useCallback(() => engine()?.zoomBy(1.6), [engine]);
  const zoomOut = useCallback(() => engine()?.zoomBy(1 / 1.6), [engine]);

  return {
    t,
    dark,
    data,
    regions,
    bucket,
    manifest,
    error: globeError ?? dataError,
    globeAttempt: loadTry,
    setError: setGlobeError,
    retryLoad,
    fetchBase: atlasRepo.meshBase,
    fetchJson,
    paint,
    paintKey,
    labelFor,
    labelRegionsOf,
    resolveName,
    onReady,
    onHover,
    onSelect,
    hover,
    selection,
    setSelection,
    selectCountry,
    countryRow,
    progress,
    selectedRegionVisited,
    confirmAction,
    setConfirmAction,
    executeConfirmAction,
    bucketMonth,
    setBucketMonth,
    bucketYear,
    setBucketYear,
    setData,
    setRegions,
    setBucket,
    handleDeleteBucketItem,
    askUnmarkDetail,
    detail,
    closeDialogs,
    language,
    placeLang,
    showPlanned,
    setShowPlanned,
    regionView,
    setRegionView,
    flights,
    showFlights,
    setShowFlights,
    colorMode,
    setColorMode,
    year,
    setYear,
    timelineOpen,
    setTimelineOpen,
    totals,
    zoomIn,
    zoomOut,
    bucketState,
    flyToPoint,
    pluginLayers,
    hiddenPluginLayers,
    togglePluginLayer,
    pins,
    reload,
    people,
    loadPeople,
    compareEnabled,
    dawarichEnabled,
    dawarichSub,
    openDawarich: (sub: 'wishes' | 'countries') => {
      setDawarichSub(sub);
      setProfileId(null);
      setPassportTab('dawarich');
      setPassportOpen(true);
    },
    ranking,
    me,
    hidden,
    setHidden,
    compareWith,
    startCompare: (p: AtlasPerson & { username: string; avatar_url: string | null }) => {
      setCompareWith(p);
      setCompareCodes(p.codes);
      setGapsOn(false);
      setPassportOpen(false);
    },
    stopCompare: () => {
      setCompareWith(null);
      setCompareCodes(null);
      setGapsOn(false);
    },
    gaps: gapsOn,
    setGaps: setGapsOn,
    badges,
    passportTab,
    setPassportTab,
    openPassport,
    profileId,
    setProfileId,
    profile: profileId === null ? null : ((people ?? []).find((p) => p.id === profileId) ?? null),
    passportOpen,
    setPassportOpen,
    query,
    setQuery,
    regionNameOf,
    placeHits,
    placesLoading,
    pickPlace,
    results,
    pickResult,
    loadRegionSearch,
  };
}

export type AtlasGlobeState = ReturnType<typeof useAtlasGlobe>;
