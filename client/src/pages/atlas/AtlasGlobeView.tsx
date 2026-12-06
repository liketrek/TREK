import { Layers, Minus, Plus, X } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router';
import AtlasGlobe, { type AtlasGlobeHandle } from '../../components/AtlasGlobe/AtlasGlobe';
import type { GlobeEngine } from '../../components/AtlasGlobe/GlobeEngine';
import GlobePins, { type GlobePinsHandle } from '../../components/AtlasGlobe/GlobePins';
import GlobeSky, { type GlobeSkyHandle } from '../../components/AtlasGlobe/GlobeSky';
import GlobeStatsBar from '../../components/AtlasGlobe/GlobeStatsBar';
import '../../components/AtlasGlobe/atlasGlobe.css';
import Navbar from '../../components/Layout/Navbar';
import { segmentStyle } from '../../components/Map/mapControlShadow';
import CountryFlag from '../../components/shared/CountryFlag';
import { fs } from '../../components/shared/DialogShell';
import AtlasBadgeUnlock from './AtlasBadgeUnlock';
import { GlobeCountryDialogs, GlobeLayersDialog } from './AtlasGlobeDialogs';
import AtlasGlobePassport from './AtlasGlobePassport';
import AtlasGlobeSearch from './AtlasGlobeSearch';
import AtlasGlobeStatus from './AtlasGlobeStatus';
import AtlasGlobeTimeline from './AtlasGlobeTimeline';
import AtlasHubRail from './AtlasHubRail';
import { COMPARE_COLORS, compareCounts } from './atlasGlobePaint';
import { countryColor, countryStatus } from './atlasModel';
import { useAtlasGlobe, type AtlasGlobeState } from './useAtlasGlobe';
import { useGlobeStats } from './useGlobeStats';

const PLANNED_DOT = '#818cf8'; // theme-lint-disable: the planned map paint, so the chip matches the globe

