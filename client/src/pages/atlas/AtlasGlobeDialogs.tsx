import { Briefcase, CalendarClock, Layers } from 'lucide-react';
import React from 'react';
import AtlasCountryPlaces from '../../components/Atlas/AtlasCountryPlaces';
import ToggleSwitch from '../../components/Settings/ToggleSwitch';
import CountryFlag from '../../components/shared/CountryFlag';
import {
  DialogButton,
  DialogFooter,
  DialogHeader,
  DialogShell,
  DialogTile,
  FooterSpacer,
  NEUTRAL_TINT,
  fs,
} from '../../components/shared/DialogShell';
import CountryActionDialog from './AtlasCountryActionDialog';
import type { GlobeColorMode } from './atlasGlobePaint';
import { countryStatus } from './atlasModel';
import type { AtlasGlobeState } from './useAtlasGlobe';

const DETAIL_TITLE = 'atlas-globe-detail-title';
const LAYERS_TITLE = 'atlas-globe-layers-title';

/** The classic Atlas dialogs, opened from the globe: mark, unmark, wish, and a visited country's places. */
export function GlobeCountryDialogs({
  s,
  onOpenTrip,
}: {
  s: AtlasGlobeState;
  onOpenTrip: (id: number) => void;
}): React.ReactElement {
  return (
    <>
      <CountryActionDialog
        t={s.t}
        language={s.language}
        confirmAction={s.confirmAction}
        setConfirmAction={(v) => {
          s.setConfirmAction(v);
          if (typeof v !== 'function' && v === null) s.closeDialogs();
        }}
        executeConfirmAction={s.executeConfirmAction}
        bucketMonth={s.bucketMonth}
        setBucketMonth={s.setBucketMonth}
        bucketYear={s.bucketYear}
        setBucketYear={s.setBucketYear}
        setData={s.setData}
        visitedRegions={s.regions}
        setVisitedRegions={s.setRegions}
        bucketList={s.bucket}
        setBucketList={s.setBucket}
        handleDeleteBucketItem={s.handleDeleteBucketItem}
      />
      {s.detail && <CountryDetailDialog s={s} onOpenTrip={onOpenTrip} />}
    </>
  );
}

function CountryDetailDialog({
  s,
  onOpenTrip,
}: {
  s: AtlasGlobeState;
  onOpenTrip: (id: number) => void;
}): React.ReactElement | null {
  const d = s.detail;
  if (!d) return null;
  const row = s.data?.countries.find((c) => c.code === d.a2);
  const progress = s.progress;
  // Trips counted for this country without a place in it (a flight, a booking):
  // the places list below would leave them out, so they get a chip each.
  const placedTrips = new Set((d.data?.places ?? []).map((p) => p.trip_id));
  const tripsWithoutPlaces = (d.data?.trips ?? []).filter((trip) => !placedTrips.has(trip.id));
  return (
    <DialogShell
      onClose={s.closeDialogs}
      labelledBy={DETAIL_TITLE}
      width="detail"
      header={
        <DialogHeader
          tile={
            <span className="grid h-11 w-11 place-items-center">
              <CountryFlag code={d.a2} size={30} />
            </span>
          }
          tint={NEUTRAL_TINT}
          labelId={DETAIL_TITLE}
          onClose={s.closeDialogs}
          title={s.resolveName(d.a2)}
          sub={
            row
              ? `${row.tripCount} ${s.t('atlas.trips', { count: row.tripCount })}, ${row.placeCount} ${s.t('atlas.places', { count: row.placeCount })}`
              : undefined
          }
        />
      }
      footer={
        <DialogFooter>
          {d.data?.manually_marked && <DialogButton onClick={s.askUnmarkDetail}>{s.t('atlas.unmark')}</DialogButton>}
          <FooterSpacer />
          <DialogButton onClick={s.closeDialogs}>{s.t('common.close')}</DialogButton>
        </DialogFooter>
      }
    >
      {row && countryStatus(row) !== 'visited' && (
        <span
          className="inline-flex items-center gap-1.5 self-start rounded-full bg-surface-tertiary px-2.5 py-1 font-medium text-content-secondary"
          style={fs(12, 'caption')}
        >
          <CalendarClock size={12} /> {s.t('atlas.planned')}
        </span>
      )}
      {tripsWithoutPlaces.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tripsWithoutPlaces.map((trip) => (
            <button
              key={trip.id}
              type="button"
              onClick={() => onOpenTrip(trip.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-edge-faint bg-surface-card px-3 py-1.5 font-medium text-content transition-colors hover:bg-surface-hover"
              style={fs(12.5, 'caption')}
            >
              <Briefcase size={13} className="text-content-muted" /> {trip.title}
            </button>
          ))}
        </div>
      )}
      {progress && progress.total > 0 && (
        <div className="rounded-[14px] border border-edge-faint bg-surface-card px-4 py-3">
          <div className="flex items-baseline justify-between">
            <span className="text-content-secondary" style={fs(12.5, 'caption')}>
              {s.t('atlas.regions')}
            </span>
            <span className="font-semibold tabular-nums text-content" style={fs(13.5, 'body')}>
              {progress.visited} / {progress.total}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-tertiary">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-700"
              style={{ width: `${(progress.visited / Math.max(1, progress.total)) * 100}%` }}
            />
          </div>
        </div>
      )}
      {d.data ? (
        <AtlasCountryPlaces detail={d.data} onOpenTrip={onOpenTrip} />
      ) : (
        <div className="flex justify-center py-6">
          <div className="size-6 animate-spin rounded-full border-2 border-edge border-t-content" />
        </div>
      )}
    </DialogShell>
  );
}

