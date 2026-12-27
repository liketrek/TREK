import { create } from 'zustand'
import type { StoreApi } from 'zustand'
import type { TripUpdateRequest } from '@trek/shared'
import { tagsApi, categoriesApi } from '../api/client'
import { offlineDb, withWaitingTripEdits, withWaitingWrites } from '../db/offlineDb'
import { tripRepo, TripNeedsConnectionError } from '../repo/tripRepo'
import { dayRepo } from '../repo/dayRepo'
import { placeRepo } from '../repo/placeRepo'
import { packingRepo } from '../repo/packingRepo'
import { todoRepo } from '../repo/todoRepo'
import { budgetRepo } from '../repo/budgetRepo'
import { reservationRepo } from '../repo/reservationRepo'
import { fileRepo } from '../repo/fileRepo'
import { tripTagRepo } from '../repo/tripTagRepo'
import { mutationQueue } from '../sync/mutationQueue'
import { isEffectivelyOnline } from '../sync/networkMode'
import { createPlacesSlice } from './slices/placesSlice'
import { createAssignmentsSlice } from './slices/assignmentsSlice'
import { createDaysSlice } from './slices/daysSlice'
import { createDayNotesSlice } from './slices/dayNotesSlice'
import { createPackingSlice } from './slices/packingSlice'
import { createTodoSlice } from './slices/todoSlice'
import { createBudgetSlice } from './slices/budgetSlice'
import { createReservationsSlice } from './slices/reservationsSlice'
import { createFilesSlice } from './slices/filesSlice'
import { createTripTagsSlice } from './slices/tripTagsSlice'
import { handleRemoteEvent } from './slices/remoteEventHandler'
import type {
  Trip, Day, Place, Assignment, DayNote, PackingItem, TodoItem,
  Tag, Category, BudgetItem, TripFile, Reservation,
  AssignmentsMap, DayNotesMap, WebSocketEvent,
} from '../types'
import { getApiErrorMessage } from '../types'
import type { PlacesSlice } from './slices/placesSlice'
import type { AssignmentsSlice } from './slices/assignmentsSlice'
import type { DaysSlice } from './slices/daysSlice'
import type { DayNotesSlice } from './slices/dayNotesSlice'
import type { PackingSlice } from './slices/packingSlice'
import type { TodoSlice } from './slices/todoSlice'
import type { BudgetSlice } from './slices/budgetSlice'
import type { ReservationsSlice } from './slices/reservationsSlice'
import type { FilesSlice } from './slices/filesSlice'
import type { TripTagsSlice } from './slices/tripTagsSlice'
import type { PlacesRatingFloor } from '../utils/placesFilter'

/** The part of the world the trip's plan map shows, as its last move left it. */
export interface PlanMapViewport {
  tripId: number
  south: number
  west: number
  north: number
  east: number
}

/** The open trip went away under this tab, and why. */
export interface TripGone {
  tripId: number
  /** Deleted by someone else, or this user is no longer one of its members. */
  reason: 'deleted' | 'removed'
}

export interface TripStoreState
  extends PlacesSlice,
    AssignmentsSlice,
    DaysSlice,
    DayNotesSlice,
    PackingSlice,
    TodoSlice,
    BudgetSlice,
    ReservationsSlice,
    FilesSlice,
    TripTagsSlice {
  trip: Trip | null
  days: Day[]
  places: Place[]
  assignments: AssignmentsMap
  dayNotes: DayNotesMap
  packingItems: PackingItem[]
  todoItems: TodoItem[]
  tags: Tag[]
  categories: Category[]
  budgetItems: BudgetItem[]
  files: TripFile[]
  reservations: Reservation[]
  selectedDayId: number | null
  // Places filter (list + map markers). Lives here, not in the sidebar, so the
  // applied filter and the filter UI can never drift apart when the Plan tab
  // unmounts and remounts (#1541).
  placesFilter: string
  placesCategoryFilter: Set<string>
  // Minimum average stars. Shared for the same reason: the map markers and the
  // phone's list follow the floor the desktop list sets, and back (#1435).
  placesRatingFilter: PlacesRatingFloor
  // Where the plan map is looking, so the place search can look there too
  // (#2620). Null while no plan map is on screen.
  planMapViewport: PlanMapViewport | null
  isLoading: boolean
  error: string | null
  /**
   * Set by the remote handler when the open trip was deleted elsewhere or this
   * user was taken off it (or left it in another tab). The planner says so and
   * goes back to the trip list; nothing else reads it.
   */
  tripGone: TripGone | null
  /** Counts the catch-up reads of the open trip. The tours are page-local and are read again with each one. */
  toursVersion: number

  setSelectedDay: (dayId: number | null) => void
  setPlacesFilter: (filter: string) => void
  setPlacesCategoryFilter: (categoryIds: Set<string>) => void
  setPlacesRatingFilter: (floor: PlacesRatingFloor) => void
  setPlanMapViewport: (viewport: PlanMapViewport | null) => void
  /** Lifts the pool, category and rating filters at once. */
  resetPlacesFilters: () => void
  handleRemoteEvent: (event: WebSocketEvent) => void
  resetTrip: () => void
  loadTrip: (tripId: number | string) => Promise<void>
  hydrateActiveTrip: (tripId: number | string) => Promise<void>
  refreshDays: (tripId: number | string) => Promise<void>
  updateTrip: (tripId: number | string, data: TripUpdateRequest) => Promise<Trip>
  addTag: (data: Partial<Tag> & { name: string }) => Promise<Tag>
  addCategory: (data: Partial<Category> & { name: string }) => Promise<Category>
  /** Reads the user's tags again after they changed elsewhere (`tags:changed`). */
  reloadTags: () => Promise<void>
  /** Reads the packing list again, for a change no item event describes (a template applied). */
  reloadPackingItems: (tripId: number | string) => Promise<void>
  clearTripGone: () => void
}

