import { Suspense, useImperativeHandle, useRef, type Ref } from 'react'
import { OFM_DARK, OFM_POSITRON } from '../../constants/mapDefaults'
import { useTileUrl } from '../../hooks/useTileUrl'
import JourneyMap, { type JourneyMapHandle } from './JourneyMap'
import ErrorBoundary from '../shared/ErrorBoundary'
import type { JourneyMapGLHandle } from './JourneyMapGL'

import { BasemapPill } from '../Map/BasemapPill'
import { JourneyMapGLMapbox, JourneyMapGLMaplibre } from '../Map/glLazy'
import { useEffectiveMapEngine } from '../Map/useEffectiveMapEngine'
import type { JourneyTrack } from '@trek/shared'
import type { MapPhoto } from './journeyPhotoLayer'
import type { JourneyMapLayerVisibility } from './journeyMapLayers'
import type { JourneyMapMark } from './journeyMapMarks'
import type { BaseLayer } from '../Map/MapLayerSwitcher'

// Unified handle — both providers expose the same three methods.
export type JourneyMapAutoHandle = JourneyMapHandle

interface MapEntry {
  id: string
  lat: number
  lng: number
  title?: string | null
  location_name?: string | null
  mood?: string | null
  entry_date: string
  dayColor?: string
  /** Null leaves the pin unnumbered: a draft the share link does not count. */
  dayLabel?: number | null
}

interface Props {
  ref?: Ref<JourneyMapAutoHandle>
  checkins: unknown[]
  entries: MapEntry[]
  trail?: { lat: number; lng: number }[]
  tracks?: JourneyTrack[]
  height?: number
  dark?: boolean
  activeMarkerId?: string | null
  onMarkerClick?: (id: string, type?: string) => void
  fullScreen?: boolean
  paddingBottom?: number
  /**
   * How much of the map's leading edge a bar laid over it covers (the touch
   * shell's rail), in px: framing keeps the journey clear of it. Read when the
   * map frames, so a change alone does not rebuild the map.
   */
  paddingStart?: number
  /** Open the entry a marker card names when the card is tapped, both renderers. */
  onMarkerCardClick?: (entryId: string) => void
  /** Open an entry's photos from the marker card's thumbnail strip. GL renderer only. */
  onMarkerPhotoClick?: (entryId: string, photoIndex: number) => void
  /** Geotagged photos as thumbnails on the map, both renderers (#2453). */
  photos?: MapPhoto[]
  onPhotoClick?: (photoIds: string[]) => void
  /** JRN-04: the layers the reader shows, and the plan and stay marks, both renderers. */
  layerVisibility?: JourneyMapLayerVisibility
  marks?: JourneyMapMark[]
  onMarksPick?: (marks: JourneyMapMark[]) => void
  plannedEntryIds?: ReadonlySet<string>
  /** The reader's base layer (#2594), both renderers. */
  baseLayer?: BaseLayer
}

function JourneyMapAuto({ ref, ...props }: Props) {
  const leafletRef = useRef<JourneyMapHandle>(null)
  const glRef = useRef<JourneyMapGLHandle>(null)

  // The template the Leaflet journey map resolves for itself (JourneyMap.tsx), so
  // a MapLibre map drawing the user's template shows the same one.
  const tileUrl = useTileUrl(props.dark ? OFM_DARK : OFM_POSITRON)
  // The engine and the offline basemap, decided as for the trip map: a token-less
  // Mapbox, a browser without WebGL2 or a template MapLibre cannot draw here
  // falls back to Leaflet, and offline the stored basemap stands in with a pill.
  const { engine, styleOverride, tileUrlOverride, pill } = useEffectiveMapEngine(tileUrl)
  const useGL = engine !== null
  const glProvider = engine ?? 'mapbox-gl'

  useImperativeHandle(ref, () => ({
    highlightMarker: (id) => (glRef.current ?? leafletRef.current)?.highlightMarker(id),
    focusMarker: (id) => (glRef.current ?? leafletRef.current)?.focusMarker(id),
    invalidateSize: () => (glRef.current ?? leafletRef.current)?.invalidateSize(),
  }), [])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leaflet = <JourneyMap ref={leafletRef} {...(props as any)} basemapOverride={tileUrlOverride} />
  // One chunk per engine — see MapViewAuto.
  const JourneyMapGL = glProvider === 'maplibre-gl' ? JourneyMapGLMaplibre : JourneyMapGLMapbox
  return (
    <>
      {useGL ? (
        // See MapViewAuto: the boundary has to sit outside the Suspense to catch a
        // chunk that never arrives.
        <ErrorBoundary boundaryId="journey-map:gl" resetKeys={[glProvider]} fallback={leaflet}>
          <Suspense fallback={<div className="h-full w-full bg-surface-tertiary" style={{ height: props.height }} aria-busy="true" />}>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            <JourneyMapGL ref={glRef} {...(props as any)} glProvider={glProvider} styleOverride={styleOverride} />
          </Suspense>
        </ErrorBoundary>
      ) : leaflet}
      <BasemapPill state={pill} />
    </>
  )
}

export default JourneyMapAuto
