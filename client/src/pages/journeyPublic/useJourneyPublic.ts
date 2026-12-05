import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useParams } from 'react-router'
import { journeyApi } from '../../api/client'
import { useSettingsStore } from '../../store/settingsStore'
import type { JourneyMapHandle } from '../../components/Journey/JourneyMap'
import { useIsMobile } from '../../hooks/useIsMobile'
import { DAY_COLORS } from '../../components/Journey/dayColors'
import { journeyMapStops } from '../../components/Journey/journeyMapStops'
import { posterlessVideo } from '../journeyDetail/JourneyDetailPage.helpers'
import {
  groupByDate, publicLinkAccessOf, unlockOutcomeOf,
  type PublicEntry, type PublicGalleryPhoto, type PublicLinkAccess, type PublicUnlockOutcome,
} from './journeyPublicModel'
import { useJourneyPublicSocial } from './useJourneyPublicSocial'
import { useJourneyMapLayers } from '../../components/Journey/useJourneyMapLayers'
import { journeyOpenAtEntryId } from '../../components/Journey/journeyOpenAt'
import { localIsoDate } from '../../utils/localDate'
import { journeySocialRepo } from '../../repo/journeySocialRepo'

type PublicJourneyRead = { token: string; revision: number } & (
  | { status: 'open'; data: Awaited<ReturnType<typeof journeyApi.getPublicJourney>> }
  | { status: 'locked' | 'expired' | 'error' }
)