/**
 * What a section reads as when the trip has its addon switched off: the server
 * answers 404 ("Lists addon is not enabled") for it, which is no reason to fail
 * the whole trip. Any other failure is rethrown as before.
 */
function emptyWhenAddonOff<T>(err: unknown, empty: T): T {
  if ((err as { response?: { status?: number } } | null)?.response?.status === 404) return empty
  throw err
}

/** A list just read, with this device's waiting changes on it. An unreadable queue leaves it as it came. */
async function withOwnChanges<T extends { id: number }>(
  table: Parameters<typeof withWaitingWrites>[0], tripId: number | string, rows: T[],
): Promise<T[]> {
  try {
    return await withWaitingWrites(table, Number(tripId), rows)
  } catch {
    return rows
  }
}

/** The days of a trip as the store holds them: the rows, and each day's visits and notes. */
async function readDays(tripId: number | string): Promise<Pick<TripStoreState, 'days' | 'assignments' | 'dayNotes'>> {
  const days = await withOwnChanges('days', tripId, (await dayRepo.list(tripId)).days)
  const assignments: AssignmentsMap = {}
  const dayNotes: DayNotesMap = {}
  for (const day of days) {
    assignments[String(day.id)] = day.assignments || []
    dayNotes[String(day.id)] = day.notes_items || []
  }
  return { days, assignments, dayNotes }
}

/**
 * The lists the slices read on their own, for a tab, a stay or after an import.
 * A trip opened while writes wait reads them at once, so they too keep what the
 * server does not have yet.
 */
function createListReads(set: StoreApi<TripStoreState>['setState'], get: StoreApi<TripStoreState>['getState']) {
  const keeping = <T extends { id: number }>(
    load: (tripId: number | string) => Promise<void>,
    table: Parameters<typeof withWaitingWrites>[0],
    shown: () => T[],
    show: (rows: T[]) => void,
  ) => async (tripId: number | string) => {
    await load(tripId)
    const rows = shown()
    const own = await withOwnChanges(table, tripId, rows)
    // Changed again in the meantime: that change is newer than this read.
    if (own !== rows && shown() === rows) show(own)
  }
  return {
    refreshPlaces: keeping(createPlacesSlice(set, get).refreshPlaces, 'places', () => get().places, places => set({ places })),
    loadBudgetItems: keeping(createBudgetSlice(set, get).loadBudgetItems, 'budgetItems', () => get().budgetItems, budgetItems => set({ budgetItems })),
    loadReservations: keeping(createReservationsSlice(set, get).loadReservations, 'reservations', () => get().reservations, reservations => set({ reservations })),
    loadFiles: keeping(createFilesSlice(set, get).loadFiles, 'tripFiles', () => get().files, files => set({ files })),
  }
}

