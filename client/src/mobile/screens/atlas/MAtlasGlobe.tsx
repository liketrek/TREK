import { Globe2, Layers, X } from 'lucide-react';
import React from 'react';
import { useSearchParams } from 'react-router';
import AtlasGlobe, { type AtlasGlobeHandle } from '../../../components/AtlasGlobe/AtlasGlobe';
import type { GlobeEngine } from '../../../components/AtlasGlobe/GlobeEngine';
import GlobePins, { type GlobePinsHandle } from '../../../components/AtlasGlobe/GlobePins';
import GlobeSky, { type GlobeSkyHandle } from '../../../components/AtlasGlobe/GlobeSky';
import '../../../components/AtlasGlobe/atlasGlobe.css';
import { segmentStyle } from '../../../components/Map/mapControlShadow';
import { useIsWide } from '../../../hooks/sizeClass';
import AtlasBadgeUnlock from '../../../pages/atlas/AtlasBadgeUnlock';
import AtlasGlobeSearch from '../../../pages/atlas/AtlasGlobeSearch';
import AtlasGlobeStatus from '../../../pages/atlas/AtlasGlobeStatus';
import AtlasGlobeTimeline from '../../../pages/atlas/AtlasGlobeTimeline';
import { COMPARE_COLORS, compareCounts } from '../../../pages/atlas/atlasGlobePaint';
import { countryStatus } from '../../../pages/atlas/atlasModel';
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe';
import { useAtlasGlobe } from '../../../pages/atlas/useAtlasGlobe';
import { useGlobeStats } from '../../../pages/atlas/useGlobeStats';
import MAtlasCountrySheets from './MAtlasCountrySheets';
import MAtlasLayersSheet from './MAtlasLayersSheet';
import MAtlasStatsCard, { MAtlasProgressCard } from './MAtlasStatsCard';
import MAtlasHub from './hub/MAtlasHub';

/**
 * The globe Atlas on the phone: the globe fills the screen under the shell,
 * search on top and the Atlas progress above the bottom nav.
 * State and data come from useAtlasGlobe.
 */
export default function MAtlasGlobe(): React.ReactElement {
  const globeRef = React.useRef<AtlasGlobeHandle>(null);
  const skyRef = React.useRef<GlobeSkyHandle>(null);
  const s = useAtlasGlobe({ globeRef, skyRef });
  const stats = useGlobeStats(s);
  const wide = useIsWide();
  const [layersOpen, setLayersOpen] = React.useState(false);
  const pinsRef = React.useRef<GlobePinsHandle>(null);
  // The dock's search button hands over with ?search=1, as on every screen: take
  // it off the address and put the cursor into the search.
  const [searchParams, setSearchParams] = useSearchParams();
  const [focusSearch, setFocusSearch] = React.useState(0);
  React.useEffect(() => {
    if (searchParams.get('search') == null) return;
    const next = new URLSearchParams(searchParams);
    next.delete('search');
    setSearchParams(next, { replace: true });
    setFocusSearch((n) => n + 1);
  }, [searchParams, setSearchParams]);
  // A plain function: AtlasGlobe reads its props through a ref, so a new one
  // each render costs nothing.
  const onFrame = (e: GlobeEngine) => {
    skyRef.current?.layout(e);
    pinsRef.current?.layout(e);
  };

  return (
    // h-dvh, as the classic phone Atlas: the shell gives no definite height (#1809).
    <div className="atlas-globe m-bleed relative h-dvh overflow-hidden">
      <AtlasGlobe
        key={s.globeAttempt}
        fetchBase={s.fetchBase}
        ref={globeRef}
        fetchJson={s.fetchJson}
        dark
        labelFor={s.labelFor}
        labelRegionsOf={s.labelRegionsOf}
        paint={s.paint}
        paintKey={s.paintKey}
        onSelect={s.onSelect}
        onReady={s.onReady}
        onFrame={onFrame}
        onError={(err) => s.setError(err instanceof Error ? err.message : String(err))}
        insetBottom={wide ? 170 : 144}
      />
      <div className="pointer-events-none absolute inset-0">
        <GlobeSky ref={skyRef} dark />
      </div>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <GlobePins ref={pinsRef} pins={s.pins} />
      </div>

      <AtlasGlobeStatus s={s} />
      <AtlasGlobeSearch
        s={s}
        focusSignal={focusSearch}
        className={`${wide ? 'end-[102px]' : 'end-[64px]'} start-3 top-[var(--m-safe-top,12px)]`}
      />
      <div className="ag-liquid pointer-events-auto absolute end-3 top-[var(--m-safe-top,12px)] z-30 flex h-11 items-center gap-0.5 rounded-full">
        {wide && (
          <button
            type="button"
            className={s.passportOpen ? 'ms-1 bg-accent text-accent-text' : 'ms-1 text-content-secondary'}
            style={segmentStyle(s.passportOpen)}
            onClick={() => s.openPassport(s.passportTab)}
            aria-label={s.t('atlas.globe.hub')}
            aria-haspopup="dialog"
            data-atlas-badges-btn
          >
            <Globe2 size={16} aria-hidden />
          </button>
        )}
        <button
          type="button"
          className={`grid size-11 place-items-center rounded-full ${layersOpen ? 'bg-accent text-accent-text' : 'text-content-secondary'}`}
          onClick={() => setLayersOpen(true)}
          aria-label={s.t('atlas.globe.layers')}
          aria-haspopup="dialog"
          aria-expanded={layersOpen}
        >
          <Layers size={18} aria-hidden />
        </button>
      </div>

      {wide ? <MAtlasStatsCard stats={stats} /> : <MAtlasProgressCard s={s} />}

      <AtlasGlobeTimeline s={s} className="end-3 start-3 top-[calc(var(--m-safe-top,12px)+56px)]" />
      <AtlasBadgeUnlock s={s} />
      <MAtlasLayersSheet s={s} open={layersOpen} onClose={() => setLayersOpen(false)} />
      <MAtlasCountrySheets s={s} />
      <MAtlasHub s={s} />
      <MCompareBar s={s} wide={wide} />
    </div>
  );
}

