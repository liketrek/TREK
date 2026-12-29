// FE-PAGE-COLL-001 to FE-PAGE-COLL-103
// The Collections page hook. The collection store is replaced by a fixture so
// every handler/branch can be driven directly; the categories request goes
// through MSW, and the websocket module is already mocked in tests/setup.ts.
import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { Collection, CollectionLabel, CollectionMember, CollectionPlace, CollectionStatus } from '@trek/shared'
import { TranslationProvider } from '../../i18n'
import { useAuthStore } from '../../store/authStore'
import { useSettingsStore } from '../../store/settingsStore'
import { addListener, removeListener } from '../../api/websocket'
import { seedStore } from '../../../tests/helpers/store'
import { server } from '../../../tests/helpers/msw/server'
import { useSaveToCollectionStore } from '../../store/saveToCollectionStore'
import { useCollections } from './useCollections'

const navigate = vi.fn()
let routeParams: { id?: string } = {}
let onLibrary = false
let searchParams = new URLSearchParams()
const setSearchParams = vi.fn()
vi.mock('react-router', () => ({
  useNavigate: () => navigate,
  useParams: () => routeParams,
  useMatch: () => (onLibrary ? { params: {} } : null),
  useSearchParams: () => [searchParams, setSearchParams],
}))

// The fixture is handed out by the mocked store hook; tests mutate it and rerender.
const hoisted = vi.hoisted(() => ({ store: null as unknown }))
vi.mock('../../store/collectionStore', () => ({
  ALL_SAVED: 'all',
  useCollectionStore: () => hoisted.store,
}))
// The download itself is the browser's job and is covered in collectionFile.test.ts;
// here the question is only whether the hook hands it the file it fetched.
vi.mock('../../components/Collections/collectionFile', () => ({
  downloadCollectionFile: vi.fn(),
  downloadCollectionGpx: vi.fn(),
  downloadCollectionKml: vi.fn(),
}))
import { downloadCollectionFile, downloadCollectionGpx, downloadCollectionKml } from '../../components/Collections/collectionFile'

/** How long useCollections lets a run of collections:* events settle before it reloads. */
const WS_SETTLE_MS = 400

// ── Fixtures ─────────────────────────────────────────────────────────────────
function makeStore() {
  return {
    collections: [] as Collection[],
    activeId: 'all' as number | 'all' | null,
    places: [] as CollectionPlace[],
    members: [] as CollectionMember[],
    labels: [] as CollectionLabel[],
    incomingInvites: [] as unknown[],
    view: 'list' as 'list' | 'map',
    statusFilter: 'all' as CollectionStatus | 'all',
    categoryFilter: 'all' as number | 'all',
    ratingFilter: 'all' as number | 'all',
    labelFilter: [] as number[],
    sortMode: 'default' as 'default' | 'name_asc',
    search: '',
    selectedPlaceId: null as number | null,
    selectMode: false,
    selectedIds: [] as number[],
    loading: false,
    placesLoading: false,

    loadAll: vi.fn(async () => {}),
    setActive: vi.fn(async (_id: number | 'all' | null) => {}),
    refreshActive: vi.fn(async () => {}),
    loadCollection: vi.fn(async (_id: number) => {}),
    deleteCollection: vi.fn(async (_id: number) => {}),
    setStatus: vi.fn(async (_id: number, _status: CollectionStatus) => {}),
    updatePlace: vi.fn(async (_id: number, _body: Record<string, unknown>) => {}),
    uploadPlaceImage: vi.fn(async (_id: number, _file: File) => {}),
    ratePlace: vi.fn(async (_id: number, _rating: number | null) => {}),
    deletePlace: vi.fn(async (_id: number) => {}),
    deleteMany: vi.fn(async (_ids: number[]) => {}),
    copyToTrip: vi.fn(async (_tripId: number, _ids: number[]) => ({ copied: 2, skipped: [] as { id: number; name: string }[] })),
    clearSelection: vi.fn(() => {}),
    moveToList: vi.fn(async (_ids: number[], _target: number) => {}),
    duplicateToList: vi.fn(async (_ids: number[], _target: number) => {}),
    setSelectedIds: vi.fn((_ids: number[]) => {}),
    reorderPlaces: vi.fn(async (_ids: number[]) => {}),
    createLabel: vi.fn(async (_name: string, _color?: string) => {}),
    updateLabel: vi.fn(async (_id: number, _body: Record<string, unknown>) => {}),
    deleteLabel: vi.fn(async (_id: number) => {}),
    assignLabels: vi.fn(async (_labelIds: number[], _placeIds: number[]) => {}),
    acceptInvite: vi.fn(async (_id: number) => {}),
    declineInvite: vi.fn(async (_id: number) => {}),
    setView: vi.fn(() => {}),
    setStatusFilter: vi.fn(() => {}),
    setCategoryFilter: vi.fn(() => {}),
    setRatingFilter: vi.fn(() => {}),
    setLabelFilter: vi.fn(() => {}),
    setSortMode: vi.fn(() => {}),
    setSearch: vi.fn(() => {}),
    setSelectedPlaceId: vi.fn((_id: number | null) => {}),
    setSelectMode: vi.fn(() => {}),
    toggleSelect: vi.fn(() => {}),
  }
}
let store = makeStore()

function collection(over: Partial<Collection> & { id: number }): Collection {
  return { owner_id: 1, name: `List ${over.id}`, is_owner: true, ...over } as unknown as Collection
}
function place(over: Partial<CollectionPlace> & { id: number }): CollectionPlace {
  return { collection_id: 1, name: `Place ${over.id}`, status: 'idea', ...over } as unknown as CollectionPlace
}

// ── Environment stubs ────────────────────────────────────────────────────────
let wideMedia = false
let darkMedia = false
let mqChangeHandlers: Array<() => void> = []