export const useTripStore = create<TripStoreState>((set, get) => ({
  trip: null,
  days: [],
  places: [],
  assignments: {},
  dayNotes: {},
  packingItems: [],
  todoItems: [],
  tags: [],
  categories: [],
  budgetItems: [],
  files: [],
  reservations: [],
  selectedDayId: null,
  placesFilter: 'all',
  placesCategoryFilter: new Set<string>(),
  placesRatingFilter: 'all',
  planMapViewport: null,
  isLoading: false,
  error: null,
  tripGone: null,
  toursVersion: 0,

  setSelectedDay: (dayId: number | null) => set({ selectedDayId: dayId }),
  setPlacesFilter: (filter: string) => set({ placesFilter: filter }),
  setPlacesCategoryFilter: (categoryIds: Set<string>) => set({ placesCategoryFilter: categoryIds }),
  setPlacesRatingFilter: (floor: PlacesRatingFloor) => set({ placesRatingFilter: floor }),
  setPlanMapViewport: (viewport: PlanMapViewport | null) => set({ planMapViewport: viewport }),
  resetPlacesFilters: () => set({ placesFilter: 'all', placesCategoryFilter: new Set<string>(), placesRatingFilter: 'all' }),

  handleRemoteEvent: (event: WebSocketEvent) => handleRemoteEvent(set, get, event),

  // Clear every trip-scoped slice so switching trips (or losing access to one)
  // can never leave a previous trip's data visible. Global tags/categories are
  // left intact; the trip's own tags go with it. Called at the top of loadTrip.
  resetTrip: () => set({
    trip: null,
    days: [],
    places: [],
    assignments: {},
    dayNotes: {},
    packingItems: [],
    todoItems: [],
    budgetItems: [],
    files: [],
    reservations: [],
    tripTags: [],
    selectedDayId: null,
    placesFilter: 'all',
    placesCategoryFilter: new Set<string>(),
    placesRatingFilter: 'all',
    planMapViewport: null,
    error: null,
    tripGone: null,
  }),

  clearTripGone: () => set({ tripGone: null }),

  loadTrip: async (tripId: number | string) => {
    get().resetTrip()
    set({ isLoading: true, error: null })
    try {
      const [trip, dayState, placesData, packingData, todoData, budgetData, reservationsData, filesData, tagsData, categoriesData, tripTagsData] = await Promise.all([
        tripRepo.get(tripId).then(d => withWaitingTripEdits(d.trip).catch(() => d.trip)),
        readDays(tripId),
        placeRepo.list(tripId),
        // A trip with Lists switched off answers 404 for both; the trip still opens, without them.
        packingRepo.list(tripId).catch(err => emptyWhenAddonOff(err, { items: [] as PackingItem[] })),
        todoRepo.list(tripId).catch(err => emptyWhenAddonOff(err, { items: [] as TodoItem[] })),
        // Budget / reservations / files are hydrated here too so the offline
        // path is uniform (no separate tab-gated effects). Non-fatal: a failure
        // in any of these must not blank the whole trip.
        budgetRepo.list(tripId).catch(() => ({ items: [] as BudgetItem[] })),
        reservationRepo.list(tripId).catch(() => ({ reservations: [] as Reservation[] })),
        fileRepo.list(tripId).catch(() => ({ files: [] as TripFile[] })),
        isEffectivelyOnline()
          ? tagsApi.list().catch(() => offlineDb.tags.toArray().then(tags => ({ tags })))
          : offlineDb.tags.toArray().then(tags => ({ tags })),
        isEffectivelyOnline()
          ? categoriesApi.list().catch(() => offlineDb.categories.toArray().then(categories => ({ categories })))
          : offlineDb.categories.toArray().then(categories => ({ categories })),
        // The trip's own tags, non-fatal like the three above: without them the
        // places still show the tags they carry.
        tripTagRepo.list(tripId).catch(() => ({ tags: [] as Tag[] })),
      ])

      // Opened while this device's own writes still wait, the trip keeps them on screen.
      const [places, packingItems, todoItems, budgetItems, reservations, files] = await Promise.all([
        withOwnChanges('places', tripId, placesData.places),
        withOwnChanges('packingItems', tripId, packingData.items),
        withOwnChanges('todoItems', tripId, todoData.items),
        withOwnChanges('budgetItems', tripId, budgetData.items),
        withOwnChanges('reservations', tripId, reservationsData.reservations),
        withOwnChanges('tripFiles', tripId, filesData.files),
      ])

      set({
        trip,
        ...dayState,
        places,
        packingItems,
        todoItems,
        budgetItems,
        reservations,
        files,
        tags: tagsData.tags,
        categories: categoriesData.categories,
        tripTags: tripTagsData.tags,
        isLoading: false,
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      set({ isLoading: false, error: message })
      throw err
    }
  },

  // Silently re-fetch the active trip's collaborative state into the store after
  // the network comes back (WS reconnect or `online` event) so edits missed while
  // offline appear in place — no splash, no resetTrip. Each resource is
  // best-effort; a failure on one must not wipe the others. A trip whose own
  // writes are still queued is left as it is: syncTriggers reads it again once
  // they were sent.
  hydrateActiveTrip: async (tripId: number | string) => {
    if (await mutationQueue.hasWaitingWrites(Number(tripId))) return
    set(state => ({ toursVersion: state.toursVersion + 1 }))
    await Promise.all([
      get().refreshDays(tripId),
      placeRepo.list(tripId).then(d => set({ places: d.places })).catch(() => {}),
      packingRepo.list(tripId).then(d => set({ packingItems: d.items })).catch(() => {}),
      todoRepo.list(tripId).then(d => set({ todoItems: d.items })).catch(() => {}),
      get().loadBudgetItems(tripId),
      get().loadReservations(tripId),
      get().loadFiles(tripId),
      get().loadTripTags(tripId),
    ])
    // Accommodations live in planner-local state, not this store — nudge the
    // planner to reload them too (e.g. a trip date change made while offline).
    window.dispatchEvent(new CustomEvent('accommodations:refresh'))
  },

  refreshDays: async (tripId: number | string) => {
    try {
      set(await readDays(tripId))
    } catch (err: unknown) {
      console.error('Failed to refresh days:', err)
    }
  },

  updateTrip: async (tripId: number | string, data: TripUpdateRequest) => {
    try {
      const before = get().trip
      const result = await tripRepo.update(tripId, data)
      set({ trip: result.trip })
      // New dates rebuild the day rows, and a stay on a day that went is gone
      // with it. Stays live in the planner, not here, so every caller of this
      // action (the phone's trip dialog too) nudges the planner to reload them,
      // through the existing legacy accommodations:refresh window event rather
      // than a second channel; a store slice for stays would retire both.
      if (before?.start_date !== result.trip?.start_date || before?.end_date !== result.trip?.end_date) {
        window.dispatchEvent(new CustomEvent('accommodations:refresh'))
      }
      set(await readDays(tripId))
      // A date change re-anchors bookings server-side (#1288); the socket echo is
      // suppressed for this client, so pull the fresh reservations here.
      await get().loadReservations(tripId)
      return result.trip
    } catch (err: unknown) {
      if (err instanceof TripNeedsConnectionError) throw err
      throw new Error(getApiErrorMessage(err, 'Error updating trip'))
    }
  },

  addTag: async (data: Partial<Tag> & { name: string }) => {
    try {
      const result = await tagsApi.create(data)
      set((state) => ({ tags: [...state.tags, result.tag] }))
      return result.tag
    } catch (err: unknown) {
      throw new Error(getApiErrorMessage(err, 'Error creating tag'))
    }
  },

  // Online only: offline the cached tags are all there is, and the change that
  // pinged us is not readable anyway. A failed read keeps the tags on screen.
  reloadTags: async () => {
    if (!isEffectivelyOnline()) return
    try {
      const { tags } = await tagsApi.list()
      set({ tags })
    } catch {
      // The next trip load reads them again.
    }
  },

  // Through the repo like loadTrip, so the offline cache follows the new list.
  reloadPackingItems: async (tripId: number | string) => {
    try {
      const items = await withOwnChanges('packingItems', tripId, (await packingRepo.list(tripId)).items)
      if (String(get().trip?.id) === String(tripId)) set({ packingItems: items })
    } catch {
      // The list on screen stays; the next reload or reconnect catches up.
    }
  },

  addCategory: async (data: Partial<Category> & { name: string }) => {
    try {
      const result = await categoriesApi.create(data)
      set((state) => ({ categories: [...state.categories, result.category] }))
      return result.category
    } catch (err: unknown) {
      throw new Error(getApiErrorMessage(err, 'Error creating category'))
    }
  },

  ...createPlacesSlice(set, get),
  ...createAssignmentsSlice(set, get),
  ...createDaysSlice(set, get),
  ...createDayNotesSlice(set, get),
  ...createPackingSlice(set, get),
  ...createTodoSlice(set, get),
  ...createBudgetSlice(set, get),
  ...createReservationsSlice(set, get),
  ...createFilesSlice(set, get),
  ...createTripTagsSlice(set, get),
  ...createListReads(set, get),
}))