function usePublicJourneyAccess(token: string | undefined) {
  const [response, setResponse] = useState<PublicJourneyRead | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  // React can keep the page mounted when the visitor follows a different link.
  const current = response && response.token === token && response.revision === reloadKey ? response : null
  const data = current?.status === 'open' ? current.data : null
  const loading = !!token && !current
  const error = !token || current?.status === 'error'
  const access: PublicLinkAccess = current?.status === 'locked' || current?.status === 'expired' ? current.status : 'open'

  useEffect(() => {
    if (!token) return
    let cancelled = false
    journeyApi.getPublicJourney(token)
      .then(d => {
        if (cancelled) return
        setResponse({ token, revision: reloadKey, status: 'open', data: d })
        void journeySocialRepo.recordPublicView(token)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const refused = publicLinkAccessOf(err)
        setResponse({ token, revision: reloadKey, status: refused ?? 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [token, reloadKey])

  /**
   * Send the password a reader typed. On 'ok' the server has set the link's
   * cookie and the journey loads; every other outcome is for the password card
   * to word ('wrong', 'rate_limited', 'expired', 'failed').
   */
  const unlock = useCallback(async (password: string): Promise<PublicUnlockOutcome> => {
    if (!token) return 'failed'
    try {
      await journeySocialRepo.unlockPublicJourney(token, password)
    } catch (err) {
      const outcome = unlockOutcomeOf(err)
      if (outcome === 'expired') setResponse({ token, revision: reloadKey, status: 'expired' })
      return outcome
    }
    setReloadKey(n => n + 1)
    return 'ok'
  }, [token, reloadKey])

  return { data, loading, error, access, unlock }
}

/**
 * Public-journey (read-only share) data hook — owns the token fetch, the
 * loading/error state, the view state (timeline/gallery/map, lightbox, language
 * picker, active + viewing entry) and all the timeline/map derivations.
 * JourneyPublicPage stays a wiring container: it keeps the presentational
 * helpers (photoUrl, formatDate, mood/weather config) and the render functions
 * next to the JSX, and computes the t()-dependent `availableViews` itself.
 * Behaviour is identical to the previous in-component logic.
 */
export function useJourneyPublic() {
  const { token } = useParams()
  const { data, loading, error, access, unlock } = usePublicJourneyAccess(token)
  const isMobile = useIsMobile()
  const [view, setView] = useState<'timeline' | 'gallery' | 'map'>('timeline')
  const [lightbox, setLightbox] = useState<{ photos: { id: string; src: string; thumbSrc?: string; caption?: string | null; mediaType?: string | null }[]; index: number } | null>(null)
  const [showLangPicker, setShowLangPicker] = useState(false)
  const locale = useSettingsStore(s => s.settings.language) || 'en'
  const mapRef = useRef<JourneyMapHandle>(null)
  // The desktop feed, for the day picker to scroll (#2998).
  const feedRef = useRef<HTMLDivElement>(null)
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null)
  const [viewingEntry, setViewingEntry] = useState<PublicEntry | null>(null)

  const handleMarkerClick = useCallback((entryId: string) => {
    setActiveEntryId(entryId)
    mapRef.current?.highlightMarker(entryId)
    document.querySelector(`[data-entry-id="${entryId}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  // #1702, #1669: what a reader may do besides reading, as the owner allows it.
  const social = useJourneyPublicSocial(token, data?.interaction)

  const entries = (data?.entries || []) as PublicEntry[]
  const gallery = (data?.gallery || []) as PublicGalleryPhoto[]
  const perms = data?.permissions || {}
  const journey = data?.journey || {}
  const stats = data?.stats || {}

  const timelineEntries = useMemo(() => entries, [entries])
  const groupedEntries = useMemo(() => groupByDate(timelineEntries), [timelineEntries])
  // Chronological throughout: this is what the day colours and the stop numbers are
  // derived from, so flipping the reading order must not renumber the trip.
  const sortedDates = useMemo(() => [...groupedEntries.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), [groupedEntries])
  const allPhotos = gallery

  // Map entries with day color/label for colored markers.
  // dayIdx is derived from sortedDates (ALL timeline dates) so marker colors
  // stay in sync with the timeline day headers even when some days have no locations.
  // The marker number used to be the stop's position *within* its day, while the
  // timeline heading showed the day number — two different numbers in the same
  // colour, and on mobile the heading is not rendered at all, so the key was
  // missing entirely (#1962). It is now the stop's place in the whole journey, so
  // every number appears exactly once and the colour still groups the day.
  const sidebarMapItems = useMemo(() => {
    return journeyMapStops(timelineEntries).map(({ entry: e, stop }) => {
      const dayIdx = sortedDates.indexOf(e.entry_date)
      return {
        id: String(e.id),
        lat: e.location_lat!,
        lng: e.location_lng!,
        title: e.title || '',
        mood: e.mood,
        created_at: e.entry_date,
        entry_date: e.entry_date,
        dayColor: DAY_COLORS[dayIdx % DAY_COLORS.length],
        dayLabel: stop,
        // Through the share token, like every other picture on this page: the
        // reader has no session, so `/api/photos/:id` would answer 401. The
        // poster rather than the file, as the owner's own map card does, since
        // /original is the whole clip for a video; a clip that came up without
        // a poster is dropped instead of holding a blank slot (#2341).
        photoUrls: (e.photos ?? [])
          .filter(p => !posterlessVideo(p))
          .slice(0, 3)
          .map(p => `/api/public/journey/${token}/photos/${p.photo_id}/thumbnail`),
      }
    })
  }, [timelineEntries, sortedDates, token])

  // The same number the marker carries, so the timeline is the key to the map
  // rather than a second, unrelated numbering.
  const stopNumberById = useMemo(() => {
    const m = new Map<string, number>()
    sidebarMapItems.forEach(i => {
      if (i.dayLabel !== null) m.set(i.id, i.dayLabel)
    })
    return m
  }, [sidebarMapItems])

  // Photos that know where they were taken. Only meaningful when the map is shared —
  // the server nulls the coordinates otherwise, so this comes out empty by itself.
  const mapPhotos = useMemo(
    () => gallery
      .filter(p => typeof p.lat === 'number' && typeof p.lng === 'number')
      .map(p => ({ id: String(p.id), lat: p.lat!, lng: p.lng!, photoId: p.photo_id })),
    [gallery],
  )

  // The shared map's layers (JRN-04): the server cuts them to what the link
  // shares, so the switches only ever hide. Read only while the map is shared.
  const entryIdsOnMap = useMemo(() => new Set(sidebarMapItems.map(i => i.id)), [sidebarMapItems])
  const entryById = useMemo(() => new Map(((data?.entries ?? []) as PublicEntry[]).map(e => [e.id, e])), [data?.entries])
  const dateOfEntry = useCallback((entryId: number) => entryById.get(entryId)?.entry_date ?? null, [entryById])
  const entryTitleOf = useCallback((entryId: number) => {
    const entry = entryById.get(entryId)
    return entry ? entry.title || entry.location_name || null : null
  }, [entryById])
  const colorOfDay = useCallback((date: string) => {
    const dayIdx = sortedDates.indexOf(date)
    return dayIdx === -1 ? null : DAY_COLORS[dayIdx % DAY_COLORS.length]
  }, [sortedDates])
  const mapLayers = useJourneyMapLayers({
    source: token && perms.share_map ? { token } : null,
    entryIdsOnMap,
    photoCount: mapPhotos.length,
    colorOfDay,
    dateOfEntry,
  })

  // A journey shared while the trip is still running reads like a blog, so the owner
  // can publish it newest-first (#1614). The reader may flip it either way; only the
  // display order changes, never the numbering.
  const [newestFirst, setNewestFirst] = useState<boolean | null>(null)
  const effectiveNewestFirst = newestFirst ?? !!perms.newest_first
  const displayDates = useMemo(
    () => (effectiveNewestFirst ? [...sortedDates].reverse() : sortedDates),
    [sortedDates, effectiveNewestFirst],
  )
  // The phone's map carousel keeps the trip in time order, so newest-first there means
  // opening on the latest day instead of reversing the cards (#2851).
  const openAtEntryId = useMemo(
    () => journeyOpenAtEntryId(timelineEntries, { today: localIsoDate(), newestFirst: effectiveNewestFirst }),
    [timelineEntries, effectiveNewestFirst],
  )

  // Two-column desktop layout: timeline feed left + sticky map right
  const desktopTwoColumn = !isMobile && perms.share_timeline && perms.share_map

  // Set default view based on permissions
  useEffect(() => {
    if (!perms.share_timeline && perms.share_gallery) setView('gallery')
    else if (!perms.share_timeline && !perms.share_gallery && perms.share_map) setView('map')
  }, [perms])

  // When switching to desktop two-column, 'map' standalone tab no longer exists
  useEffect(() => {
    if (desktopTwoColumn && view === 'map') setView('timeline')
  }, [desktopTwoColumn, view])

  return {
    token, data, loading, error, access, unlock, social, isMobile, locale,
    view, setView, lightbox, setLightbox, showLangPicker, setShowLangPicker,
    mapRef, feedRef, activeEntryId, setActiveEntryId, viewingEntry, setViewingEntry, handleMarkerClick,
    perms, journey, stats,
    timelineEntries, groupedEntries, sortedDates, displayDates, sidebarMapItems, allPhotos, stopNumberById, mapPhotos,
    mapLayers, entryTitleOf,
    newestFirst: effectiveNewestFirst, setNewestFirst, openAtEntryId,
    desktopTwoColumn,
  }
}