function installMatchMedia() {
  mqChangeHandlers = []
  window.matchMedia = ((query: string) => ({
    // A getter so flipping the flag mid-test is visible to the captured handler.
    get matches() {
      if (query.includes('min-width: 1024px')) return wideMedia
      if (query.includes('prefers-color-scheme: dark')) return darkMedia
      return false
    },
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: (_type: string, handler: () => void) => { mqChangeHandlers.push(handler) },
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

const addToast = vi.fn((_message: string, _type?: string, _duration?: number) => 0)

function wrapper({ children }: { children: React.ReactNode }) {
  return <TranslationProvider>{children}</TranslationProvider>
}

// Mount and let the initial categories request settle so no state lands after
// the test has finished.
async function setup() {
  hoisted.store = store
  const view = renderHook(() => useCollections(), { wrapper })
  await waitFor(() => expect(view.result.current.categories).toHaveLength(2))
  return view
}

/** The websocket handler the hook registered on its last render. */
function wsHandler(): (msg: { type: string; collectionId?: number }) => void {
  const calls = vi.mocked(addListener).mock.calls
  return calls[calls.length - 1][0] as unknown as (msg: { type: string; collectionId?: number }) => void
}

beforeEach(() => {
  store = makeStore()
  hoisted.store = store
  routeParams = {}
  onLibrary = false
  searchParams = new URLSearchParams()
  setSearchParams.mockClear()
  wideMedia = false
  darkMedia = false
  navigate.mockClear()
  addToast.mockClear()
  vi.mocked(downloadCollectionFile).mockClear()
  vi.mocked(downloadCollectionGpx).mockClear()
  vi.mocked(downloadCollectionKml).mockClear()
  vi.mocked(addListener).mockClear()
  vi.mocked(removeListener).mockClear()
  installMatchMedia()
  window.__addToast = addToast as unknown as typeof window.__addToast
  seedStore(useSettingsStore, { settings: { dark_mode: false } })
  seedStore(useAuthStore, { user: { id: 7, username: 'me', email: 'me@example.com', role: 'user' } })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete window.__addToast
})

describe('useCollections — mount', () => {
  it('FE-PAGE-COLL-001: loads the lists and the central categories on mount', async () => {
    const { result } = await setup()
    expect(store.loadAll).toHaveBeenCalledTimes(1)
    expect(result.current.categories).toHaveLength(2)
    expect(result.current.language).toBe('en')
  })

  it('FE-PAGE-COLL-002: registers a websocket listener and drops it on unmount', async () => {
    const { unmount } = await setup()
    expect(addListener).toHaveBeenCalled()
    const registered = vi.mocked(addListener).mock.calls[0][0]
    unmount()
    expect(removeListener).toHaveBeenCalledWith(registered)
  })

  it('FE-PAGE-COLL-003: a route without an id activates the All-saved union', async () => {
    store.activeId = 5
    await setup()
    expect(store.setActive).toHaveBeenCalledWith('all')
  })

  it('FE-PAGE-COLL-004: /collections/:id activates that list', async () => {
    routeParams = { id: '7' }
    await setup()
    expect(store.setActive).toHaveBeenCalledWith(7)
  })

  it('FE-PAGE-COLL-005: a non-numeric route id is ignored', async () => {
    routeParams = { id: 'not-a-number' }
    await setup()
    expect(store.setActive).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-006: an already-active list is not re-activated', async () => {
    routeParams = { id: '7' }
    store.activeId = 7
    await setup()
    expect(store.setActive).not.toHaveBeenCalled()
  })
})

describe('useCollections — categories request', () => {
  it('FE-PAGE-COLL-082: a failing categories request leaves the list empty', async () => {
    server.use(http.get('/api/categories', () => new HttpResponse(null, { status: 500 })))
    hoisted.store = store
    const { result } = renderHook(() => useCollections(), { wrapper })
    await waitFor(() => expect(store.loadAll).toHaveBeenCalled())
    expect(result.current.categories).toEqual([])
  })

  it('FE-PAGE-COLL-083: a payload without a categories array falls back to an empty list', async () => {
    server.use(http.get('/api/categories', () => HttpResponse.json({})))
    hoisted.store = store
    const { result } = renderHook(() => useCollections(), { wrapper })
    await waitFor(() => expect(store.loadAll).toHaveBeenCalled())
    expect(result.current.categories).toEqual([])
  })
})

describe('useCollections — appearance and breakpoint', () => {
  it('FE-PAGE-COLL-007: an explicit dark_mode setting turns the dark flag on', async () => {
    seedStore(useSettingsStore, { settings: { dark_mode: 'dark' } })
    const { result } = await setup()
    expect(result.current.dark).toBe(true)
  })

  it('FE-PAGE-COLL-008: dark_mode auto follows the OS colour scheme', async () => {
    seedStore(useSettingsStore, { settings: { dark_mode: 'auto' } })
    darkMedia = true
    const { result } = await setup()
    expect(result.current.dark).toBe(true)
  })

  it('FE-PAGE-COLL-009: dark_mode auto stays light when the OS prefers light', async () => {
    seedStore(useSettingsStore, { settings: { dark_mode: 'auto' } })
    darkMedia = false
    const { result } = await setup()
    expect(result.current.dark).toBe(false)
  })

  it('FE-PAGE-COLL-010: isWide tracks the 1024px media query and its change event', async () => {
    const { result } = await setup()
    expect(result.current.isWide).toBe(false)

    wideMedia = true
    act(() => { mqChangeHandlers.forEach(h => h()) })
    expect(result.current.isWide).toBe(true)
  })
})

describe('useCollections — active list and permissions', () => {
  it('FE-PAGE-COLL-011: resolves the active collection from the id', async () => {
    store.collections = [collection({ id: 1 }), collection({ id: 2, name: 'Japan' })]
    store.activeId = 2
    const { result } = await setup()
    expect(result.current.activeCollection?.name).toBe('Japan')
    expect(result.current.isAllSaved).toBe(false)
    expect(result.current.isOwner).toBe(true)
    expect(result.current.canShare).toBe(true)
  })

  it('FE-PAGE-COLL-012: the empty All-saved union has no collection and nothing to delete', async () => {
    store.activeId = 'all'
    const { result } = await setup()
    expect(result.current.activeCollection).toBeNull()
    expect(result.current.isAllSaved).toBe(true)
    expect(result.current.canEdit).toBe(true)
    expect(result.current.canDelete).toBe(false)
    expect(result.current.canShare).toBe(false)
  })

  it('FE-PAGE-COLL-013: an editor may edit but not delete', async () => {
    store.collections = [collection({ id: 2, is_owner: false })]
    store.activeId = 2
    store.members = [{ user_id: 7, username: 'me', status: 'accepted', role: 'editor' } as unknown as CollectionMember]
    const { result } = await setup()
    expect(result.current.myRole).toBe('editor')
    expect(result.current.canEdit).toBe(true)
    expect(result.current.canDelete).toBe(false)
  })

  it('FE-PAGE-COLL-014: an admin may edit and delete', async () => {
    store.collections = [collection({ id: 2, is_owner: false })]
    store.activeId = 2
    store.members = [{ user_id: 7, username: 'me', status: 'accepted', role: 'admin' } as unknown as CollectionMember]
    const { result } = await setup()
    expect(result.current.canEdit).toBe(true)
    expect(result.current.canDelete).toBe(true)
  })

  it('FE-PAGE-COLL-015: a viewer may neither edit nor delete', async () => {
    store.collections = [collection({ id: 2, is_owner: false })]
    store.activeId = 2
    store.members = [{ user_id: 7, username: 'me', status: 'accepted', role: 'viewer' } as unknown as CollectionMember]
    const { result } = await setup()
    expect(result.current.myRole).toBe('viewer')
    expect(result.current.canEdit).toBe(false)
    expect(result.current.canDelete).toBe(false)
  })

  it('FE-PAGE-COLL-016: a non-member has no role at all', async () => {
    store.collections = [collection({ id: 2, is_owner: false })]
    store.activeId = 2
    store.members = [{ user_id: 99, username: 'other', status: 'accepted', role: 'editor' } as unknown as CollectionMember]
    const { result } = await setup()
    expect(result.current.myRole).toBeNull()
    expect(result.current.canEdit).toBe(false)
  })

  it('FE-PAGE-COLL-017: the share badge counts everyone but the owner', async () => {
    store.collections = [collection({ id: 2 })]
    store.activeId = 2
    store.members = [
      { user_id: 1, username: 'owner', status: 'accepted', is_owner: true } as unknown as CollectionMember,
      { user_id: 7, username: 'me', status: 'accepted', role: 'editor' } as unknown as CollectionMember,
      { user_id: 8, username: 'pending', status: 'pending', role: 'viewer' } as unknown as CollectionMember,
    ]
    const { result } = await setup()
    expect(result.current.shareMemberCount).toBe(2)
  })

  it('FE-PAGE-COLL-018: splits the rail into owned and shared lists', async () => {
    store.collections = [collection({ id: 1 }), collection({ id: 2, is_owner: false }), collection({ id: 3, is_owner: undefined })]
    const { result } = await setup()
    expect(result.current.ownedLists.map(c => c.id)).toEqual([1, 3])
    expect(result.current.sharedLists.map(c => c.id)).toEqual([2])
  })

  it('FE-PAGE-COLL-019: closes the share modal when the active list changes', async () => {
    store.collections = [collection({ id: 1 }), collection({ id: 2 })]
    store.activeId = 1
    const { result, rerender } = await setup()

    act(() => result.current.setShowShare(true))
    expect(result.current.showShare).toBe(true)

    store.activeId = 2
    rerender()
    expect(result.current.showShare).toBe(false)
  })
})

describe('useCollections — derived place lists', () => {
  beforeEach(() => {
    store.activeId = 1
    store.collections = [collection({ id: 1 })]
    store.places = [
      place({ id: 1, name: 'Bar', status: 'want', lat: 10, lng: 20, category_id: 3, category: { id: 3, name: 'Food', color: '#f00', icon: 'utensils' } as unknown as CollectionPlace['category'], label_ids: [50], sort_order: 1 }),
      place({ id: 2, name: 'Alpha', status: 'idea', label_ids: [51], sort_order: 0 }),
      place({ id: 3, name: 'Zoo', status: 'visited', lat: 1, lng: 2, sort_order: 2 }),
    ]
    store.labels = [
      { id: 50, collection_id: 1, name: 'Food', color: '#f00' },
      { id: 51, collection_id: 1, name: 'Culture', color: null },
    ]
  })

  it('FE-PAGE-COLL-020: visiblePlaces keeps the saved order by default', async () => {
    const { result } = await setup()
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual([2, 1, 3])
    expect(result.current.counts).toEqual({ all: 3, idea: 1, want: 1, visited: 1, revisit: 0 })
    expect(result.current.mappable.map(p => p.id)).toEqual([1, 3])
  })

  it('FE-PAGE-COLL-021: the alphabetical sort mode reorders by name', async () => {
    store.sortMode = 'name_asc'
    const { result } = await setup()
    expect(result.current.visiblePlaces.map(p => p.name)).toEqual(['Alpha', 'Bar', 'Zoo'])
  })

  it('FE-PAGE-COLL-022: status, search and category filters narrow the list', async () => {
    store.statusFilter = 'want'
    const { result, rerender } = await setup()
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual([1])

    store.statusFilter = 'all'
    store.search = 'zo'
    rerender()
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual([3])

    store.search = ''
    store.categoryFilter = 3
    rerender()
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual([1])
  })

  it('FE-PAGE-COLL-023: the label filter applies on a real list', async () => {
    store.labelFilter = [51]
    const { result } = await setup()
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual([2])
  })

  it('FE-PAGE-COLL-024: the label filter is ignored on the All-saved union', async () => {
    store.activeId = 'all'
    store.labelFilter = [51]
    const { result } = await setup()
    expect(result.current.visiblePlaces).toHaveLength(3)
  })

  it('FE-PAGE-COLL-025: category and label options carry their counts', async () => {
    const { result } = await setup()
    expect(result.current.categoryOptions).toEqual([{ id: 3, name: 'Food', color: '#f00', icon: 'utensils', count: 1 }])
    expect(result.current.labelOptions.map(l => [l.id, l.count])).toEqual([[50, 1], [51, 1]])
  })

  it('FE-PAGE-COLL-026: allVisibleSelected only once every visible place is selected', async () => {
    store.selectedIds = [1, 2]
    const { result, rerender } = await setup()
    expect(result.current.allVisibleSelected).toBe(false)

    store.selectedIds = [1, 2, 3]
    rerender()
    expect(result.current.allVisibleSelected).toBe(true)
  })

  it('FE-PAGE-COLL-027: handleSelectAll selects every visible place, then clears', async () => {
    const { result, rerender } = await setup()
    act(() => result.current.handleSelectAll())
    expect(store.setSelectedIds).toHaveBeenCalledWith([2, 1, 3])

    store.selectedIds = [1, 2, 3]
    rerender()
    act(() => result.current.handleSelectAll())
    expect(store.setSelectedIds).toHaveBeenLastCalledWith([])
  })

  it('FE-PAGE-COLL-028: the detail place is shimmed with a trip id', async () => {
    store.places = [place({ id: 4, name: 'Museum', source_trip_id: 12, category: { id: 3, name: 'Food' } as unknown as CollectionPlace['category'] })]
    store.selectedPlaceId = 4
    const { result } = await setup()
    expect(result.current.selectedPlace?.name).toBe('Museum')
    expect(result.current.detailPlace?.trip_id).toBe(12)
    expect(result.current.detailCategories).toHaveLength(1)
  })

  it('FE-PAGE-COLL-029: a place without a source trip falls back to trip id 0 and no category chip', async () => {
    store.places = [place({ id: 4, name: 'Museum' })]
    store.selectedPlaceId = 4
    const { result } = await setup()
    expect(result.current.detailPlace?.trip_id).toBe(0)
    expect(result.current.detailCategories).toEqual([])
  })

  it('FE-PAGE-COLL-030: an unknown selection resolves to no detail place', async () => {
    store.selectedPlaceId = 999
    const { result } = await setup()
    expect(result.current.selectedPlace).toBeNull()
    expect(result.current.detailPlace).toBeNull()
  })
})

describe('useCollections — list handlers', () => {
  it('FE-PAGE-COLL-031: selecting a list navigates to it and closes the mobile rail', async () => {
    const { result } = await setup()
    act(() => result.current.setMobileRailOpen(true))
    expect(result.current.mobileRailOpen).toBe(true)

    act(() => result.current.handleSelectList(4))
    expect(navigate).toHaveBeenCalledWith('/places/4')
    expect(result.current.mobileRailOpen).toBe(false)
  })

  it('FE-PAGE-COLL-032: the All-saved entry and a null id both go to the index route', async () => {
    const { result } = await setup()
    act(() => result.current.handleSelectList('all'))
    expect(navigate).toHaveBeenLastCalledWith('/places/saved')

    act(() => result.current.handleSelectList(null))
    expect(navigate).toHaveBeenLastCalledWith('/places/saved')
  })

  it('FE-PAGE-COLL-033: a freshly created list is opened', async () => {
    const { result } = await setup()
    act(() => result.current.handleEditorCreated(11))
    expect(navigate).toHaveBeenCalledWith('/places/11')
  })

  it('FE-PAGE-COLL-034: adding a place refreshes the active list', async () => {
    const { result } = await setup()
    store.refreshActive.mockClear()
    act(() => result.current.handlePlaceAdded())
    expect(store.refreshActive).toHaveBeenCalledTimes(1)
  })

  it('FE-PAGE-COLL-101: a tag, note or picture written from the place sheet refreshes the active list', async () => {
    const { result } = await setup()
    store.refreshActive.mockClear()
    act(() => result.current.handlePlaceChanged())
    expect(store.refreshActive).toHaveBeenCalledTimes(1)
  })

  it('FE-PAGE-COLL-035: deleting without a pending confirmation does nothing', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleDeleteList() })
    expect(store.deleteCollection).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-036: confirming the delete removes the list and bounces off it', async () => {
    store.activeId = 3
    const { result } = await setup()
    act(() => result.current.setConfirmDeleteList(3))
    await act(async () => { await result.current.handleDeleteList() })

    expect(store.deleteCollection).toHaveBeenCalledWith(3)
    expect(navigate).toHaveBeenCalledWith('/places/saved')
    expect(result.current.confirmDeleteList).toBeNull()
  })

  it('FE-PAGE-COLL-037: deleting a list you are not on does not navigate', async () => {
    store.activeId = 9
    const { result } = await setup()
    act(() => result.current.setConfirmDeleteList(3))
    await act(async () => { await result.current.handleDeleteList() })

    expect(store.deleteCollection).toHaveBeenCalledWith(3)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-038: a failing delete is surfaced as a toast', async () => {
    store.deleteCollection.mockRejectedValueOnce(new Error('list is locked'))
    const { result } = await setup()
    act(() => result.current.setConfirmDeleteList(3))
    await act(async () => { await result.current.handleDeleteList() })

    expect(addToast).toHaveBeenCalledWith('list is locked', 'error', undefined)
  })
})

describe('useCollections — place handlers', () => {
  it('FE-PAGE-COLL-039: status changes forward to the store', async () => {
    store.activeId = 1
    const { result } = await setup()
    await act(async () => { await result.current.handleStatusChange(5, 'visited') })
    expect(store.setStatus).toHaveBeenCalledWith(5, 'visited')
  })

  it('FE-PAGE-COLL-040: a failing status change toasts the error', async () => {
    store.activeId = 1
    store.setStatus.mockRejectedValueOnce(new Error('offline'))
    const { result } = await setup()
    await act(async () => { await result.current.handleStatusChange(5, 'visited') })
    expect(addToast).toHaveBeenCalledWith('offline', 'error', undefined)
  })

  it('FE-PAGE-COLL-041: deleting a place forwards, and failures toast', async () => {
    store.activeId = 1
    const { result } = await setup()
    await act(async () => { await result.current.handleDeletePlace(5) })
    expect(store.deletePlace).toHaveBeenCalledWith(5)

    store.deletePlace.mockRejectedValueOnce(new Error('nope'))
    await act(async () => { await result.current.handleDeletePlace(5) })
    expect(addToast).toHaveBeenCalledWith('nope', 'error', undefined)
  })

  it('FE-PAGE-COLL-042: rating a place forwards, and failures toast', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleRatePlace(5, 4) })
    expect(store.ratePlace).toHaveBeenCalledWith(5, 4)

    store.ratePlace.mockRejectedValueOnce(new Error('rate limited'))
    await act(async () => { await result.current.handleRatePlace(5, null) })
    expect(addToast).toHaveBeenCalledWith('rate limited', 'error', undefined)
  })

  it('FE-PAGE-COLL-043: bulk delete no-ops on an empty selection', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleDeleteSelected() })
    expect(store.deleteMany).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-044: bulk delete forwards the selection and toasts failures', async () => {
    store.activeId = 1
    store.selectedIds = [1, 2]
    const { result } = await setup()
    await act(async () => { await result.current.handleDeleteSelected() })
    expect(store.deleteMany).toHaveBeenCalledWith([1, 2])

    store.deleteMany.mockRejectedValueOnce(new Error('denied'))
    await act(async () => { await result.current.handleDeleteSelected() })
    expect(addToast).toHaveBeenCalledWith('denied', 'error', undefined)
  })
})