/** What the globe shows: planned countries, flights, and what the colours mean. */
export function GlobeLayersDialog({ s, onClose }: { s: AtlasGlobeState; onClose: () => void }): React.ReactElement {
  const modes: Array<[GlobeColorMode, string]> = [
    ['country', s.t('atlas.globe.colorCountry')],
    ['status', s.t('atlas.globe.colorStatus')],
    ['year', s.t('atlas.globe.colorYear')],
  ];
  const row = (label: string, on: boolean, toggle: () => void) => (
    <div className="flex items-center gap-3 rounded-[14px] border border-edge-faint bg-surface-card px-4 py-3">
      <span className="flex-1 text-content" style={fs(13.5, 'body')}>
        {label}
      </span>
      <ToggleSwitch on={on} onToggle={toggle} label={label} />
    </div>
  );
  return (
    <DialogShell
      onClose={onClose}
      labelledBy={LAYERS_TITLE}
      width="narrow"
      header={
        <DialogHeader
          tile={
            <DialogTile>
              <Layers size={20} strokeWidth={1.9} />
            </DialogTile>
          }
          tint={NEUTRAL_TINT}
          labelId={LAYERS_TITLE}
          onClose={onClose}
          title={s.t('atlas.globe.layers')}
        />
      }
      footer={
        <DialogFooter>
          <FooterSpacer />
          <DialogButton variant="primary" onClick={onClose}>
            {s.t('common.close')}
          </DialogButton>
        </DialogFooter>
      }
    >
      <div className="flex flex-col gap-2">
        {row(s.t('atlas.showPlanned'), s.showPlanned, () => s.setShowPlanned(!s.showPlanned))}
        {row(s.t('atlas.regionView'), s.regionView, () => s.setRegionView(!s.regionView))}
        {!!s.flights?.routes.length &&
          row(s.t('atlas.globe.flights'), s.showFlights, () => s.setShowFlights(!s.showFlights))}
        {s.pluginLayers.map((l) => {
          const key = `${l.pluginId}:${l.id}`;
          return (
            <React.Fragment key={key}>
              {row(l.name || l.id, !s.hiddenPluginLayers.has(key), () => s.togglePluginLayer(key))}
            </React.Fragment>
          );
        })}
      </div>
      <div>
        <div className="mb-2 font-medium text-content-secondary" style={fs(12.5, 'caption')}>
          {s.t('atlas.globe.colorBy')}
        </div>
        <div className="flex gap-1 rounded-xl bg-surface-tertiary p-1">
          {modes.map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => s.setColorMode(m)}
              className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${s.colorMode === m ? 'bg-surface-card text-content shadow-sm' : 'text-content-muted hover:text-content'}`}
              style={fs(12.5, 'caption')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </DialogShell>
  );
}