/**
 * The overlay with another traveller on the phone: who, the three counts with
 * their colours, the gaps switch and the way out, as one card above the numbers.
 */
function MCompareBar({ s, wide }: { s: AtlasGlobeState; wide: boolean }): React.ReactElement | null {
  const p = s.compareWith;
  if (!p) return null;
  const mine = (s.data?.countries ?? []).filter((c) => countryStatus(c) === 'visited').map((c) => c.code);
  const c = compareCounts(mine, p.codes);
  const keys: Array<[string, number, string]> = [
    [COMPARE_COLORS.both, c.both, s.t('atlas.globe.together')],
    [COMPARE_COLORS.theirs, c.theirsOnly, s.t('atlas.globe.onlyThem', { name: p.username })],
    [COMPARE_COLORS.mine, c.mineOnly, s.t('atlas.globe.onlyYou')],
  ];
  return (
    <div
      className={`ag-liquid pointer-events-auto absolute inset-x-3 z-30 flex flex-col gap-2 rounded-[20px] px-3.5 py-3 ${
        wide ? 'bottom-[calc(var(--bottom-nav-h,84px)+92px)]' : 'bottom-[calc(var(--bottom-nav-h,84px)+76px)]'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-body font-semibold">
          {s.t('atlas.globe.compareWith', { name: p.username })}
        </span>
        <button
          type="button"
          onClick={() => s.setGaps(!s.gaps)}
          aria-pressed={s.gaps}
          className={`rounded-full px-3 py-1.5 text-caption font-semibold ${s.gaps ? 'bg-accent text-accent-text' : 'bg-surface-tertiary text-content-secondary'}`}
        >
          {s.t('atlas.globe.gaps')}
        </button>
        <button
          type="button"
          onClick={s.stopCompare}
          aria-label={s.t('common.close')}
          className="grid size-8 place-items-center rounded-full text-content-muted"
        >
          <X size={15} />
        </button>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {keys.map(([color, n, label]) => (
          <span key={label} className="inline-flex items-center gap-1.5 text-caption">
            <i className="inline-block size-2.5 rounded-full" style={{ background: color }} />
            <b className="tabular-nums">{n}</b>
            <span className="text-content-muted">{label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