describe('useCollections — move and duplicate', () => {
  it('FE-PAGE-COLL-045: move and duplicate no-op on an empty selection', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleMoveToList(9) })
    await act(async () => { await result.current.handleDuplicateToList(9) })
    expect(store.moveToList).not.toHaveBeenCalled()
    expect(store.duplicateToList).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-046: a successful move closes the picker and confirms with a toast', async () => {
    store.selectedIds = [1, 2]
    const { result } = await setup()
    act(() => result.current.setListPickerMode('move'))
    await act(async () => { await result.current.handleMoveToList(9) })

    expect(store.moveToList).toHaveBeenCalledWith([1, 2], 9)
    expect(result.current.listPickerMode).toBeNull()
    expect(addToast).toHaveBeenCalledWith(expect.stringContaining('2'), 'success', undefined)
  })

  it('FE-PAGE-COLL-047: a failing move keeps the picker open and toasts', async () => {
    store.selectedIds = [1]
    store.moveToList.mockRejectedValueOnce(new Error('target is read-only'))
    const { result } = await setup()
    act(() => result.current.setListPickerMode('move'))
    await act(async () => { await result.current.handleMoveToList(9) })

    expect(result.current.listPickerMode).toBe('move')
    expect(addToast).toHaveBeenCalledWith('target is read-only', 'error', undefined)
  })

  it('FE-PAGE-COLL-048: a successful duplicate closes the picker', async () => {
    store.selectedIds = [3]
    const { result } = await setup()
    act(() => result.current.setListPickerMode('copy'))
    await act(async () => { await result.current.handleDuplicateToList(9) })

    expect(store.duplicateToList).toHaveBeenCalledWith([3], 9)
    expect(result.current.listPickerMode).toBeNull()
  })

  it('FE-PAGE-COLL-049: a failing duplicate toasts', async () => {
    store.selectedIds = [3]
    store.duplicateToList.mockRejectedValueOnce(new Error('quota'))
    const { result } = await setup()
    await act(async () => { await result.current.handleDuplicateToList(9) })
    expect(addToast).toHaveBeenCalledWith('quota', 'error', undefined)
  })
})

