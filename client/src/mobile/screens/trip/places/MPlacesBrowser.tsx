import { useTripVisitedIds } from '../../../../hooks/useTripVisitedIds'
import { ReactNode, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight, Bookmark, CheckCheck, CheckCircle2, ChevronRight, Download, ListChecks, Loader2, MapPin, MapPinOff, MoreHorizontal, Plus,
  Search, SlidersHorizontal, Tag, Trash2, X,
} from 'lucide-react'
import { useAddonStore } from '../../../../store/addonStore'
import { useTripAddonEnabled } from '../../../../store/tripAddonsStore'
import PlaceAvatar from '../../../../components/shared/PlaceAvatar'
import MarkdownText from '../../../../components/shared/MarkdownText'
import MSheet from '../../../components/MSheet'
import MContextMenu from '../../../components/MContextMenu'
import MIconBtn from '../../../components/MIconBtn'
import { DETAIL_SECTION_TITLE, TileHeader } from '../sheets/MTripSheetUi'
import { resolveTrackColor } from '../../../../components/Map/trackColors'
import MConfirmSheet from '../../settings/MConfirmSheet'
import type { MPlacesBrowserProps } from '../MTripShell'
import DawarichSuggestionsPanel from '../../../../components/Dawarich/DawarichSuggestionsPanel'
import { formatDayOption } from '../../../../components/Dawarich/dawarichSuggestionModel'
import { refreshTripAfterAccept } from '../../../../components/Dawarich/dawarichTripRefresh'
import { useTranslation } from '../../../../i18n'
import type { Place } from '../../../../types'
import MPlacesBulkCategorySheet from './MPlacesBulkCategorySheet'
import MPlacesSaveToCollectionSheet from './MPlacesSaveToCollectionSheet'
import MPlacesToursModeSwitch from './MPlacesToursModeSwitch'
import MToursSelectionList from './MToursSelectionList'
import { useTourListFilters } from '../../../../components/Tours/useTourListFilters'
import { filterPool, firstPlannedDayNumbers, plannedPlaceIds } from './placesBrowserModel'
import { MPlacesAdvancedFilters, MPlacesSearch, SquareCheck } from './MPlacesFilterControls'
import { countActivePlacesFilters } from '../../../../utils/placesFilter'
import { placesFilterTabs, usePlacesPool } from '../../../../components/Planner/usePlacesPool'
import { addressWithoutCoordinates } from '../../../../components/Planner/placeCoordinates'
import { useTripStore } from '../../../../store/tripStore'

/**
 * Fullscreen places pool (mode === 'browse'): search, the filter sheet,
 * multi-select with the bulk
 * toolbar (delete / category / save to collection) and the place list with
 * DAY badge / quick-add. The pool filter and the category set live in the
 * trip store, so the map markers filter with the exact same values (#1541).
 *
 * Row taps and quick-add open the 'bract' place-actions sheet via
 * shell.openSheet('bract', { placeId, dayPicker }) — the sheet host renders
 * it. The list menu contains import and multi-select.
 */
