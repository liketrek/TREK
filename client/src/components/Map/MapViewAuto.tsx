import { Suspense } from 'react'
import { MapView } from './MapView'
import ErrorBoundary from '../shared/ErrorBoundary'
import { MapViewGLMapbox, MapViewGLMaplibre } from './glLazy'
import { useEffectiveMapEngine } from './useEffectiveMapEngine'
import { BasemapPill } from './BasemapPill'
import { useRoadtripHazards } from './useRoadtripHazards'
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
  const hazards = useRoadtripHazards(props.tripId, !!props.clusterLoosely)
  // `dawarichTrack` arrives as a prop rather than being fetched here: the pill
  // that switches it on lives at page level and needs the load status, so the
  // fetch sits in useTripPlanner and both shells read the same one.
  // The one cast between what callers pass and what the renderers type: pins
  // without trip_id (see MapViewAutoProps). Neither renderer reads trip_id.
  const mapProps = { ...props, hazards: hazards.feed?.hazards } as MapViewProps
  const { engine: glProvider, styleOverride, tileUrlOverride, pill: pillState } = useEffectiveMapEngine(mapProps.tileUrl)
  if (tileUrlOverride) mapProps.tileUrl = tileUrlOverride
  const pill = <BasemapPill state={pillState} />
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