describe('useCollections — labels', () => {
  it('FE-PAGE-COLL-050: create, update and delete forward to the store', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleCreateLabel('Food', '#f00') })
    await act(async () => { await result.current.handleUpdateLabel(3, { name: 'Drinks' }) })
    await act(async () => { await result.current.handleDeleteLabel(3) })

    expect(store.createLabel).toHaveBeenCalledWith('Food', '#f00')
    expect(store.updateLabel).toHaveBeenCalledWith(3, { name: 'Drinks' })
    expect(store.deleteLabel).toHaveBeenCalledWith(3)
  })

  it('FE-PAGE-COLL-051: each label mutation surfaces its error', async () => {
    store.createLabel.mockRejectedValueOnce(new Error('dup name'))
    store.updateLabel.mockRejectedValueOnce(new Error('gone'))
    store.deleteLabel.mockRejectedValueOnce(new Error('in use'))
    const { result } = await setup()

    await act(async () => { await result.current.handleCreateLabel('Food') })
    expect(addToast).toHaveBeenLastCalledWith('dup name', 'error', undefined)

    await act(async () => { await result.current.handleUpdateLabel(3, { color: '#000' }) })
    expect(addToast).toHaveBeenLastCalledWith('gone', 'error', undefined)

    await act(async () => { await result.current.handleDeleteLabel(3) })
    expect(addToast).toHaveBeenLastCalledWith('in use', 'error', undefined)
  })

  it('FE-PAGE-COLL-052: bulk assign needs both a selection and a label', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleBulkAssignLabels([1]) })
    expect(store.assignLabels).not.toHaveBeenCalled()

    store.selectedIds = [4]
    await act(async () => { await result.current.handleBulkAssignLabels([]) })
    expect(store.assignLabels).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-053: a successful bulk assign closes the picker', async () => {
    store.selectedIds = [4, 5]
    const { result } = await setup()
    act(() => result.current.setLabelPickerOpen(true))
    await act(async () => { await result.current.handleBulkAssignLabels([1, 2]) })

    expect(store.assignLabels).toHaveBeenCalledWith([1, 2], [4, 5])
    expect(result.current.labelPickerOpen).toBe(false)
    expect(addToast).toHaveBeenCalledWith(expect.stringContaining('2'), 'success', undefined)
  })

  it('FE-PAGE-COLL-054: a failing bulk assign leaves the picker open', async () => {
    store.selectedIds = [4]
    store.assignLabels.mockRejectedValueOnce(new Error('label missing'))
    const { result } = await setup()
    act(() => result.current.setLabelPickerOpen(true))
    await act(async () => { await result.current.handleBulkAssignLabels([1]) })

    expect(result.current.labelPickerOpen).toBe(true)
    expect(addToast).toHaveBeenCalledWith('label missing', 'error', undefined)
  })

  it('FE-PAGE-COLL-055: assigning labels to one place patches that place', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleAssignPlaceLabels(8, [1, 2]) })
    expect(store.updatePlace).toHaveBeenCalledWith(8, { label_ids: [1, 2] })

    store.updatePlace.mockRejectedValueOnce(new Error('conflict'))
    await act(async () => { await result.current.handleAssignPlaceLabels(8, []) })
    expect(addToast).toHaveBeenCalledWith('conflict', 'error', undefined)
  })
})

describe('useCollections — invites and leaving', () => {
  it('FE-PAGE-COLL-056: accepting an invite opens the list', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleAcceptInvite(12) })
    expect(store.acceptInvite).toHaveBeenCalledWith(12)
    expect(navigate).toHaveBeenCalledWith('/places/12')
  })

  it('FE-PAGE-COLL-057: a failing accept toasts and does not navigate', async () => {
    store.acceptInvite.mockRejectedValueOnce(new Error('invite expired'))
    const { result } = await setup()
    await act(async () => { await result.current.handleAcceptInvite(12) })
    expect(navigate).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith('invite expired', 'error', undefined)
  })

  it('FE-PAGE-COLL-058: declining forwards, and failures toast', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleDeclineInvite(12) })
    expect(store.declineInvite).toHaveBeenCalledWith(12)

    store.declineInvite.mockRejectedValueOnce(new Error('already gone'))
    await act(async () => { await result.current.handleDeclineInvite(12) })
    expect(addToast).toHaveBeenCalledWith('already gone', 'error', undefined)
  })

  it('FE-PAGE-COLL-059: leaving a shared list closes the share modal and bounces to the rail', async () => {
    const { result } = await setup()
    act(() => result.current.setShowShare(true))
    act(() => result.current.handleAfterLeave())

    expect(result.current.showShare).toBe(false)
    expect(navigate).toHaveBeenCalledWith('/places/saved')
  })
})

