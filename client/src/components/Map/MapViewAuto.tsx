import { Suspense } from 'react'
import { AlertTriangle, Clock, CloudOff, Info } from 'lucide-react'
import { Tooltip } from '../shared/Tooltip'
import { MapView } from './MapView'
import ErrorBoundary from '../shared/ErrorBoundary'
import { MapViewGLMapbox, MapViewGLMaplibre } from './glLazy'
import { useEffectiveMapEngine } from './useEffectiveMapEngine'
import { useRoadtripHazards } from './useRoadtripHazards'
import { useTranslation } from '../../i18n/TranslationContext'
import type { MapViewAutoProps, MapViewProps } from './mapViewContract'

// Picks the renderer for the trip map from the user's settings, Leaflet or one
// of the two GL engines, and keeps a usable map whatever happens to the chosen
// one: no WebGL2, a failed GL chunk, or no connection. The choice itself lives
// in useEffectiveMapEngine, which the journey map shares.
//
// Offline maps: "prepare for offline" stores the OpenFreeMap basemap for every
// trip, whatever the provider (sync/tilePrefetcher.ts). Offline, a map whose own
// basemap cannot be drawn from storage (Mapbox, another OpenFreeMap style, a
// raster template the device cannot serve) switches to that stored basemap,
// with the same markers, routes and tracks, and says so with a small pill. It
// switches back once the connection returns. See offlineBasemap.ts.
export function MapViewAuto(props: MapViewAutoProps) {
  const { t } = useTranslation()
  const hazards = useRoadtripHazards(props.tripId, !!props.clusterLoosely)
  // `dawarichTrack` arrives as a prop rather than being fetched here: the pill
  // that switches it on lives at page level and needs the load status, so the
  // fetch sits in useTripPlanner and both shells read the same one.
  // The one cast between what callers pass and what the renderers type: pins
  // without trip_id (see MapViewAutoProps). Neither renderer reads trip_id.
  const mapProps = { ...props, hazards: hazards.feed?.hazards } as MapViewProps
  const { engine: glProvider, styleOverride, tileUrlOverride, pill: pillState } = useEffectiveMapEngine(mapProps.tileUrl)
  if (tileUrlOverride) mapProps.tileUrl = tileUrlOverride
  const pill = pillState?.kind === 'toggle'
    ? (
      <OfflineBasemapPill
        label={pillState.pressed ? t('map.offlineBasemap') : t('map.offlineShowStored')}
        pressed={pillState.pressed}
        onToggle={pillState.onToggle}
      />
    )
    : pillState && <OfflineBasemapPill label={t('map.offlineBasemap')} />
  // One chunk per engine: picking the binding here is what keeps mapbox-gl and
  // maplibre-gl out of each other's downloads.
  const MapViewGL = glProvider === 'maplibre-gl' ? MapViewGLMaplibre : MapViewGLMapbox
  if (glProvider) {
    // Render the previous Leaflet map as the fallback so there's no blank flash
    // while the GL chunk loads on first use.
    return (
      // Outside the Suspense on purpose: Suspense handles the pending promise,
      // a rejected one (chunk gone after a deploy) throws past it. Falling back
      // to Leaflet keeps a usable map instead of an error card.
      // resetKeys: with two engine chunks, a failure under one provider must not
      // keep showing Leaflet after the user switches to the other.
      <>
        <ErrorBoundary boundaryId="map:gl" resetKeys={[glProvider]} fallback={<MapView {...mapProps} />}>
          <Suspense fallback={<MapView {...mapProps} />}>
            <MapViewGL {...mapProps} glProvider={glProvider} styleOverride={styleOverride} />
          </Suspense>
        </ErrorBoundary>
        {pill}
      </>
    )
  }
  return (
    <>
      <MapView {...mapProps} />
      {pill}
    </>
  )
}

const PILL = 'absolute inset-x-0 z-[5] mx-auto flex w-fit items-center gap-1.5 rounded-full border border-edge bg-surface-card px-3 py-1 text-caption font-semibold text-content-secondary shadow-sm backdrop-blur-md bottom-[calc(var(--bottom-nav-h,0px)+12px)]'

/**
 * Says the map on screen is the stored offline basemap, not the user's own. With
 * onToggle it is a switch between the user's map (as far as it was viewed and
 * stored) and the stored trip region.
 */
function OfflineBasemapPill({ label, pressed, onToggle }: { label: string; pressed?: boolean; onToggle?: () => void }) {
  if (onToggle) {
    return (
      <button type="button" onClick={onToggle} aria-pressed={pressed} className={`${PILL} pointer-events-auto`}>
        <CloudOff size={13} strokeWidth={2.2} aria-hidden="true" />
        {label}
      </button>
    )
  }
  return (
    <div role="status" className={`${PILL} pointer-events-none`}>
      <CloudOff size={13} strokeWidth={2.2} aria-hidden="true" />
      {label}
    </div>
  )
}