/** The globe Atlas on desktop. State lives in useAtlasGlobe; this file is layout. */
export default function AtlasGlobeView(): React.ReactElement {
  const globeRef = React.useRef<AtlasGlobeHandle>(null);
  const skyRef = React.useRef<GlobeSkyHandle>(null);
  const s = useAtlasGlobe({ globeRef, skyRef });
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [layersOpen, setLayersOpen] = React.useState(false);
  const stats = useGlobeStats(s);
  const pinsRef = React.useRef<GlobePinsHandle>(null);
  const navigate = useNavigate();

  // A plain function: AtlasGlobe reads its props through a ref, so a new one
  // each render costs nothing.
  const onFrame = (e: GlobeEngine) => {
    skyRef.current?.layout(e);
    pinsRef.current?.layout(e);
    const root = rootRef.current;
    if (root) {
      const moving = e.isMorphing() ? '1' : '0';
      if (root.dataset.moving !== moving) root.dataset.moving = moving;
    }
  };

  return (
    <div className="min-h-screen">
      <Navbar />
      <div
        ref={rootRef}
        className="atlas-globe fixed inset-x-0"
        style={{ top: 'var(--nav-h)', height: 'calc(100dvh - var(--nav-h))' }}
      >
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
          onHover={s.onHover}
          onSelect={s.onSelect}
          onReady={s.onReady}
          onFrame={onFrame}
          onError={(err) => s.setError(err instanceof Error ? err.message : String(err))}
        />
        <div className="pointer-events-none absolute inset-0">
          <GlobeSky ref={skyRef} dark />
        </div>
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <GlobePins ref={pinsRef} pins={s.pins} />
        </div>
        <GlobeStatsBar stats={stats} />

        <AtlasGlobeSearch s={s} />
        <div
          className="ag-liquid pointer-events-auto absolute end-[22px] top-[18px] flex items-center rounded-full p-1"
          style={{ gap: 2 }}
        >
          <button
            type="button"
            className={layersOpen ? 'bg-accent text-accent-text' : 'text-content-secondary hover:text-content'}
            style={segmentStyle(layersOpen)}
            onClick={() => setLayersOpen((o) => !o)}
            aria-expanded={layersOpen}
            title={s.t('atlas.globe.layers')}
          >
            <Layers size={16} />
          </button>
        </div>
        <AtlasHubRail s={s} className="end-[22px] top-1/2 -translate-y-1/2" />
        {layersOpen && <GlobeLayersDialog s={s} onClose={() => setLayersOpen(false)} />}

        <div
          className="ag-liquid pointer-events-auto absolute bottom-[22px] end-[var(--atlas-control-inset)] flex w-[var(--atlas-zoom-width)] flex-col items-center rounded-[22px] p-1"
          style={{ gap: 2 }}
        >
          <button
            type="button"
            className="text-content-secondary hover:text-content"
            style={segmentStyle(false)}
            onClick={s.zoomIn}
            aria-label="+"
          >
            <Plus size={16} />
          </button>
          <span aria-hidden className="my-0.5 h-px w-5 bg-edge" />
          <button
            type="button"
            className="text-content-secondary hover:text-content"
            style={segmentStyle(false)}
            onClick={s.zoomOut}
            aria-label="-"
          >
            <Minus size={16} />
          </button>
        </div>

        <CompareBanner s={s} />
        <AtlasGlobeTimeline s={s} />
        <AtlasBadgeUnlock s={s} />
        <AtlasGlobePassport s={s} />
        <HoverChip s={s} />
        <GlobeCountryDialogs s={s} onOpenTrip={(id) => navigate(`/trips/${id}`)} />

        <AtlasGlobeStatus s={s} />
        <div className="ag-faint absolute bottom-[8px] end-[18px] flex gap-3" style={fs(10, 'caption')}>
          {(s.manifest?.attribution ?? []).map((a) => (
            <span key={a}>{a}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

type HoverHit = NonNullable<AtlasGlobeState['hover']>['hit'];

/** What the hover chip says under the name: trips and places and when, or a region's country and places. */
function hoverFacts(s: AtlasGlobeState, hit: HoverHit): string[] {
  const facts: string[] = [];
  if (hit.kind === 'region') {
    const regionRow = (s.regions[hit.a2] ?? []).find((r) => r.code === hit.code);
    facts.push(s.resolveName(hit.a2));
    if (regionRow?.placeCount)
      facts.push(`${regionRow.placeCount} ${s.t('atlas.places', { count: regionRow.placeCount })}`);
    return facts;
  }
  const row = s.data?.countries.find((c) => c.code === hit.a2);
  if (!row || (row.tripCount === 0 && row.placeCount === 0)) return facts;
  facts.push(
    `${row.tripCount} ${s.t('atlas.trips', { count: row.tripCount })}, ${row.placeCount} ${s.t('atlas.places', { count: row.placeCount })}`
  );
  const first = row.firstVisit?.slice(0, 4);
  const last = row.lastVisit?.slice(0, 4);
  if (first) facts.push(first === last || !last ? first : `${first} \u2192 ${last}`);
  return facts;
}

/** Whether what is under the pointer is visited or planned, and the colour of its dot. */
function hoverStatus(s: AtlasGlobeState, hit: HoverHit): { label: string; dot: string | undefined } | null {
  const row = hit.kind === 'country' ? s.data?.countries.find((c) => c.code === hit.a2) : undefined;
  const regionRow = hit.kind === 'region' ? (s.regions[hit.a2] ?? []).find((r) => r.code === hit.code) : undefined;
  const status = row ? countryStatus(row) : regionRow ? (regionRow.status ?? 'visited') : null;
  if (!status) return null;
  const a3 = hit.kind === 'country' ? s.manifest?.countries[hit.index]?.a3 : undefined;
  if (status === 'visited') return { label: s.t('atlas.globe.visited'), dot: a3 ? countryColor(a3) : undefined };
  return { label: s.t('atlas.planned'), dot: PLANNED_DOT };
}

function HoverChip({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  const h = s.hover;
  if (!h) return null;
  const hit = h.hit;
  const name = hit.kind === 'country' ? (hit.a2 ? s.resolveName(hit.a2) : '') : (hit.name ?? '');
  if (!name) return null;
  const status = hoverStatus(s, hit);
  const statusLabel = status?.label ?? null;
  const dotColor = status?.dot;
  const facts = hoverFacts(s, hit);
  return (
    <div
      className="ag-liquid pointer-events-none absolute z-30 whitespace-nowrap rounded-xl px-3 py-1.5"
      style={{ left: h.x, top: h.y, transform: 'translate(-50%, calc(-100% - 14px))' }} // rtl-lint-disable: a measured pointer position, physical on purpose
    >
      <div className="flex items-center gap-2 text-caption">
        {hit.kind === 'country' && hit.a2 && <CountryFlag code={hit.a2} size={14} />}
        <b className="font-semibold">{name}</b>
      </div>
      {statusLabel && (
        <div
          className="mt-0.5 flex items-center gap-1.5 text-caption font-medium"
          style={{ color: 'var(--ag-ink)', opacity: 0.9 }}
        >
          <span
            className="inline-block size-2 rounded-full"
            style={{
              background: dotColor ?? 'var(--ag-accent)',
              boxShadow: `0 0 8px ${dotColor ?? 'var(--ag-accent)'}`,
            }}
          />
          {statusLabel}
        </div>
      )}
      {facts.map((f) => (
        <div key={f} className="ag-muted mt-0.5 text-caption tabular-nums">
          {f}
        </div>
      ))}
    </div>
  );
}

function CompareBanner({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  const p = s.compareWith;
  if (!p) return null;
  const mine = (s.data?.countries ?? []).filter((c) => countryStatus(c) === 'visited').map((c) => c.code);
  const c = compareCounts(mine, p.codes);
  const key = (color: string, n: number, label: string) => (
    <span className="flex items-center gap-1.5">
      <i className="inline-block size-2.5 rounded-full" style={{ background: color }} />
      <b className="ag-num">{n}</b>
      <span className="ag-muted">{label}</span>
    </span>
  );
  return (
    <div className="ag-liquid absolute start-1/2 top-[72px] z-30 flex -translate-x-1/2 items-center gap-4 whitespace-nowrap rounded-full py-2 pe-2 ps-2.5 text-caption rtl:translate-x-1/2">
      <span
        className="grid size-7 place-items-center rounded-full font-semibold"
        style={{ background: AVATAR_GRADIENT, color: 'white' }}
      >
        {p.username.slice(0, 1).toUpperCase()}
      </span>
      <span className="font-medium">{p.username}</span>
      {key(COMPARE_BOTH, c.both, s.t('atlas.globe.together'))}
      {key(COMPARE_THEIRS, c.theirsOnly, s.t('atlas.globe.onlyThem', { name: p.username }))}
      {key(COMPARE_MINE, c.mineOnly, s.t('atlas.globe.onlyYou'))}
      <button
        type="button"
        data-on={s.gaps ? '1' : '0'}
        className="ag-btn rounded-full px-3 py-1.5 font-medium"
        onClick={() => s.setGaps(!s.gaps)}
      >
        {s.t('atlas.globe.gaps')}
      </button>
      <button
        type="button"
        className="ag-muted grid size-7 place-items-center rounded-full"
        onClick={s.stopCompare}
        aria-label="Close"
      >
        <X size={14} />
      </button>
    </div>
  );
}

const { both: COMPARE_BOTH, theirs: COMPARE_THEIRS, mine: COMPARE_MINE } = COMPARE_COLORS;
const AVATAR_GRADIENT = 'linear-gradient(135deg, #a78bfa, #f472b6)'; // theme-lint-disable: avatar of the compared traveller