describe('useCollections — detail panel and copy to trip', () => {
  beforeEach(() => {
    store.places = [place({ id: 4 }), place({ id: 5 })]
  })

  it('FE-PAGE-COLL-060: closing the detail clears the selection', async () => {
    const { result } = await setup()
    act(() => result.current.handleCloseDetail())
    expect(store.setSelectedPlaceId).toHaveBeenCalledWith(null)
  })

  it('FE-PAGE-COLL-061: the detail status button no-ops without a selected place', async () => {
    const { result } = await setup()
    act(() => result.current.handleDetailStatus('want'))
    expect(store.setStatus).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-062: the detail status button sets the status of the open place', async () => {
    store.activeId = 1
    store.selectedPlaceId = 4
    const { result } = await setup()
    await act(async () => { result.current.handleDetailStatus('want') })
    expect(store.setStatus).toHaveBeenCalledWith(4, 'want')
  })

  it('FE-PAGE-COLL-063: removing from the detail deletes and closes it', async () => {
    store.activeId = 1
    store.selectedPlaceId = 4
    const { result } = await setup()
    await act(async () => { await result.current.handleDetailRemove() })
    expect(store.deletePlace).toHaveBeenCalledWith(4)
    expect(store.setSelectedPlaceId).toHaveBeenCalledWith(null)
  })

  it('FE-PAGE-COLL-064b: the place view props act on the open place and on nothing without one', async () => {
    store.activeId = 1
    const { result } = await setup()
    await act(async () => { await result.current.placeDetailProps.onSave({ notes: 'x' }) })
    expect(store.updatePlace).not.toHaveBeenCalled()

    store.selectedPlaceId = 4
    const { result: open } = await setup()
    const file = new File(['x'], 'cover.png')
    await act(async () => {
      await open.current.placeDetailProps.onSave({ notes: 'x' })
      await open.current.placeDetailProps.onUploadImage(file)
    })
    expect(store.updatePlace).toHaveBeenCalledWith(4, { notes: 'x' })
    expect(store.uploadPlaceImage).toHaveBeenCalledWith(4, file)
    expect(open.current.placeDetailProps.onClose).toBe(open.current.handleCloseDetail)
  })

  it('FE-PAGE-COLL-064: removing without a selected place does nothing', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleDetailRemove() })
    expect(store.deletePlace).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-065: copy-to-trip opens for the place in the detail sheet', async () => {
    store.selectedPlaceId = 5
    const { result } = await setup()
    act(() => result.current.openCopyForSelectedPlace())
    expect(result.current.copyIds).toEqual([5])

    act(() => result.current.closeCopy())
    expect(result.current.copyIds).toBeNull()
  })

  it('FE-PAGE-COLL-066: copy-to-trip stays closed without a selected place', async () => {
    const { result } = await setup()
    act(() => result.current.openCopyForSelectedPlace())
    expect(result.current.copyIds).toBeNull()
  })

  it('FE-PAGE-COLL-067: copy-to-trip opens for the whole select-mode set', async () => {
    store.selectedIds = [4, 5]
    const { result } = await setup()
    act(() => result.current.openCopyForSelection())
    expect(result.current.copyIds).toEqual([4, 5])
  })

  it('FE-PAGE-COLL-068: copy-to-trip stays closed for an empty selection', async () => {
    const { result } = await setup()
    act(() => result.current.openCopyForSelection())
    expect(result.current.copyIds).toBeNull()
  })

  it('FE-PAGE-COLL-069: copying returns the store result and clears select mode', async () => {
    store.selectedIds = [4, 5]
    store.selectMode = true
    const { result } = await setup()
    act(() => result.current.openCopyForSelection())

    let res: { copied: number } | undefined
    await act(async () => { res = await result.current.handleCopyToTrip(20) })

    expect(store.copyToTrip).toHaveBeenCalledWith(20, [4, 5], undefined, {})
    expect(res?.copied).toBe(2)
    expect(store.clearSelection).toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-070: copying without an open modal sends an empty id list', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.handleCopyToTrip(20) })
    expect(store.copyToTrip).toHaveBeenCalledWith(20, [], undefined, {})
    expect(store.clearSelection).not.toHaveBeenCalled()
  })
})

describe('useCollections — websocket sync', () => {
  it('FE-PAGE-COLL-071: ignores messages from other domains', async () => {
    await setup()
    store.loadAll.mockClear()
    act(() => wsHandler()({ type: 'trip:updated' }))
    expect(store.loadAll).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-072: a deleted active list bounces to the rail', async () => {
    store.activeId = 4
    await setup()
    store.loadAll.mockClear()
    act(() => wsHandler()({ type: 'collections:deleted', collectionId: 4 }))

    expect(navigate).toHaveBeenCalledWith('/places/saved')
    expect(store.loadAll).toHaveBeenCalledTimes(1)
  })

  it('FE-PAGE-COLL-073: being removed from another list only refreshes the rail', async () => {
    store.activeId = 4
    await setup()
    store.loadAll.mockClear()
    act(() => wsHandler()({ type: 'collections:removed', collectionId: 9 }))

    expect(navigate).not.toHaveBeenCalled()
    expect(store.loadAll).toHaveBeenCalledTimes(1)
    expect(store.loadCollection).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-074: an incoming invite is announced', async () => {
    await setup()
    act(() => wsHandler()({ type: 'collections:invite' }))
    expect(addToast).toHaveBeenCalledWith(expect.any(String), 'info', undefined)
  })

  it('FE-PAGE-COLL-075: an update reloads the active list without dropping the selection', async () => {
    store.activeId = 4
    await setup()
    store.loadAll.mockClear()
    // The route sync already activated the union on mount; only the WS effect counts here.
    store.setActive.mockClear()
    vi.useFakeTimers()
    act(() => wsHandler()({ type: 'collections:updated', collectionId: 4 }))
    act(() => { vi.advanceTimersByTime(WS_SETTLE_MS) })

    expect(store.loadAll).toHaveBeenCalledTimes(1)
    expect(store.loadCollection).toHaveBeenCalledWith(4)
    expect(store.setActive).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-084: an update with no active list only refreshes the rail', async () => {
    routeParams = { id: 'nope' }
    store.activeId = null
    await setup()
    store.loadAll.mockClear()
    vi.useFakeTimers()
    act(() => wsHandler()({ type: 'collections:left' }))
    act(() => { vi.advanceTimersByTime(WS_SETTLE_MS) })

    expect(store.loadAll).toHaveBeenCalledTimes(1)
    expect(store.loadCollection).not.toHaveBeenCalled()
    expect(store.setActive).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-076: an update on the All-saved union re-unions the lists', async () => {
    store.activeId = 'all'
    await setup()
    store.setActive.mockClear()
    store.refreshActive.mockClear()
    vi.useFakeTimers()
    act(() => wsHandler()({ type: 'collections:accepted' }))
    act(() => { vi.advanceTimersByTime(WS_SETTLE_MS) })

    // A refresh, so the open place and the selection survive the re-union.
    expect(store.refreshActive).toHaveBeenCalledTimes(1)
    expect(store.setActive).not.toHaveBeenCalled()
    expect(store.loadCollection).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-091: a burst of updates reloads once, after it has settled (#2559)', async () => {
    store.activeId = 4
    await setup()
    store.loadAll.mockClear()
    vi.useFakeTimers()
    act(() => {
      for (let i = 0; i < 20; i++) {
        wsHandler()({ type: 'collections:updated', collectionId: 4 })
        vi.advanceTimersByTime(50)
      }
    })
    expect(store.loadAll).not.toHaveBeenCalled()
    expect(store.loadCollection).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(WS_SETTLE_MS) })
    expect(store.loadAll).toHaveBeenCalledTimes(1)
    expect(store.loadCollection).toHaveBeenCalledTimes(1)
    expect(store.loadCollection).toHaveBeenCalledWith(4)
  })

  it('FE-PAGE-COLL-102: a change made in this tab reads the lists and the open one again at once (#3532)', async () => {
    store.activeId = 4
    await setup()
    store.loadAll.mockClear()
    store.refreshActive.mockClear()
    act(() => useSaveToCollectionStore.getState().bumpVersion())
    expect(store.loadAll).toHaveBeenCalledTimes(1)
    expect(store.refreshActive).toHaveBeenCalledTimes(1)
  })

  it('FE-PAGE-COLL-103: a change the server also announced is read once, by the settled reload', async () => {
    store.activeId = 4
    await setup()
    store.loadAll.mockClear()
    vi.useFakeTimers()
    act(() => wsHandler()({ type: 'collections:updated', collectionId: 4 }))
    act(() => useSaveToCollectionStore.getState().bumpVersion())
    expect(store.loadAll).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(WS_SETTLE_MS) })
    expect(store.loadAll).toHaveBeenCalledTimes(1)
  })

  it('FE-PAGE-COLL-092: the settled reload reads the list that is open by then', async () => {
    store.activeId = 4
    const view = await setup()
    vi.useFakeTimers()
    act(() => wsHandler()({ type: 'collections:updated', collectionId: 4 }))
    store.activeId = 'all'
    view.rerender()
    act(() => { vi.advanceTimersByTime(WS_SETTLE_MS) })

    expect(store.loadCollection).not.toHaveBeenCalled()
    expect(store.refreshActive).toHaveBeenCalledTimes(1)
  })

  it('FE-PAGE-COLL-093: a reload still pending on unmount is dropped', async () => {
    store.activeId = 4
    const view = await setup()
    store.loadAll.mockClear()
    vi.useFakeTimers()
    act(() => wsHandler()({ type: 'collections:updated', collectionId: 4 }))
    view.unmount()
    act(() => { vi.advanceTimersByTime(WS_SETTLE_MS) })

    expect(store.loadAll).not.toHaveBeenCalled()
    expect(store.loadCollection).not.toHaveBeenCalled()
  })
})

