import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMatch, useNavigate, useParams, useSearchParams } from 'react-router'
import { useTranslation } from '../../i18n'
import { useElementSize } from '../../hooks/useElementSize'
import { useElementRect } from '../../hooks/useElementRect'
import { useMapLock } from '../../hooks/useMapLock'
import { useSettingsStore } from '../../store/settingsStore'
import { useAuthStore } from '../../store/authStore'
import { useToast } from '../../components/shared/Toast'
import { collectionsApi } from '../../api/collections'
import { downloadCollectionFile, downloadCollectionGpx, downloadCollectionKml, type CollectionExportFormat } from '../../components/Collections/collectionFile'
import { getApiErrorMessage } from '../../types'
import { PLACES_SAVED, placesPath } from '../../utils/placesRoutes'
import { carryKey, type CopyCarry, type CopyCarryOptions } from '../../components/Collections/useTripCopyPicker'
import { useLibraryCount } from '../../components/Collections/useLibraryCount'
import { canAddToCollection, canRemoveFromCollection, collectionRoleOf } from '../../utils/collectionAccess'
import { addListener, removeListener } from '../../api/websocket'
import { useCollectionStore, ALL_SAVED } from '../../store/collectionStore'
import { copiesOf, distinctPlaces } from '../../store/collectionUnion'
import type { ActiveCollectionId } from '../../store/collectionStore'
import { useSaveToCollectionStore } from '../../store/saveToCollectionStore'
import { categoriesApi } from '../../api/client'
import type { Collection, CollectionStatus, CollectionFile } from '@trek/shared'
import type { Category, Place } from '../../types'
import { filterPlaces, sortPlaces, statusCounts, distinctStatusCounts, mappablePlaces, presentCategories, presentLabels } from './collectionsModel'
import type { CollectionLabelUpdateRequest } from '@trek/shared'

/** Quiet time after the last collections:* event before the page reloads. */
const WS_RELOAD_SETTLE_MS = 400

/**
 * Collections page logic — owns the page-local UI state (new/edit-list forms,
 * mobile rail drawer), pulls the collection store, wires the WebSocket live sync
 * (incl. collections:deleted clearing the active list) and keeps the route param
 * (/places/:id) in sync with the active list. CollectionsPage stays a pure
 * wiring container around the rail + toolbar + view JSX.
 */