export default function MPlacesBrowser({ planner, shell }: MPlacesBrowserProps) {
  const { t, places, categories, assignments, days, trip, tripId } = planner
  // The planner hook carries `t` but not the locale; day labels need both.
  const { locale } = useTranslation()
  const canEditPlaces = planner.can('place_edit', trip)
  const canAssignDay = planner.can('day_edit', trip) && days.length > 0
  const collectionsEnabled = useAddonStore(s => s.isEnabled('collections'))
  const toursEnabled = useTripAddonEnabled(tripId, 'tours')
  // Top level of the places browser, mirroring the desktop right add-panel's
  // Places <-> Tours switch placement.
  const [toursMode, setToursMode] = useState(false)
  const tourFilters = useTourListFilters(planner.tours)

  const poolPlaces = useMemo(
    // Places that are tours stay out of the Places pool while the addon is on.
    // The planner's answer, not a second list of its own: that one is kept up
    // to date by the trip's realtime events and knows the mark on each place.
    () => toursEnabled ? places.filter(place => !planner.isTourPlace(place.id)) : places,
    [places, toursEnabled, planner.isTourPlace],
  )
  const {
    search, updateSearch, filter, setFilter, pickFilter, categoryFilters, ratingFilter, selectMode, toggleSelectMode,
    selectedIds, setSelectedIds, toggleSelected, exitSelectMode, markSelectionVisited, markVisitedBusy, hasTracks,
  } = usePlacesPool({ tripId: trip.id, places, poolPlaces, toursEnabled, t, staleSelection: 'prune' })

  const [catOpen, setCatOpen] = useState(false)
  const [listMenuOpen, setListMenuOpen] = useState(false)
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false)
  const [saveToListOpen, setSaveToListOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  // Entering the browser from the edit segment starts on the unplanned pool.
  useEffect(() => {
    if (shell.browseFromEdit) setFilter('unplanned')
  }, [shell.browseFromEdit, setFilter])

  // A hotel is linked through its stay and a venue through its booking; neither is
  // ever dragged onto a day, and the pool used to call both unplanned (#2072).
  const visitedIds = useTripVisitedIds(tripId)
  const plannedIds = useMemo(
    () => plannedPlaceIds(assignments, planner.tripAccommodations, planner.reservations),
    [assignments, planner.tripAccommodations, planner.reservations],
  )
  const dayNumberByPlace = useMemo(() => firstPlannedDayNumbers(assignments, days), [assignments, days])
  const filtered = useMemo(() => {
    return filterPool(poolPlaces, { filter, categoryFilters, ratingFilter, search, plannedIds, visitedIds })
  }, [poolPlaces, filter, categoryFilters, ratingFilter, search, plannedIds, visitedIds])

  // Compare the ids, not just the counts: a place removed remotely while another
  // one is selected keeps the sizes equal without the sets matching.
  const selectablePlaces = filtered.filter(place => !planner.isTourPlace(place.id))
  const allSelected = selectablePlaces.length > 0 && selectablePlaces.every(p => selectedIds.has(p.id))
  const toggleAllVisible = () => {
    if (allSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(selectablePlaces.map(p => p.id)))
  }

  const openAddPlace = () => planner.openNewPlaceForDay(null)

  const openRow = (place: Place) => {
    if (selectMode) {
      if (planner.isTourPlace(place.id)) {
        planner.handlePlaceClick(place.id)
        return
      }
      toggleSelected(place.id)
      return
    }
    shell.openSheet('bract', { placeId: place.id, dayPicker: false })
  }

  const selectedTours = [...selectedIds].filter(id => planner.isTourPlace(id))
  const resetFilters = useTripStore(s => s.resetPlacesFilters)
  const filterOptions = placesFilterTabs(t, hasTracks || filter === 'tracks', visitedIds.size > 0 || filter === 'visited')
  const statusLabel = filter !== 'all' ? filterOptions.find(option => option.id === filter)?.label : undefined
  const panelFilterCount = countActivePlacesFilters({ filter, categoryFilters, ratingFilter })
  const allPlanned = filter === 'unplanned' && !search.trim() && categoryFilters.size === 0 && ratingFilter === 'all'
  const clearResults = () => {
    updateSearch('')
    resetFilters()
    setSelectedIds(new Set())
  }
  const hasPoolPlaces = poolPlaces.length > 0
  const dawarichSuggestions = (
    <div className="mt-3 empty:hidden">
      <DawarichSuggestionsPanel
        tripId={planner.tripId}
        trips={[{ id: planner.tripId, label: t('dawarich.accept.thisTrip') }]}
        daysForTrip={() => days.map(day => ({
          id: day.id,
          ...formatDayOption(day.day_number, day.date, locale, t),
          date: day.date ?? undefined,
        }))}
        // The place it just created belongs on the map and in the list
        // now, not after a reload.
        onAccepted={() => { void refreshTripAfterAccept(planner.tripId) }}
        initiallyCollapsed
      />
    </div>
  )

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-[calc(var(--bottom-nav-h,84px)+22px)] pt-[calc(var(--m-safe-top,12px)+58px)]">
        {toursEnabled && (
          <MPlacesToursModeSwitch
            active={toursMode}
            onChange={setToursMode}
            className="mb-3"
          />
        )}
        {toursEnabled && toursMode ? (
          <MToursSelectionList planner={planner} shell={shell} filters={tourFilters} />
        ) : !hasPoolPlaces ? (
          <>
          {dawarichSuggestions}
          <div className="mx-auto mt-4 flex max-w-lg flex-col items-center rounded-2xl bg-m-sheetop px-5 py-8 text-center">
            <span className="mb-3 grid size-11 place-items-center rounded-full bg-m-ic text-m-muted"><MapPin size={20} aria-hidden /></span>
            <h2 className={DETAIL_SECTION_TITLE}>{t('collections.empty.title')}</h2>
            {canEditPlaces && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={openAddPlace}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-m-act px-4 py-2 text-body font-semibold text-m-actfg">
                  <Plus size={17} aria-hidden />
                  {t('places.addPlaceShort')}
                </button>
                <button type="button" onClick={() => shell.openSheet('import')}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[color:var(--m-ic)] px-4 py-2 text-body font-semibold text-m-ink">
                  <Download size={17} aria-hidden />
                  {t('mobileTrip.importPlaces')}
                </button>
              </div>
            )}
          </div>
          </>
        ) : (
        <>

        <div className="flex items-center gap-2">
          <MPlacesSearch value={search} label={t('places.search')} filterLabel={t('places.filters')}
            filterCount={panelFilterCount} filterOpen={catOpen} onChange={updateSearch} onOpenFilters={() => setCatOpen(true)} />
          {canEditPlaces && (
            <MIconBtn
              variant="neutral"
              size={44}
              onClick={selectMode ? exitSelectMode : () => setListMenuOpen(true)}
              ariaLabel={t(selectMode ? 'common.close' : 'mobileNav.more')}
              ariaHaspopup={selectMode ? undefined : 'dialog'}
              ariaExpanded={selectMode ? undefined : listMenuOpen}
            >
              {selectMode ? <X size={17} strokeWidth={2} aria-hidden /> : <MoreHorizontal size={19} strokeWidth={2} aria-hidden />}
            </MIconBtn>
          )}
          {canEditPlaces && !selectMode && (
            <button
              type="button"
              onClick={openAddPlace}
              aria-label={t('common.add')}
              className="m-round-control flex size-11 flex-none items-center justify-center rounded-full bg-m-act text-m-actfg"
            >
              <Plus size={18} strokeWidth={2.2} aria-hidden />
            </button>
          )}
        </div>

        {dawarichSuggestions}

        {/* ── Selection toolbar ── */}
        {selectMode && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-m-sheetop px-2.5 py-1.5">
            <span className="text-caption font-semibold text-m-muted">
              {t('places.selectionCount', { count: selectedIds.size })}
            </span>
            <div className="ms-auto flex flex-wrap gap-0.5">
              <BulkBtn label={allSelected ? t('common.deselectAll') : t('common.selectAll')} onClick={toggleAllVisible}>
                <CheckCheck size={14} strokeWidth={2} />
              </BulkBtn>
              <BulkBtn label={t('places.changeCategory')} disabled={selectedIds.size === 0 || selectedTours.length > 0} onClick={() => setCategoryPickerOpen(true)}>
                <Tag size={14} strokeWidth={2} />
              </BulkBtn>
              {collectionsEnabled && (
                <BulkBtn label={t('inspector.saveToCollection')} disabled={selectedIds.size === 0 || selectedTours.length > 0} onClick={() => setSaveToListOpen(true)}>
                  <Bookmark size={14} strokeWidth={2} />
                </BulkBtn>
              )}
              {collectionsEnabled && (
                <BulkBtn
                  label={t('collections.markVisitedSelection')}
                  disabled={selectedIds.size === 0 || selectedTours.length > 0 || markVisitedBusy}
                  onClick={markSelectionVisited}
                >
                  {markVisitedBusy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} strokeWidth={2} />}
                </BulkBtn>
              )}
              <BulkBtn label={t('places.deleteSelected')} disabled={selectedIds.size === 0 || selectedTours.length > 0} onClick={() => setConfirmDeleteOpen(true)}>
                <Trash2 size={14} strokeWidth={2} />
              </BulkBtn>
            </div>
          </div>
        )}

        {statusLabel && (
          <button
            type="button"
            aria-label={`${t('collections.library.resetFilters')}: ${statusLabel}`}
            onClick={() => pickFilter('all')}
            className="mt-3 flex min-h-9 items-center gap-1.5 rounded-full bg-m-ic px-3 text-caption font-semibold text-m-ink"
          >
            {statusLabel}<X size={14} strokeWidth={2} className="text-m-muted" aria-hidden />
          </button>
        )}
        {filtered.length > 0 && <span className="sr-only" aria-live="polite">{t('places.count', { count: filtered.length })}</span>}
        {filtered.length === 0 ? (
          <div className="mx-auto mt-3 flex max-w-lg flex-col items-center rounded-2xl bg-m-sheetop px-5 py-7 text-center">
            <span className="mb-3 grid size-11 place-items-center rounded-full bg-m-ic text-m-muted" aria-hidden>
              {allPlanned ? <CheckCircle2 size={20} /> : <Search size={20} />}
            </span>
            <p role="status" className={DETAIL_SECTION_TITLE}>{t(allPlanned ? 'places.allPlanned' : 'places.noneFound')}</p>
            <button type="button" onClick={clearResults} className="mt-3 flex min-h-11 items-center gap-2 rounded-full bg-m-ic px-4 text-control font-semibold">
              {t(allPlanned ? 'collections.library.title' : panelFilterCount === 0 ? 'common.clear' : 'collections.library.resetFilters')}
              {allPlanned && <ArrowRight size={16} strokeWidth={2} className="rtl:rotate-180" aria-hidden />}
            </button>
          </div>
        ) : (
          <div className="mt-3 divide-y divide-m-rowbr overflow-hidden rounded-2xl bg-m-sheetop">
          {filtered.map(place => {
            const cat = place.category_id != null ? categories.find(c => c.id === place.category_id) : undefined
            const dayNumber = dayNumberByPlace.get(place.id)
            const sub = place.address || place.description
            return (
              <div key={place.id} className={`flex items-center gap-1 ${selectMode && selectedIds.has(place.id) ? 'bg-m-ic' : ''}`}>
                <button type="button" onClick={() => openRow(place)}
                  aria-pressed={selectMode && !planner.isTourPlace(place.id) ? selectedIds.has(place.id) : undefined}
                  className="flex min-h-[60px] min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2.5 text-start focus-visible:outline-offset-[-2px] active:bg-m-ic">
                  {selectMode && !planner.isTourPlace(place.id) && <SquareCheck big checked={selectedIds.has(place.id)} />}
                  <span className="flex-none" aria-hidden="true"><PlaceAvatar place={place} category={cat} size={36} /></span>
                  <div className="min-w-0 flex-1">
                    <span className="flex items-center gap-[6px]">
                      {/* Stroke in the track's colour — the mobile map is full-bleed
                          with no sidebar, so this is the only thing tying a line to
                          a row (#776). */}
                      {place.route_geometry && (
                        <span
                          className="h-[3px] w-[14px] flex-none rounded-full"
                          style={{ background: resolveTrackColor(place) }}
                        />
                      )}
                      <span dir="auto" className="truncate text-body font-semibold text-m-ink">{place.name}</span>
                      {/* A typed address without coordinates: this place has no marker (#2837). */}
                      {addressWithoutCoordinates(place) && (
                        <MapPinOff
                          size={12}
                          strokeWidth={2.2}
                          role="img"
                          aria-label={t('places.noCoordinates')}
                          className="flex-none text-[color:var(--m-st-pending)]"
                        />
                      )}
                    </span>
                    {sub && (
                      <MarkdownText clamp className="mt-px text-caption text-m-muted">{sub}</MarkdownText>
                    )}
                  </div>
                  {!selectMode && dayNumber != null && (
                    <span className="flex-none whitespace-nowrap rounded-full bg-m-ic px-2.5 py-1 text-caption font-medium text-m-muted">
                      {t('planner.dayN', { n: dayNumber })}
                    </span>
                  )}
                  {!selectMode && (dayNumber != null || !canAssignDay) && <ChevronRight className="shrink-0 text-m-muted rtl:rotate-180" size={15} aria-hidden />}
                </button>
                {!selectMode && dayNumber == null && canAssignDay && (
                  <button
                    type="button"
                    onClick={() => shell.openSheet('bract', { placeId: place.id, dayPicker: true })}
                    aria-label={t('places.assignToDay')}
                    className="m-round-control me-1.5 flex size-11 flex-none items-center justify-center rounded-full text-m-ink"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-m-ic">
                      <Plus size={16} strokeWidth={2} aria-hidden />
                    </span>
                  </button>
                )}
              </div>
            )
          })}
          </div>
        )}
        </>
        )}
      </div>

      <MContextMenu
        open={listMenuOpen && hasPoolPlaces && canEditPlaces && !toursMode}
        title={t('tours.mode.places')}
        onClose={() => setListMenuOpen(false)}
        actions={[
          { key: 'select', label: t('common.select'), icon: <ListChecks size={17} aria-hidden />, onClick: toggleSelectMode },
          { key: 'import', label: t('mobileTrip.importPlaces'), icon: <Download size={17} aria-hidden />, onClick: () => shell.openSheet('import') },
        ]}
      />
      <MSheet open={catOpen} onClose={() => setCatOpen(false)} variant="card" material="glass" ariaLabel={t('places.filters')}>
        <div className="flex-none px-4 pt-4">
          <TileHeader icon={<SlidersHorizontal size={19} aria-hidden />} title={t('places.filters')}
            onClose={() => setCatOpen(false)} closeLabel={t('common.close')} />
        </div>
        <div className="m-scroll-fade mt-2 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-2">
          <section>
            <h3 className={`mb-2 ${DETAIL_SECTION_TITLE}`}>{t('places.filterShow')}</h3>
            <div className="flex flex-wrap gap-1.5">
              {filterOptions.map(option => (
                <FilterChip key={option.id} label={option.label} active={filter === option.id} onClick={() => pickFilter(option.id)} />
              ))}
            </div>
          </section>
          <MPlacesAdvancedFilters categories={categories} places={poolPlaces} onRatingPick={() => setSelectedIds(new Set())} />
        </div>
        {panelFilterCount > 0 && (
          <div className="flex justify-end border-t border-m-rowbr px-4 py-3">
            <button type="button" onClick={() => { resetFilters(); setSelectedIds(new Set()) }} className="min-h-11 rounded-full bg-m-ic px-4 text-caption font-semibold">
              {t('collections.library.resetFilters')}
            </button>
          </div>
        )}
      </MSheet>
      <MPlacesBulkCategorySheet
        open={categoryPickerOpen}
        count={selectedIds.size}
        categories={categories}
        onClose={() => setCategoryPickerOpen(false)}
        onPick={async categoryId => {
          const ids = [...selectedIds]
          setCategoryPickerOpen(false)
          // Drop the selection only once the bulk edit went through — a failed
          // one has to stay retryable with the same set.
          try { await planner.confirmChangeCategory(ids, categoryId) } catch { return }
          exitSelectMode()
        }}
      />
      {collectionsEnabled && (
        <MPlacesSaveToCollectionSheet
          open={saveToListOpen}
          tripId={planner.tripId}
          placeIds={[...selectedIds]}
          onClose={() => setSaveToListOpen(false)}
          onDone={exitSelectMode}
        />
      )}
      <MConfirmSheet
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title={t('places.deleteSelected')}
        message={selectedTours.length > 0
          ? t('tours.delete.bulkConfirmBody')
          : t('trip.confirm.deletePlaces', { count: selectedIds.size })}
        confirmLabel={selectedTours.length > 0
          ? t('tours.delete.confirmAction')
          : t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={async () => {
          const ids = [...selectedIds]
          setConfirmDeleteOpen(false)
          try { await planner.confirmDeletePlaces(ids) } catch { return }
          exitSelectMode()
        }}
      />
    </div>
  )
}

/** A status choice shares its row when the translated label fits. */
function FilterChip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      // Shares the row equally while every name fits, and is never narrower than its own name.
      className={`flex h-10 min-w-max flex-1 items-center justify-center whitespace-nowrap rounded-full px-[12px] text-[0.75rem] font-semibold ${
        active ? 'bg-m-act text-m-actfg' : 'bg-[color:var(--m-ic)] text-m-ink'
      }`}
    >
      {label}
    </button>
  )
}

/** Selection actions stay in the same position while availability changes. */
function BulkBtn({ label, onClick, disabled = false, children }: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`m-round-control flex size-10 flex-none items-center justify-center rounded-full bg-m-ic text-m-ink ${
        disabled ? 'pointer-events-none opacity-35' : ''
      }`}
    >
      {children}
    </button>
  )
}