describe('useCollections — map relayout nudge', () => {
  it('FE-PAGE-COLL-077: toggling the view on a wide layout pumps resize events until the transition ends', async () => {
    wideMedia = true
    const frames: FrameRequestCallback[] = []
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const now = vi.spyOn(performance, 'now').mockReturnValue(0)

    const onResize = vi.fn()
    window.addEventListener('resize', onResize)

    const { rerender, unmount } = await setup()
    expect(frames).toHaveLength(0)

    store.view = 'map'
    rerender()
    expect(frames).toHaveLength(1)

    act(() => { frames[0](0) })
    expect(onResize).toHaveBeenCalledTimes(1)
    expect(frames).toHaveLength(2)

    // Past the 440ms transition window the loop stops scheduling.
    now.mockReturnValue(1000)
    act(() => { frames[1](0) })
    expect(onResize).toHaveBeenCalledTimes(2)
    expect(frames).toHaveLength(2)

    unmount()
    expect(cancel).toHaveBeenCalled()
    window.removeEventListener('resize', onResize)
  })

  it('FE-PAGE-COLL-078: a narrow layout never schedules the nudge', async () => {
    wideMedia = false
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    const { rerender } = await setup()
    store.view = 'map'
    rerender()
    expect(frames).toHaveLength(0)
  })
})

describe('useCollections — local UI state', () => {
  it('FE-PAGE-COLL-079: the list editor target opens for create and for an existing list', async () => {
    const target = collection({ id: 3, name: 'Rome' })
    const { result } = await setup()

    act(() => result.current.setEditorTarget('new'))
    expect(result.current.editorTarget).toBe('new')

    act(() => result.current.setEditorTarget(target))
    expect(result.current.editorTarget).toEqual(target)

    act(() => result.current.setEditorTarget(null))
    expect(result.current.editorTarget).toBeNull()
  })

  it('FE-PAGE-COLL-080: the add-place and label-manager modals toggle', async () => {
    const { result } = await setup()
    act(() => result.current.setShowAddPlace(true))
    expect(result.current.showAddPlace).toBe(true)

    act(() => result.current.setShowLabelManager(true))
    expect(result.current.showLabelManager).toBe(true)
  })

  it('FE-PAGE-COLL-081: store setters are handed through untouched', async () => {
    const { result } = await setup()
    expect(result.current.setView).toBe(store.setView)
    expect(result.current.setSortMode).toBe(store.setSortMode)
    expect(result.current.setRatingFilter).toBe(store.setRatingFilter)
    expect(result.current.toggleSelect).toBe(store.toggleSelect)
    expect(result.current.uploadPlaceImage).toBe(store.uploadPlaceImage)
  })
})

// ── Export / import as a file (#2198) ────────────────────────────────────────

describe('useCollections — export and import as a file', () => {
  const listFile = {
    format: 'trek.collection', version: 1, name: 'Lisbon',
    places: [{ name: 'Time Out Market' }, { name: 'Miradouro' }],
  }

  it('FE-PAGE-COLL-070: downloads the active list, and says so while it is fetching', async () => {
    let release: ((v: unknown) => void) | null = null
    server.use(http.get('/api/addons/collections/:id/export', async () => {
      await new Promise(r => { release = r })
      return HttpResponse.json(listFile)
    }))
    store.activeId = 11
    const { result } = await setup()
    expect(result.current.exporting).toBe(false)

    let finished: Promise<void>
    act(() => { finished = result.current.handleExportList() })
    await waitFor(() => expect(result.current.exporting).toBe(true))

    act(() => { release!(null) })
    await act(async () => { await finished })
    await waitFor(() => expect(result.current.exporting).toBe(false))
    expect(downloadCollectionFile).toHaveBeenCalledWith(expect.objectContaining({ name: 'Lisbon' }))
  })

  it('FE-PAGE-COLL-071: does not try to export the All-saved view, which is not a list', async () => {
    store.activeId = 'all'
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList() })

    expect(downloadCollectionFile).not.toHaveBeenCalled()
    expect(result.current.exporting).toBe(false)
  })

  it('FE-PAGE-COLL-072: a failed export says so and leaves the button usable again', async () => {
    server.use(http.get('/api/addons/collections/:id/export', () => HttpResponse.json({ error: 'Nope' }, { status: 500 })))
    store.activeId = 11
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList() })

    expect(downloadCollectionFile).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith('Nope', 'error', undefined)
    expect(result.current.exporting).toBe(false)
  })

  it('FE-PAGE-COLL-073: an import reloads the rail, opens the new list and reports the count', async () => {
    server.use(http.post('/api/addons/collections/import', () =>
      HttpResponse.json({ collection: { id: 42, name: 'Lisbon' }, imported: 2, skipped: 0 })))
    const { result } = await setup()

    await act(async () => { await result.current.handleImportFile(listFile as never) })

    expect(store.loadAll).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/places/42')
    expect(addToast).toHaveBeenCalledWith('2 places imported', 'success', undefined)
    expect(result.current.showImportFile).toBe(false)
  })

  it('FE-PAGE-COLL-074: an import that had to drop places says how many', async () => {
    server.use(http.post('/api/addons/collections/import', () =>
      HttpResponse.json({ collection: { id: 43, name: 'Lisbon' }, imported: 8, skipped: 2 })))
    const { result } = await setup()

    await act(async () => { await result.current.handleImportFile(listFile as never) })

    expect(addToast).toHaveBeenCalledWith('8 places imported, 2 skipped', 'info', undefined)
  })

  it('FE-PAGE-COLL-075: a failed import leaves the dialog open for the modal to explain', async () => {
    server.use(http.post('/api/addons/collections/import', () => HttpResponse.json({ error: 'Nope' }, { status: 500 })))
    const { result } = await setup()
    act(() => { result.current.setShowImportFile(true) })

    await expect(act(async () => { await result.current.handleImportFile(listFile as never) })).rejects.toBeTruthy()

    expect(navigate).not.toHaveBeenCalledWith(expect.stringContaining('/places/'))
    expect(result.current.showImportFile).toBe(true)
  })

  it('FE-PAGE-COLL-082: a file added to another list lands on it and says what it did', async () => {
    const seen: unknown[] = []
    server.use(http.post('/api/addons/collections/:id/import', async ({ request, params }) => {
      seen.push({ id: params.id, body: await request.json() })
      return HttpResponse.json({ collection: { id: 11, name: 'Lisbon 2027' }, imported: 2, skipped: 0, duplicates: 1 })
    }))
    const { result } = await setup()

    await act(async () => { await result.current.handleImportFileInto(listFile as never, 11) })

    expect(seen[0]).toEqual({ id: '11', body: { file: listFile } })
    expect(store.loadAll).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/places/11')
    expect(addToast).toHaveBeenCalledWith('2 added to Lisbon 2027, 1 were already there', 'success', undefined)
    expect(result.current.showImportFile).toBe(false)
  })

  it('FE-PAGE-COLL-083: adding to the list that is open refreshes it instead of navigating', async () => {
    server.use(http.post('/api/addons/collections/:id/import', () =>
      HttpResponse.json({ collection: { id: 11, name: 'Lisbon 2027' }, imported: 2, skipped: 0, duplicates: 0 })))
    store.activeId = 11
    const { result } = await setup()
    navigate.mockClear()

    await act(async () => { await result.current.handleImportFileInto(listFile as never, 11) })

    expect(store.refreshActive).toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalledWith('/places/11')
    expect(addToast).toHaveBeenCalledWith('2 places added to Lisbon 2027', 'success', undefined)
  })

  it('FE-PAGE-COLL-084: a file whose places were all there already says so instead of claiming a success', async () => {
    server.use(http.post('/api/addons/collections/:id/import', () =>
      HttpResponse.json({ collection: { id: 11, name: 'Lisbon 2027' }, imported: 0, skipped: 0, duplicates: 2 })))
    const { result } = await setup()

    await act(async () => { await result.current.handleImportFileInto(listFile as never, 11) })

    expect(addToast).toHaveBeenCalledWith('Every place in the file is already in Lisbon 2027', 'info', undefined)
  })

  it('FE-PAGE-COLL-085: only lists this person may write to are offered as a target', async () => {
    const shared = (id: number, role: string | null) => ({
      ...collection({ id, is_owner: false }),
      members: role === null ? [] : [{ user_id: 7, username: 'me', status: 'accepted', role }],
    }) as unknown as Collection
    store.collections = [
      collection({ id: 1 }),
      shared(2, 'editor'),
      shared(3, 'admin'),
      shared(4, 'viewer'),
      shared(5, null),
      { ...shared(6, 'editor'), members: [{ user_id: 7, username: 'me', status: 'pending', role: 'editor' }] } as unknown as Collection,
    ]
    const { result } = await setup()

    expect(result.current.writableLists.map(l => l.id)).toEqual([1, 2, 3])
  })

  it('FE-PAGE-COLL-076: a renamed import carries the new name to the server', async () => {
    const seen: unknown[] = []
    server.use(http.post('/api/addons/collections/import', async ({ request }) => {
      seen.push(await request.json())
      return HttpResponse.json({ collection: { id: 44, name: 'Lisbon (from Ana)' }, imported: 2, skipped: 0 })
    }))
    const { result } = await setup()

    await act(async () => { await result.current.handleImportFile(listFile as never, 'Lisbon (from Ana)') })

    expect(seen[0]).toEqual({ file: listFile, name: 'Lisbon (from Ana)' })
  })
})