export function useCollections({ placeLinkState }: { placeLinkState?: unknown } = {}) {
  const { t, language } = useTranslation()
  const navigate = useNavigate()
  const { id: routeId } = useParams<{ id: string }>()
  // /places is the overview of every place (PLC-07); the lists live below it.
  const isLibraryRoute = useMatch({ path: '/places', end: true }) != null;
  const toast = useToast()

  const dm = useSettingsStore(s => s.settings.dark_mode)
  const dark = dm === true || dm === 'dark' || (dm === 'auto' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  // Desktop breakpoint for the list+map split (list view only). Below it the
  // list stays single-column and the map is its own view.
  const [isWide, setIsWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const on = () => setIsWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  // Measure the hero so the list rail can be kept at least as tall as it.
  const hero = useElementSize<HTMLDivElement>()
  // Measure the split's list column so the place-detail sheet can dock over it.
  const listCol = useElementRect<HTMLDivElement>()
  // ...and the map column, so on a full map the sheet docks on the map's own edge.
  const mapCol = useElementRect<HTMLDivElement>()
  // The trip map's padlock (#2010): a locked map stays put when a place is picked.
  const [mapLocked, toggleMapLocked] = useMapLock()

  const store = useCollectionStore()
  const {
    collections, activeId, places, members, labels, incomingInvites,
    view, statusFilter, categoryFilter, ratingFilter, labelFilter, sortMode, search, selectedPlaceId, selectMode, selectedIds,
    loading, placesLoading: readingPlaces,
    loadAll, setActive, refreshActive, loadCollection,
    deleteCollection,
    setStatus, updatePlace, uploadPlaceImage, ratePlace, deletePlace, deleteMany, copyToTrip, clearSelection,
    moveToList, duplicateToList, setSelectedIds, reorderPlaces,
    createLabel, updateLabel, deleteLabel, assignLabels,
    acceptInvite, declineInvite,
    setView, setStatusFilter, setCategoryFilter, setRatingFilter, setLabelFilter, setSortMode, setSearch, setSelectedPlaceId, setSelectMode, toggleSelect,
  } = store

  // ── Page-local UI state ─────────────────────────────────────────────
  // The list editor modal: null = closed, 'new' = create, a Collection = edit it.
  const [editorTarget, setEditorTarget] = useState<Collection | 'new' | null>(null)
  const [confirmDeleteList, setConfirmDeleteList] = useState<number | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<{ ids: number[]; lists: string[]; detailId: number | null; many: boolean } | null>(null)
  const [mobileRailOpen, setMobileRailOpen] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showAddPlace, setShowAddPlace] = useState(false)
  const [showImport, setShowImport] = useState(false)
  // Export / import as a file (#2198) — distinct from showImport above, which
  // is the "pull places out of one of my trips" dialog.
  const [exporting, setExporting] = useState(false)
  const [showImportFile, setShowImportFile] = useState(false)
  // The place ids the Copy-to-trip modal is open for (null = closed). Single
  // place from the detail panel, or the select-mode set for a bulk copy.
  const [copyIds, setCopyIds] = useState<number[] | null>(null)

  // Initial load. listsLoaded says the rail is fresh from this visit, which
  // the route check below waits for before it calls a list id unknown. A load
  // that fails leaves it off, so an offline page never drops the route.
  const [listsLoaded, setListsLoaded] = useState<boolean | null>(null)
  useEffect(() => { loadAll().then(() => setListsLoaded(true), () => setListsLoaded(false)) }, [])
  // All places and All saved in the rail, each place once; read again when a list changes.
  const libraryCount = useLibraryCount(collections);
  const isLibrary = isLibraryRoute && libraryCount?.all !== 0;

  // Central admin-defined categories, for assigning a category to a saved place.
  const [categories, setCategories] = useState<Category[]>([])
  useEffect(() => { categoriesApi.list().then((d: { categories: Category[] }) => setCategories(d.categories ?? [])).catch(() => {}) }, [])

  // When the list↔map split toggles, its grid columns animate; keep nudging the
  // mounted map to re-layout during the transition (Leaflet's trackResize hooks
  // window resize; MapLibre observes its own box). Skip the initial mount — the
  // map already sizes itself there, and nudging would fight its first fit.
  const firstViewRun = useRef(true)
  useEffect(() => {
    if (firstViewRun.current) { firstViewRun.current = false; return }
    if (!isWide) return
    const start = performance.now()
    let raf = 0
    const tick = () => {
      window.dispatchEvent(new Event('resize'))
      if (performance.now() - start < 440) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [view, isWide])

  // The invite notification links to /collections/:id (now /places/:id), a list the invitee
  // cannot read before they accept (#2645). When the route is such an invite
  // the page offers it instead of opening the list, and lists it first.
  const routeInvite = useMemo(() => {
    if (!routeId) return null
    const id = Number(routeId)
    return incomingInvites.find(inv => inv.collection_id === id) ?? null
  }, [routeId, incomingInvites])
  const orderedInvites = useMemo(
    () => (routeInvite ? [routeInvite, ...incomingInvites.filter(inv => inv !== routeInvite)] : incomingInvites),
    [routeInvite, incomingInvites],
  )

  // The store survives a visit to a trip. A save there can change the list
  // we return to without reaching this page's subscription.
  const [staleList, setStaleList] = useState(activeId)
  const requestedList = routeId && !routeInvite ? Number(routeId) : ALL_SAVED
  const returning = activeId === requestedList && activeId === staleList
  const placesLoading = readingPlaces || listsLoaded === null || (listsLoaded && returning)

  // Keep the active list in sync with the URL (/places/:id, or the
  // "All saved" union at /places/saved and behind the overview at /places). A pending invite on the route shows
  // the union behind its card.
  useEffect(() => {
    // All saved needs the current list ids, including lists added in a trip.
    if (listsLoaded === null || Number.isNaN(requestedList)) return
    if (requestedList !== activeId) setActive(requestedList)
    // Only re-run when the route, the loaded list set or the invite on it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedList, collections.length, listsLoaded])

  // A route id that is neither one of the lists nor a pending invite is a link
  // to something gone: a declined or withdrawn invite, a deleted list, one the
  // person was removed from. Drop it once the lists are in, rather than leave
  // the URL on a list the page cannot show.
  useEffect(() => {
    if (!listsLoaded || loading || !routeId) return
    const id = Number(routeId)
    if (Number.isNaN(id)) return
    if (collections.some(l => l.id === id) || incomingInvites.some(inv => inv.collection_id === id)) return
    navigate(PLACES_SAVED, { replace: true })
  }, [listsLoaded, loading, routeId, collections, incomingInvites, navigate])

  // A link to one saved place (/places/:id?place=<id>, the assistant's
  // "Open in Collections") opens it once the list on the route holds it, and
  // then drops the param, so a reload or the back button does not reopen it.
  // A list that has loaded without the place (deleted or moved since) drops
  // the param too, rather than leave the URL on a place the page cannot show.
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedPlaceId = Number(searchParams.get('place'))
  useEffect(() => {
    if (!Number.isInteger(linkedPlaceId) || linkedPlaceId <= 0 || placesLoading) return
    if (typeof activeId !== 'number' || String(activeId) !== routeId) return
    const held = places.some(p => p.id === linkedPlaceId && p.collection_id === activeId)
    if (!held && places.some(p => p.collection_id !== activeId)) return
    if (held) setSelectedPlaceId(linkedPlaceId)
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.delete('place')
      return next
    }, { replace: true, ...(placeLinkState == null ? {} : { state: placeLinkState }) })
  }, [linkedPlaceId, placesLoading, activeId, routeId, places, setSelectedPlaceId, setSearchParams, placeLinkState])

  // Live sync via WebSocket. collections:deleted / :removed must bounce a member
  // off a list that was removed (or that they were kicked from) under them.
  const wsReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeIdRef = useRef(activeId)
  useEffect(() => { activeIdRef.current = activeId }, [activeId])
  const handleWsMessage = useCallback((msg: { type: string; collectionId?: number }) => {
    if (!msg.type?.startsWith('collections:')) return
    if (msg.type === 'collections:deleted' || msg.type === 'collections:removed') {
      if (msg.collectionId != null && activeId === msg.collectionId) {
        navigate(PLACES_SAVED)
      }
      loadAll()
      return
    }
    if (msg.type === 'collections:invite') {
      toast.info(t('collections.invites.received'))
    }
    // invite / accepted / declined / cancelled / left / updated → refresh the
    // rail, and refresh the active list WITHOUT clearing the current selection or
    // select-mode (setActive would reset selectedPlaceId → close the open detail).
    // An agent saving places one by one over MCP sends one event per place, so
    // the reload waits until they stop instead of re-reading every list per event
    // (#2559), and then reads whatever list is open by that time.
    if (wsReloadTimer.current !== null) clearTimeout(wsReloadTimer.current)
    wsReloadTimer.current = setTimeout(() => {
      wsReloadTimer.current = null
      loadAll()
      const current = activeIdRef.current
      if (typeof current === 'number') loadCollection(current)
      else if (current === ALL_SAVED) refreshActive()
    }, WS_RELOAD_SETTLE_MS)
  }, [activeId])

  useEffect(() => {
    addListener(handleWsMessage)
    return () => removeListener(handleWsMessage)
  }, [handleWsMessage])
  useEffect(() => () => {
    if (wsReloadTimer.current !== null) clearTimeout(wsReloadTimer.current)
  }, [])

  // A change made in this tab (a place added, saved, copied into a trip, merged) has no
  // echo: read the lists again, which brings their counts and those of the rail. Over the
  // overview the open list's rows wait until they are on screen.
  useEffect(() => useSaveToCollectionStore.subscribe((now, before) => {
    // An event from the server bumps the version too; its own reload is on the way.
    if (now.version === before.version || wsReloadTimer.current !== null) return
    loadAll().catch(() => {
      // Offline or refused: the counts on screen stand until the next read.
      return undefined
    })
    // A copy into a trip changes the counts, not the rows of a list.
    if (now.listsVersion === before.listsVersion) return
    if (isLibrary) setStaleList(ALL_SAVED)
    else void refreshActive()
  }), [isLibrary, loadAll, refreshActive])
  useEffect(() => {
    if (!listsLoaded || isLibrary || !returning) return
    let cancelled = false
    const done = () => { if (!cancelled) setStaleList(null) }
    void refreshActive().then(done, done)
    return () => { cancelled = true }
  }, [listsLoaded, isLibrary, returning, refreshActive])

  // ── Derived ─────────────────────────────────────────────────────────
  const activeCollection = useMemo(
    () => (typeof activeId === 'number' ? collections.find(c => c.id === activeId) ?? null : null),
    [collections, activeId],
  )
  const isAllSaved = activeId === ALL_SAVED
  // All saved shows a place kept in several lists once; a single list shows its own.
  const shownPlaces = useMemo(() => (isAllSaved ? distinctPlaces(places) : places), [isAllSaved, places])
  // Each saved place with all its copies, so an action on the one row reaches every list.
  const copies = useMemo(() => copiesOf(places), [places])
  const withCopies = useCallback(
    (ids: number[]) => (isAllSaved ? [...new Set(ids.flatMap(id => copies.get(id) ?? [id]))] : ids),
    [isAllSaved, copies],
  )
  const isOwner = activeCollection?.is_owner ?? false

  // The current user's permission on the active list drives what the UI offers.
  // All saved spans several lists; destructive actions use each copy's own role.
  const currentUserId = useAuthStore(s => s.user?.id)
  const myRole = useMemo(() => collectionRoleOf(isOwner, members, currentUserId), [isOwner, members, currentUserId])
  const canEdit = isAllSaved || myRole === 'owner' || myRole === 'admin' || myRole === 'editor'
  const placesById = useMemo(() => new Map(places.map(p => [p.id, p])), [places])
  const listsById = useMemo(() => new Map(collections.map(list => [list.id, list])), [collections])
  const canRemoveCopy = useCallback((id: number) => {
    const place = placesById.get(id)
    const list = place && listsById.get(place.collection_id)
    return !!list && canRemoveFromCollection(
      collectionRoleOf(list.is_owner === true, (list.members ?? []).filter(member => member.status === 'accepted'), currentUserId),
    )
  }, [placesById, listsById, currentUserId])
  const removeTargets = selectedPlaceId === null ? selectedIds : [selectedPlaceId]
  const canRemoveFromAll = removeTargets.length > 0
    ? withCopies(removeTargets).some(canRemoveCopy)
    : places.some(place => canRemoveCopy(place.id))
  const canDelete = isAllSaved ? canRemoveFromAll : canRemoveFromCollection(myRole)

  // Sharing is offered on any real (non "All saved") list the user can see. The
  // badge counts everyone but the owner — accepted collaborators + pending invites.
  const canShare = typeof activeId === 'number' && activeCollection != null
  const shareMemberCount = useMemo(() => members.filter(m => !m.is_owner).length, [members])

  // Close the share modal if the active list changes out from under it.
  useEffect(() => { setShowShare(false) }, [activeId])

  const ownedLists = useMemo(() => collections.filter(c => c.is_owner !== false), [collections])
  /**
   * Lists a file may be added to: the person's own, plus a shared one where
   * they are an editor or an admin. Same rule the server applies on the way in,
   * so the import dialog never offers a list the import would refuse.
   */
  const writableLists = useMemo(
    () => collections.filter(c => canAddToCollection(c, currentUserId)),
    [collections, currentUserId],
  )
  const sharedLists = useMemo(() => collections.filter(c => c.is_owner === false), [collections])

  // Labels are per-collection, so never apply them on the "All saved" union.
  // In All saved the filters look at every copy first, so a place shows with the copy that matches.
  const visiblePlaces = useMemo(() => {
    const matching = filterPlaces(places, statusFilter, search, categoryFilter, isAllSaved ? [] : labelFilter, ratingFilter)
    return sortPlaces(isAllSaved ? distinctPlaces(matching) : matching, sortMode)
  }, [places, statusFilter, search, categoryFilter, isAllSaved, labelFilter, ratingFilter, sortMode])
  // The list's own order can be dragged (#1457) only while every place of it is on
  // screen in that order: a single list, its own sort, no search or filter hiding
  // places, edit rights, not mid selection. With a filter on, the list says why not.
  const orderShown = typeof activeId === 'number' && sortMode === 'default' && canEdit && !selectMode
  const orderFiltered = !!search.trim() || statusFilter !== 'all' || categoryFilter !== 'all' || ratingFilter !== 'all' || labelFilter.length > 0
  const reorderEnabled = orderShown && !orderFiltered
  const reorderBlocked = orderShown && orderFiltered
  const commitOrder = useCallback((orderedIds: number[]) => {
    reorderPlaces(orderedIds).catch((err: unknown) => toast.error(getApiErrorMessage(err, t('common.error'))))
  }, [reorderPlaces, toast, t])
  // Categories actually present in this list, for the category filter dropdown.
  const categoryOptions = useMemo(() => presentCategories(shownPlaces), [shownPlaces])
  // The active list's labels (with per-label counts) for the filter + manager.
  const labelOptions = useMemo(() => presentLabels(labels, shownPlaces), [labels, shownPlaces])
  // Stable reference so the map doesn't tear down + rebuild every marker on each
  // unrelated re-render (which would swallow marker clicks mid-rebuild).
  const mappable = useMemo(() => mappablePlaces(visiblePlaces), [visiblePlaces])
  // Whether this list has anything mappable AT ALL, filters aside. The layout
  // hangs off this rather than off `mappable`: a label with no places left the
  // filtered set empty, which tore the map out and reflowed the page to full
  // width. The filter should empty the map, not remove it.
  const hasMappable = useMemo(() => mappablePlaces(shownPlaces).length > 0, [shownPlaces])
  const counts = useMemo(() => (isAllSaved ? distinctStatusCounts(places) : statusCounts(places)), [isAllSaved, places])

  // ── Handlers ────────────────────────────────────────────────────────
  const handleSelectList = useCallback((id: ActiveCollectionId | 'library') => {
    setMobileRailOpen(false)
    navigate(placesPath(id === 'library' ? 'library' : id === ALL_SAVED || id === null ? 'saved' : id))
  }, [navigate])

  // The editor modal owns its own form + create/update/upload calls; the hook
  // just opens it and navigates to a freshly created list.
  const handleEditorCreated = useCallback((id: number) => {
    navigate(placesPath(id))
  }, [navigate])

  // Saved past the store by the add and import dialogs, which may stay open for the next place.
  const handlePlaceAdded = useSaveToCollectionStore(s => s.bumpVersion)
  // The place sheet writes tags, notes and pictures past the store, and this tab hears no echo of it.
  const handlePlaceChanged = useCallback(() => { void refreshActive() }, [refreshActive])

  /**
   * Download the active list as a file, in the format picked from the menu.
   *
   * The file is fetched rather than built from what this page holds: the page
   * has the places for display, the server decides what may leave the instance.
   * A GPX or KML holds only places with coordinates, so the rest are counted and
   * the count is said; a list with none at all gets no empty file (#2301, #1866).
   */
  const handleExportList = useCallback(async (format: CollectionExportFormat = 'trek') => {
    if (typeof activeId !== 'number') return
    setExporting(true)
    try {
      if (format === 'trek') {
        downloadCollectionFile(await collectionsApi.exportFile(activeId))
        return
      }
      if (format === 'kml') {
        const kml = await collectionsApi.exportKml(activeId)
        if (kml.pins === 0) {
          toast.warning(t('collections.file.kmlNothing'))
          return
        }
        downloadCollectionKml(kml.name, kml.kml)
        if (kml.omitted > 0) toast.info(t('collections.file.kmlOmitted', { count: kml.omitted }))
        return
      }
      const result = await collectionsApi.exportGpx(activeId)
      if (result.waypoints === 0) {
        toast.warning(t('collections.file.gpxNothing'))
        return
      }
      downloadCollectionGpx(result.name, result.gpx)
      if (result.omitted > 0) toast.info(t('collections.file.gpxOmitted', { count: result.omitted }))
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    } finally {
      setExporting(false)
    }
  }, [activeId, toast, t])

  /** A GPX read into a list file for the import dialog to show. The server does the parsing. */
  const handleReadGpx = useCallback(
    (gpx: string, fileName: string) => collectionsApi.readGpx({ gpx, file_name: fileName }),
    [],
  )
  /** A KML or KMZ map read the same way (PLC-22): the server reads it, nothing is written yet. */
  const handleReadMap = useCallback((file: File) => collectionsApi.readMap(file), [])

  /**
   * Read a chosen file and create the list it describes.
   *
   * Lands on the new list, because that is the thing the person was after and
   * an import that leaves you where you were reads as one that did nothing.
   */
  const handleImportFile = useCallback(async (file: CollectionFile, name?: string) => {
    const result = await collectionsApi.importFile({ file, name })
    await loadAll()
    const created = result.collection as Collection
    navigate(placesPath(created.id))
    if (result.skipped > 0) {
      toast.info(t('collections.file.doneSkipped', { count: result.imported, skipped: result.skipped }))
    } else {
      toast.success(t('collections.file.done', { count: result.imported }))
    }
    setShowImportFile(false)
  }, [loadAll, navigate, toast, t])

  /**
   * Read a chosen file into a list that is already there.
   *
   * Lands on that list, for the same reason a new one does. Nothing in it is
   * overwritten: the server counts the places it already had and leaves them,
   * and the toast says so rather than letting a file quietly do less than it
   * looked like it would.
   */
  const handleImportFileInto = useCallback(async (file: CollectionFile, collectionId: number) => {
    const result = await collectionsApi.importFileInto(collectionId, { file })
    const name = (result.collection as Collection).name
    const duplicates = result.duplicates ?? 0
    await loadAll()
    if (activeId === collectionId) refreshActive()
    else navigate(placesPath(collectionId))
    if (result.imported === 0 && duplicates > 0) {
      toast.info(t('collections.file.doneIntoNothing', { name }))
    } else if (duplicates > 0) {
      toast.success(t('collections.file.doneIntoDuplicates', { count: result.imported, duplicates, name }))
    } else if (result.skipped > 0) {
      toast.info(t('collections.file.doneSkipped', { count: result.imported, skipped: result.skipped }))
    } else {
      toast.success(t('collections.file.doneInto', { count: result.imported, name }))
    }
    setShowImportFile(false)
  }, [activeId, loadAll, refreshActive, navigate, toast, t])

  const handleDeleteList = useCallback(async () => {
    if (confirmDeleteList == null) return
    const id = confirmDeleteList
    setConfirmDeleteList(null)
    try {
      await deleteCollection(id)
      if (activeId === id) navigate(PLACES_SAVED)
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [confirmDeleteList, deleteCollection, activeId, navigate, toast, t])

  const handleStatusChange = useCallback(async (placeId: number, status: CollectionStatus) => {
    try {
      const ids = withCopies([placeId]).filter(id => {
        if (!isAllSaved) return true
        const place = placesById.get(id)
        const list = place && listsById.get(place.collection_id)
        return !!list && canAddToCollection(list, currentUserId)
      })
      await Promise.all(ids.map(id => setStatus(id, status)))
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [setStatus, withCopies, isAllSaved, placesById, listsById, currentUserId, toast, t])

  const removePlaces = useCallback(async (ids: number[], detailId: number | null, many: boolean) => {
    try {
      if (many) await deleteMany(ids)
      else if (ids[0] !== undefined) await deletePlace(ids[0])
      if (detailId !== null && ids.includes(detailId)) setSelectedPlaceId(null)
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [deletePlace, deleteMany, setSelectedPlaceId, toast, t])

  const requestRemove = useCallback(async (ids: number[], detailId: number | null, many: boolean) => {
    if (ids.length === 0) return
    if (!isAllSaved) {
      await removePlaces(ids, detailId, many)
      return
    }
    const allowed = withCopies(ids).filter(canRemoveCopy)
    const countByList = new Map<number, number>()
    for (const id of allowed) {
      const place = placesById.get(id)
      if (place) countByList.set(place.collection_id, (countByList.get(place.collection_id) ?? 0) + 1)
    }
    const lists = [...countByList].map(([listId, count]) => `${listsById.get(listId)?.name} (${count})`)
    if (allowed.length > 0) setConfirmRemove({ ids: allowed, lists, detailId, many: many || allowed.length > 1 })
  }, [isAllSaved, withCopies, canRemoveCopy, placesById, listsById, removePlaces])

  const closeConfirmRemove = useCallback(() => setConfirmRemove(null), [])
  const handleConfirmRemove = useCallback(async () => {
    if (!confirmRemove) return
    closeConfirmRemove()
    await removePlaces(confirmRemove.ids, confirmRemove.detailId, confirmRemove.many)
  }, [confirmRemove, closeConfirmRemove, removePlaces])

  const handleDeletePlace = useCallback((placeId: number) => requestRemove([placeId], null, false), [requestRemove])

  const handleRatePlace = useCallback(async (placeId: number, rating: number | null) => {
    try {
      await ratePlace(placeId, rating)
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [ratePlace, toast, t])

  const handleDeleteSelected = useCallback(() => requestRemove(selectedIds, null, true), [selectedIds, requestRemove])

  // Select-all toggles between every visible place and none.
  const allVisibleSelected = visiblePlaces.length > 0 && visiblePlaces.every(p => selectedIds.includes(p.id))
  const handleSelectAll = useCallback(() => {
    setSelectedIds(allVisibleSelected ? [] : visiblePlaces.map(p => p.id))
  }, [allVisibleSelected, visiblePlaces, setSelectedIds])

  // Move / duplicate the selection into another list (a list-picker modal).
  const [listPickerMode, setListPickerMode] = useState<'move' | 'copy' | null>(null)
  const handleMoveToList = useCallback(async (targetId: number) => {
    if (selectedIds.length === 0) return
    try {
      await moveToList(selectedIds, targetId)
      toast.success(t('collections.movedCount', { count: selectedIds.length }))
      setListPickerMode(null)
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [selectedIds, moveToList, toast, t])
  const handleDuplicateToList = useCallback(async (targetId: number) => {
    if (selectedIds.length === 0) return
    try {
      await duplicateToList(selectedIds, targetId)
      toast.success(t('collections.duplicatedCount', { count: selectedIds.length }))
      setListPickerMode(null)
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [selectedIds, duplicateToList, toast, t])

  // ── Labels ──────────────────────────────────────────────────────────
  const [showLabelManager, setShowLabelManager] = useState(false)
  const [labelPickerOpen, setLabelPickerOpen] = useState(false)

  const handleCreateLabel = useCallback(async (name: string, color?: string) => {
    try { await createLabel(name, color) }
    catch (err) { toast.error(getApiErrorMessage(err, t('common.error'))) }
  }, [createLabel, toast, t])

  const handleUpdateLabel = useCallback(async (labelId: number, body: CollectionLabelUpdateRequest) => {
    try { await updateLabel(labelId, body) }
    catch (err) { toast.error(getApiErrorMessage(err, t('common.error'))) }
  }, [updateLabel, toast, t])

  const handleDeleteLabel = useCallback(async (labelId: number) => {
    try { await deleteLabel(labelId) }
    catch (err) { toast.error(getApiErrorMessage(err, t('common.error'))) }
  }, [deleteLabel, toast, t])

  // Bulk-assign one or more labels to the current selection.
  const handleBulkAssignLabels = useCallback(async (labelIds: number[]) => {
    if (selectedIds.length === 0 || labelIds.length === 0) return
    try {
      await assignLabels(labelIds, selectedIds)
      toast.success(t('collections.labels.assignedCount', { count: selectedIds.length }))
      setLabelPickerOpen(false)
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [assignLabels, selectedIds, toast, t])

  // Replace a single place's labels (from the detail sheet chips).
  const handleAssignPlaceLabels = useCallback(async (placeId: number, labelIds: number[]) => {
    try { await updatePlace(placeId, { label_ids: labelIds }) }
    catch (err) { toast.error(getApiErrorMessage(err, t('common.error'))) }
  }, [updatePlace, toast, t])

  const handleAcceptInvite = useCallback(async (collectionId: number) => {
    try {
      await acceptInvite(collectionId)
      navigate(placesPath(collectionId))
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [acceptInvite, navigate, toast, t])

  const handleDeclineInvite = useCallback(async (collectionId: number) => {
    try {
      await declineInvite(collectionId)
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')))
    }
  }, [declineInvite, toast, t])

  // Member left the active shared list — the store already cleared it; bounce to
  // the rail and close the share modal. Errors are surfaced inside the modal.
  const handleAfterLeave = useCallback(() => {
    setShowShare(false)
    navigate(PLACES_SAVED)
  }, [navigate])

  // ── Detail panel (re-pointed PlaceInspector in collection mode) ──────
  const selectedPlace = useMemo(
    () => places.find(p => p.id === selectedPlaceId) ?? null,
    [places, selectedPlaceId],
  )

  // PlaceInspector expects a trip Place; the collection place lacks trip_id, so
  // shim it (collection mode guards every trip-only sub-panel anyway).
  const detailPlace = useMemo<Place | null>(
    () => (selectedPlace ? ({ ...selectedPlace, trip_id: selectedPlace.source_trip_id ?? 0 } as unknown as Place) : null),
    [selectedPlace],
  )

  // A single-entry categories array so the inspector header can show the chip.
  const detailCategories = useMemo<Category[]>(
    () => (selectedPlace?.category ? ([selectedPlace.category] as unknown as Category[]) : []),
    [selectedPlace],
  )

  const handleCloseDetail = useCallback(() => setSelectedPlaceId(null), [setSelectedPlaceId])

  const handleDetailStatus = useCallback((status: CollectionStatus) => {
    if (selectedPlaceId != null) handleStatusChange(selectedPlaceId, status)
  }, [selectedPlaceId, handleStatusChange])

  const handleDetailRemove = useCallback(async () => {
    if (selectedPlaceId == null) return
    await requestRemove([selectedPlaceId], selectedPlaceId, false)
  }, [selectedPlaceId, requestRemove])

  // ── Copy to trip ────────────────────────────────────────────────────
  const openCopyForSelectedPlace = useCallback(() => {
    if (selectedPlaceId != null) setCopyIds([selectedPlaceId])
  }, [selectedPlaceId])

  const openCopyForSelection = useCallback(() => {
    if (selectedIds.length > 0) setCopyIds([...selectedIds])
  }, [selectedIds])

  const closeCopy = useCallback(() => setCopyIds(null), [])

  // What the open place's view needs from the list, the same on desktop and phone.
  const placeDetailProps = {
    canEdit, canDelete, categories, labels,
    onClose: handleCloseDetail,
    onSetStatus: handleDetailStatus,
    onSave: (patch: Parameters<typeof updatePlace>[1]) =>
      selectedPlaceId == null ? Promise.resolve() : updatePlace(selectedPlaceId, patch),
    onUploadImage: (file: File) => (selectedPlaceId == null ? Promise.resolve() : uploadPlaceImage(selectedPlaceId, file)),
    onCopyToTrip: openCopyForSelectedPlace,
    onRemove: handleDetailRemove,
    onRate: (rating: number | null) => (selectedPlaceId == null ? undefined : handleRatePlace(selectedPlaceId, rating)),
    onPlaceChanged: handlePlaceChanged,
  }

  // What the places about to be copied carry, so the picker can offer to take it along.
  const copyCarryOptions = useMemo<CopyCarryOptions>(() => {
    const picked = places.filter(p => (copyIds ?? []).includes(p.id))
    // The list's tags first, then older tags kept on the places; one entry per name.
    const tags = new Map<string, CopyCarryOptions['tags'][number]>()
    const add = (key: string, name: string, color?: string | null) => { if (!tags.has(name.toLowerCase())) tags.set(name.toLowerCase(), { key, name, color }) }
    for (const p of picked) for (const id of p.label_ids ?? []) { const l = labels.find(x => x.id === id); if (l) add(carryKey('label', l.id), l.name, l.color) }
    for (const p of picked) for (const tag of p.tags ?? []) if (tag.id != null && tag.name) add(carryKey('tag', tag.id), tag.name, tag.color)
    return { hasNotes: picked.some(p => !!p.notes?.trim()), tags: [...tags.values()] }
  }, [places, copyIds, labels])

  const handleCopyToTrip = useCallback(async (tripId: number, carry: CopyCarry = {}) => {
    const ids = copyIds ?? []
    const res = await copyToTrip(tripId, ids, undefined, carry)
    if (selectMode) clearSelection()
    return res
  }, [copyIds, copyToTrip, selectMode, clearSelection])

  return {
    t, language, dark, navigate, isLibrary,
    isWide, heroRef: hero.ref, heroHeight: hero.height,
    listColRef: listCol.ref, listColRect: listCol.rect, mapColRef: mapCol.ref, mapColRect: mapCol.rect, categories,
    mapLocked, toggleMapLocked,
    // store data
    collections, ownedLists, sharedLists, activeCollection, isAllSaved, isOwner, libraryCount,
    copyCarryOptions,
    myRole, canEdit, canDelete, reorderEnabled, reorderBlocked, commitOrder,
    canShare, shareMemberCount,
    activeId, places: shownPlaces, visiblePlaces, mappable, hasMappable, members, incomingInvites, routeInvite, orderedInvites, counts,
    view, statusFilter, categoryFilter, categoryOptions, ratingFilter, sortMode, search, selectedPlaceId, selectMode, selectedIds,
    labels, labelFilter, labelOptions,
    loading, placesLoading,
    // store setters
    setView, setStatusFilter, setCategoryFilter, setRatingFilter, setLabelFilter, setSortMode, setSearch, setSelectedPlaceId, setSelectMode, toggleSelect,
    updatePlace, uploadPlaceImage,
    // labels
    showLabelManager, setShowLabelManager, labelPickerOpen, setLabelPickerOpen,
    handleCreateLabel, handleUpdateLabel, handleDeleteLabel, handleBulkAssignLabels, handleAssignPlaceLabels,
    // local UI state
    editorTarget, setEditorTarget, handleEditorCreated,
    showAddPlace, setShowAddPlace, handlePlaceAdded, handlePlaceChanged,
    showImport, setShowImport,
    exporting, handleExportList,
    showImportFile, setShowImportFile, handleImportFile, handleImportFileInto, handleReadGpx, handleReadMap,
    writableLists,
    confirmDeleteList, setConfirmDeleteList,
    confirmRemove, closeConfirmRemove, handleConfirmRemove,
    mobileRailOpen, setMobileRailOpen,
    showShare, setShowShare, handleAfterLeave,
    // detail panel + copy-to-trip
    selectedPlace, detailPlace, detailCategories, handleCloseDetail,
    handleDetailStatus, handleDetailRemove,
    copyIds, openCopyForSelectedPlace, openCopyForSelection, closeCopy, handleCopyToTrip, placeDetailProps,
    // handlers
    handleSelectList, handleDeleteList,
    handleStatusChange, handleRatePlace, handleDeletePlace, handleDeleteSelected,
    handleAcceptInvite, handleDeclineInvite,
    allVisibleSelected, handleSelectAll,
    listPickerMode, setListPickerMode, handleMoveToList, handleDuplicateToList,
  }
}