// ── The same list as KML for Google My Maps (#1866) ──────────────────────────

describe('useCollections: KML (#1866)', () => {
  const exportKml = (body: Record<string, unknown>) =>
    server.use(http.get('/api/addons/collections/:id/export/kml', () => HttpResponse.json(body)))

  it('FE-PAGE-COLL-096: downloads the KML under the list name, neither the list file nor a GPX', async () => {
    exportKml({ name: 'Lisbon', kml: '<kml/>', pins: 2, omitted: 0 })
    store.activeId = 11
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList('kml') })

    expect(downloadCollectionKml).toHaveBeenCalledWith('Lisbon', '<kml/>')
    expect(downloadCollectionFile).not.toHaveBeenCalled()
    expect(downloadCollectionGpx).not.toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalled()
    expect(result.current.exporting).toBe(false)
  })

  it('FE-PAGE-COLL-097: the copy picker is offered the notes and the tags of the places about to be copied', async () => {
    store.labels = [
      { id: 50, collection_id: 1, name: 'Food', color: '#f00' },
      { id: 51, collection_id: 1, name: 'Coffee', color: null },
    ]
    store.places = [
      place({ id: 4, notes: '  ', label_ids: [50, 99], tags: [{ id: 7, name: 'Late', color: '#0f0' }] } as Partial<CollectionPlace> & { id: number }),
      // An older tag named like a list tag stands once, as the list tag.
      place({ id: 5, notes: 'Go early', label_ids: [51], tags: [{ id: 8, name: 'coffee' }, { id: 7, name: 'Late', color: '#0f0' }] } as Partial<CollectionPlace> & { id: number }),
      place({ id: 6, notes: 'Not picked', label_ids: [50] }),
    ]
    store.selectedIds = [4, 5]
    const { result } = await setup()
    expect(result.current.copyCarryOptions).toEqual({ hasNotes: false, tags: [] })
    act(() => result.current.openCopyForSelection())
    expect(result.current.copyCarryOptions).toEqual({
      hasNotes: true,
      tags: [
        { key: 'label:50', name: 'Food', color: '#f00' },
        { key: 'label:51', name: 'Coffee', color: null },
        { key: 'tag:7', name: 'Late', color: '#0f0' },
      ],
    })
    await act(async () => { await result.current.handleCopyToTrip(20, { include_notes: true, label_ids: [50], tag_ids: [7] }) })
    expect(store.copyToTrip).toHaveBeenCalledWith(20, [4, 5], undefined, { include_notes: true, label_ids: [50], tag_ids: [7] })
  })

  it('FE-PAGE-COLL-098: hands over no empty KML when no place has coordinates', async () => {
    exportKml({ name: 'Lisbon', kml: '<kml/>', pins: 0, omitted: 4 })
    store.activeId = 11
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList('kml') })

    expect(downloadCollectionKml).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(
      'None of these places has coordinates, so there is nothing to put in a KML file.', 'warning', undefined,
    )
    expect(result.current.exporting).toBe(false)
  })
})

// ── The same list as GPX (#2301) ─────────────────────────────────────────────

describe('useCollections: GPX (#2301)', () => {
  const exportGpx = (body: Record<string, unknown>) =>
    server.use(http.get('/api/addons/collections/:id/export/gpx', () => HttpResponse.json(body)))

  it('FE-PAGE-COLL-077: downloads the GPX under the list name, and not the list file', async () => {
    exportGpx({ name: 'Lisbon', gpx: '<gpx/>', waypoints: 2, omitted: 0 })
    store.activeId = 11
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList('gpx') })

    expect(downloadCollectionGpx).toHaveBeenCalledWith('Lisbon', '<gpx/>')
    expect(downloadCollectionFile).not.toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalled()
    expect(result.current.exporting).toBe(false)
  })

  it('FE-PAGE-COLL-078: says how many places had no coordinates and stayed out', async () => {
    exportGpx({ name: 'Lisbon', gpx: '<gpx/>', waypoints: 2, omitted: 3 })
    store.activeId = 11
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList('gpx') })

    expect(downloadCollectionGpx).toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith('3 places have no coordinates and were left out of the GPX file', 'info', undefined)
  })

  it('FE-PAGE-COLL-079: hands over no empty GPX when no place has coordinates', async () => {
    exportGpx({ name: 'Lisbon', gpx: '<gpx/>', waypoints: 0, omitted: 4 })
    store.activeId = 11
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList('gpx') })

    expect(downloadCollectionGpx).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(
      'None of these places has coordinates, so there is nothing to put in a GPX file.', 'warning', undefined,
    )
    expect(result.current.exporting).toBe(false)
  })

  it('FE-PAGE-COLL-080: a failed GPX export says so', async () => {
    server.use(http.get('/api/addons/collections/:id/export/gpx', () => HttpResponse.json({ error: 'Nope' }, { status: 500 })))
    store.activeId = 11
    const { result } = await setup()

    await act(async () => { await result.current.handleExportList('gpx') })

    expect(downloadCollectionGpx).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith('Nope', 'error', undefined)
  })

  it('FE-PAGE-COLL-081: reads a GPX through the server and hands the list file back to the dialog', async () => {
    const seen: unknown[] = []
    const read = { file: { format: 'trek.collection', version: 1, name: 'Sintra', places: [] }, skipped: 1, track_points: 9 }
    server.use(http.post('/api/addons/collections/gpx/read', async ({ request }) => {
      seen.push(await request.json())
      return HttpResponse.json(read)
    }))
    const { result } = await setup()

    let answer: unknown
    await act(async () => { answer = await result.current.handleReadGpx('<gpx/>', 'sintra.gpx') })

    expect(seen[0]).toEqual({ gpx: '<gpx/>', file_name: 'sintra.gpx' })
    expect(answer).toEqual(read)
  })
})

// #2645: the invite notification links to /collections/:id, a list the invitee
// cannot read until they accept. The page has to offer the invite there, and a
// link to a list that is gone (declined, cancelled, deleted) must not leave the
// page pointing at nothing.
describe('useCollections — route that is an invite (#2645)', () => {
  const invite = { collection_id: 14, name: 'Lisbon', from: { id: 4, username: 'Lena' } }

  it('FE-PAGE-COLL-086: a route id that is a pending invite exposes it and does not open the list', async () => {
    routeParams = { id: '14' }
    store.incomingInvites = [invite]
    const { result } = await setup()
    expect(result.current.routeInvite).toEqual(invite)
    expect(store.setActive).not.toHaveBeenCalledWith(14)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-087: the invite on the route is listed first', async () => {
    routeParams = { id: '14' }
    const other = { collection_id: 3, name: 'Rome', from: { id: 5, username: 'Tom' } }
    store.incomingInvites = [other, invite]
    const { result } = await setup()
    expect(result.current.orderedInvites).toEqual([invite, other])
  })

  it('FE-PAGE-COLL-088: a route id that is neither a list nor an invite bounces to /collections once the lists are in', async () => {
    routeParams = { id: '14' }
    store.collections = [collection({ id: 2 })]
    await setup()
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/places/saved', { replace: true }))
  })

  it('FE-PAGE-COLL-089: no bounce while the lists are still loading', async () => {
    routeParams = { id: '14' }
    let finish: () => void = () => {}
    store.loadAll.mockImplementationOnce(() => new Promise<void>(res => { finish = res }))
    await setup()
    expect(navigate).not.toHaveBeenCalled()
    await act(async () => { finish() })
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/places/saved', { replace: true }))
  })

  it('FE-PAGE-COLL-090: a route id that is one of the lists stays put', async () => {
    routeParams = { id: '14' }
    store.collections = [collection({ id: 14 })]
    await setup()
    await act(async () => {})
    expect(navigate).not.toHaveBeenCalled()
  })

  it('FE-PAGE-COLL-094: a link to a saved place opens it once its list holds it, then drops the param', async () => {
    routeParams = { id: '14' }
    searchParams = new URLSearchParams('place=34&tab=map')
    store.collections = [collection({ id: 14 })]
    store.activeId = 14
    store.places = [place({ id: 34, collection_id: 14 })]
    await setup()
    expect(store.setSelectedPlaceId).toHaveBeenCalledWith(34)
    expect(setSearchParams).toHaveBeenCalledTimes(1)
    const [update, options] = setSearchParams.mock.calls[0] as [(prev: URLSearchParams) => URLSearchParams, object]
    expect(update(searchParams).toString()).toBe('tab=map')
    expect(options).toEqual({ replace: true })
  })

  it('FE-PAGE-COLL-095: a linked place waits for its list: not another list, not while loading; a list without it drops the link', async () => {
    routeParams = { id: '14' }
    searchParams = new URLSearchParams('place=34')
    store.collections = [collection({ id: 14 }), collection({ id: 2 })]
    store.activeId = 2
    store.places = [place({ id: 34, collection_id: 2 })]
    const view = await setup()
    expect(store.setSelectedPlaceId).not.toHaveBeenCalled()
    store.activeId = 14
    store.placesLoading = true
    view.rerender()
    expect(store.setSelectedPlaceId).not.toHaveBeenCalled()
    store.placesLoading = false
    view.rerender()
    // The places on screen are still another list's: the place may just not have arrived.
    expect(setSearchParams).not.toHaveBeenCalled()
    store.places = [place({ id: 35, collection_id: 14 })]
    view.rerender()
    expect(store.setSelectedPlaceId).not.toHaveBeenCalled()
    expect(setSearchParams).toHaveBeenCalledTimes(1)
    const drop = setSearchParams.mock.calls[0]?.[0] as (prev: URLSearchParams) => URLSearchParams
    expect(drop(new URLSearchParams('place=34&x=1')).toString()).toBe('x=1')
  })

  it('FE-PAGE-COLL-096: a list of its own, in its own order, with nothing filtered can be dragged; a search says why not', async () => {
    store.collections = [collection({ id: 1 })]
    store.activeId = 1
    store.places = [place({ id: 4 }), place({ id: 5 })]
    const { result, rerender } = await setup()
    expect(result.current.reorderEnabled).toBe(true)
    expect(result.current.reorderBlocked).toBe(false)
    act(() => result.current.commitOrder([5, 4]))
    expect(store.reorderPlaces).toHaveBeenCalledWith([5, 4])
    store.search = 'kissa'
    rerender()
    expect(result.current.reorderEnabled).toBe(false)
    expect(result.current.reorderBlocked).toBe(true)
    store.activeId = 'all'
    rerender()
    expect(result.current.reorderBlocked).toBe(false)
  })

  it('FE-PAGE-COLL-098: /places is the overview, and the rail goes there and back', async () => {
    onLibrary = true
    const { result } = await setup()
    expect(result.current.isLibrary).toBe(true)
    act(() => result.current.handleSelectList('library'))
    expect(navigate).toHaveBeenLastCalledWith('/places')
    act(() => result.current.handleSelectList('all'))
    expect(navigate).toHaveBeenLastCalledWith('/places/saved')
  })
})

describe('useCollections: All saved shows a place kept in several lists once', () => {
  // The Belem Tower saved into two lists from one trip place, visited in the second.
  const belemA = () => place({ id: 9, collection_id: 1, name: 'Belem Tower', source_trip_id: 1, source_place_id: 1, status: 'want' })
  const belemB = () => place({ id: 10, collection_id: 2, name: 'Belem Tower', source_trip_id: 1, source_place_id: 1, status: 'visited' })
  const senso = () => place({ id: 2, collection_id: 2, name: 'Senso-ji' })

  it('FE-PAGE-COLL-099: one row per place, filtered and counted over every copy', async () => {
    store.activeId = 'all'
    store.places = [belemA(), belemB(), senso()]
    const { result, rerender } = await setup()
    expect(result.current.places.map(p => p.id)).toEqual([9, 2])
    expect(result.current.visiblePlaces.map(p => p.id).sort((a, b) => a - b)).toEqual([2, 9])
    expect(result.current.counts).toMatchObject({ all: 2, want: 1, visited: 1, idea: 1 })
    // Under Visited the place shows with the copy that is visited.
    store.statusFilter = 'visited'
    rerender()
    expect(result.current.visiblePlaces.map(p => p.id)).toEqual([10])
    // One list shows its own copy, counted as it is.
    store.activeId = 1
    store.statusFilter = 'all'
    store.places = [belemA()]
    rerender()
    expect(result.current.counts).toMatchObject({ all: 1, want: 1 })
  })

  it('FE-PAGE-COLL-100: names the lists before removing copies of one place', async () => {
    store.activeId = 'all'
    store.collections = [collection({ id: 1, name: 'Portugal' }), collection({ id: 2, name: 'Wishlist' })]
    store.places = [belemA(), belemB(), senso()]
    store.selectedIds = [9]
    const { result } = await setup()
    await act(async () => { await result.current.handleDeletePlace(9) })
    expect(store.deleteMany).not.toHaveBeenCalled()
    expect(result.current.confirmRemove?.lists).toEqual(['Portugal (1)', 'Wishlist (1)'])
    await act(async () => { await result.current.handleConfirmRemove() })
    expect(store.deleteMany).toHaveBeenLastCalledWith([9, 10])
    expect(store.deletePlace).not.toHaveBeenCalled()
    await act(async () => { await result.current.handleDeleteSelected() })
    await act(async () => { await result.current.handleConfirmRemove() })
    expect(store.deleteMany).toHaveBeenLastCalledWith([9, 10])
    await act(async () => { await result.current.handleStatusChange(9, 'visited') })
    expect(store.setStatus).toHaveBeenCalledWith(9, 'visited')
    expect(store.setStatus).toHaveBeenCalledWith(10, 'visited')
    // A place kept once is deleted on its own.
    await act(async () => { await result.current.handleDeletePlace(2) })
    await act(async () => { await result.current.handleConfirmRemove() })
    expect(store.deletePlace).toHaveBeenCalledWith(2)
  })

  it('excludes read-only copies from grouped deletion and status changes', async () => {
    store.activeId = 'all'
    store.collections = [collection({ id: 1, name: 'Portugal' }), collection({ id: 2, is_owner: false })]
    store.places = [belemA(), belemB()]
    store.selectedIds = [10]
    const { result } = await setup()
    await act(async () => { await result.current.handleStatusChange(10, 'visited') })
    expect(store.setStatus).toHaveBeenCalledExactlyOnceWith(9, 'visited')
    await act(async () => { await result.current.handleDeleteSelected() })
    expect(result.current.confirmRemove?.lists).toEqual(['Portugal (1)'])
    await act(async () => { await result.current.handleConfirmRemove() })
    expect(store.deleteMany).toHaveBeenCalledExactlyOnceWith([9])
    expect(store.deletePlace).not.toHaveBeenCalled()
  })
})
