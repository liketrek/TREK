import { ReactNode, useEffect, useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import {
  Bookmark, CheckCheck, ChevronDown, ChevronLeft, Copy, CopyPlus,
  FolderInput, Info, Map as MapIcon, Pencil, Search, Share2, Tags, Trash2,
} from 'lucide-react'
import type { CollectionStatus } from '@trek/shared'
import { useCollections } from '../../../pages/collections/useCollections'
import { ALL_SAVED } from '../../../store/collectionStore'
import CollectionMap from '../../../components/Collections/CollectionMap'
import MCollPlaceRow from './MCollPlaceRow'
import MCollPlaceSheet from './MCollPlaceSheet'
import MCollAddSheet from './MCollAddSheet'
import MCollShareSheet from './MCollShareSheet'
import MCollEditSheet from './MCollEditSheet'
import MCollLabelsSheet from './MCollLabelsSheet'
import MCollTripPickerSheet from './MCollTripPickerSheet'
import MCollListPickerSheet from './MCollListPickerSheet'
import MCollTours from './MCollTours'
import MCollInvites from './MCollInvites'
import MConfirmSheet from '../settings/MConfirmSheet'
import MCollListNav from './MCollListNav'
import MPlacesLibrary from './MPlacesLibrary'
import MCollToolbar from './MCollToolbar'
import MCollSavedFilters from './MCollSavedFilters'
import { savedListFilterCount } from './savedListFilterCount'
import { EmptyNote } from './MCollFilterKit'
import { usePlaceReorder } from '../../../components/Collections/usePlaceReorder'
import { useIsSplit } from '../../../hooks/sizeClass'
import { useIsTouch } from '../../../hooks/useIsTouch'
import { useTouchDragBridge } from '../../../hooks/useTouchDragBridge'
import { skipNextRouteTransition } from '../../routeTransition'
import { MOBILE_PLACES_ORIGIN } from '../../../utils/placesRoutes'
import MIconBtn from '../../components/MIconBtn'
import MSkeleton from '../../components/MSkeleton'

const HEADER_CIRCLE =
  'flex h-[38px] w-[38px] flex-none items-center justify-center rounded-full border border-[color:var(--m-gbr)] bg-[color:var(--m-sheet)] text-m-ink shadow-[0_5px_12px_-8px_rgba(0,0,0,.18)]'

/**
 * Mobile collections screen: list switcher (dropdown + left drawer), list/map
 * view toggle with clustering, a shared filter sheet, the select mode
 * bulk actions and all collection sheets. State and mutations come from the
 * shared useCollections() page hook.
 */
export default function MCollections() {
  const linkedFromLibrary = useLocation().state === MOBILE_PLACES_ORIGIN
  const c = useCollections({ placeLinkState: linkedFromLibrary ? MOBILE_PLACES_ORIGIN : undefined })
  const { t } = c
  const fromLibrary = linkedFromLibrary && !c.isLibrary
  // The list's own order (#1457): the grip on each card, while the list may be dragged.
  const placeOrder = useMemo(() => c.visiblePlaces.map(p => p.id), [c.visiblePlaces])
  const reorder = usePlaceReorder(placeOrder, c.reorderEnabled, c.commitOrder)
  // A finger starts no HTML5 drag on Android, so the long-press bridge carries the grip there.
  const isTouch = useIsTouch()
  useTouchDragBridge(reorder.enabled && isTouch)

  const [drop, setDrop] = useState(false)
  // With room for two panes the lists stand in a column beside the places
  // (MCollListNav) instead of behind the header's dropdown.
  const split = useIsSplit()
  const [filtersOpen, setFiltersOpen] = useState(false)
  // The bottom-nav "+" hands off via the ?create= contract.
  const [searchParams, setSearchParams] = useSearchParams()
  const createParam = searchParams.get('create')
  const { activeId, canEdit, setShowAddPlace, ownedLists, setEditorTarget } = c
  const listCount = c.collections.length
  const listsLoading = c.loading
  useEffect(() => {
    if (createParam !== 'place' && createParam !== '1') return
    // Wait for the lists: whether there is one decides what "+" means.
    if (listsLoading) return
    const next = new URLSearchParams(searchParams)
    next.delete('create')
    setSearchParams(next, { replace: true })
    // Without a list yet, "+" starts the first one; places come after.
    if (listCount === 0) {
      setEditorTarget('new')
      return
    }
    // Open whenever the user can add somewhere: an editable active list, or at
    // least one owned list to pick as the target in the sheet.
    if ((typeof activeId === 'number' && canEdit) || ownedLists.length > 0) setShowAddPlace(true)
  }, [createParam, searchParams, setSearchParams, activeId, canEdit, ownedLists.length, setShowAddPlace, listsLoading, listCount, setEditorTarget])

  // Close transient popovers when the active list changes under them.
  useEffect(() => {
    setDrop(false)
    setFiltersOpen(false)
  }, [c.activeId])

  const title = c.isLibrary ? t('collections.library.title') : c.isAllSaved ? t('collections.allSaved') : (c.activeCollection?.name ?? t('collections.title'))
  const isRealList = !c.isAllSaved && typeof c.activeId === 'number'
  const canManageLabels = isRealList && c.canEdit
  const canEditList = isRealList && c.isOwner && c.activeCollection != null
  const canAddPlace = typeof c.activeId === 'number' && c.canEdit
  const noLists = !c.loading && c.collections.length === 0
  const hasPlaces = c.places.length > 0
  const showSelect = c.isAllSaved || c.activeCollection != null

  const selectList = (id: number | typeof ALL_SAVED | 'library') => {
    setDrop(false)
    // Another list is the same screen with other content, not a page opened
    // over it: the URL changes, but the page must not slide in.
    skipNextRouteTransition()
    c.handleSelectList(id)
  }

  const openNewList = () => {
    setDrop(false)
    c.setEditorTarget('new')
  }

  const navLists = [...c.ownedLists, ...c.sharedLists].map(l => ({
    id: l.id, name: l.name, place_count: l.place_count, color: l.color || '#6366F1', icon: l.icon,
  }))
  const listNav = (
    <MCollListNav
      lists={navLists}
      library={c.isLibrary}
      onSelectLibrary={() => selectList('library')}
      libraryCount={c.libraryCount?.all ?? null}
      allSaved={!c.isLibrary && c.isAllSaved}
      activeId={c.activeId}
      onSelect={selectList}
      onNewList={openNewList}
      t={t}
    />
  )

  const none = c.selectedIds.length === 0

  return (
    <div
      // Map view fills the viewport like the trip and journal maps do (#2104);
      // h-dvh because the shell owns no scroll container (#1809). List view
      // keeps the document as the scroller.
      className={`w-full px-4 pb-[calc(var(--bottom-nav-h,84px)+12px)] pt-[var(--m-safe-top,12px)] wide:mx-auto wide:max-w-[1040px] wide:px-6 split:grid split:max-w-[1240px] split:grid-cols-[260px_minmax(0,1fr)] split:gap-8 ${c.view === 'map' ? 'flex h-dvh flex-col overflow-hidden' : 'split:items-start'}`}
    >
      {split && (
        <nav
          aria-label={t('collections.title')}
          className="sticky top-[var(--m-safe-top,12px)] flex max-h-[calc(100dvh-var(--m-safe-top,12px)-16px)] flex-col gap-1 self-start overflow-y-auto rounded-2xl border border-[color:var(--m-rowbr)] bg-[color:var(--m-sheet)] p-[6px] shadow-[0_16px_40px_-24px_rgba(0,0,0,.3)] [scrollbar-width:none]"
        >
          <div className="mb-1 px-[10px] pb-1 pt-[9px] text-subtitle font-bold text-m-ink">{t('collections.title')}</div>
          {listNav}
        </nav>
      )}
      <div className={`flex min-w-0 flex-col ${c.view === 'map' ? 'min-h-0 flex-1' : ''}`}>
      {/* Header: back · list switcher · edit · share. Beside the lists it names the list on show. */}
      <div className="mb-3 flex flex-none items-center gap-2 pt-2">
        {fromLibrary && (
          <MIconBtn ariaLabel={t('common.back')} onClick={() => void c.navigate(-1)}>
            <ChevronLeft size={18} className="rtl:rotate-180" aria-hidden />
          </MIconBtn>
        )}
        {split ? (
          <h1 className="flex min-w-0 flex-1 items-center gap-2 text-title font-extrabold text-m-ink">
            {!c.isAllSaved && c.activeCollection && (
              <span className="h-[11px] w-[11px] flex-none rounded-full" style={{ background: navLists.find(l => l.id === c.activeId)?.color }} />
            )}
            <span className="min-w-0 truncate">{title}</span>
          </h1>
        ) : (
        <button
          type="button"
          onClick={() => setDrop(v => !v)}
          aria-expanded={drop}
          className="flex h-[38px] min-w-0 flex-1 items-center gap-[7px] rounded-full border border-[color:var(--m-gbr)] bg-[color:var(--m-sheet)] px-[14px] text-[0.8125rem] font-bold text-m-ink shadow-[0_5px_12px_-8px_rgba(0,0,0,.18)]"
        >
          <Bookmark size={14} strokeWidth={2.2} className="flex-none" />
          <span className="min-w-0 flex-1 truncate text-start">{title}</span>
          <ChevronDown size={13} strokeWidth={2} className="flex-none text-m-faint" />
        </button>
        )}
        {canEditList && (
          <button type="button" onClick={() => c.setEditorTarget(c.activeCollection!)} aria-label={t('collections.editListTitle')} className={HEADER_CIRCLE}>
            <Pencil size={15} strokeWidth={2.2} />
          </button>
        )}
        {c.canShare && (
          <button type="button" onClick={() => c.setShowShare(true)} aria-label={t('collections.share.title')} className={HEADER_CIRCLE}>
            <Share2 size={15} strokeWidth={2.2} />
          </button>
        )}
      </div>

      {/* List switcher dropdown (in flow, like the design). In map view it is a
          flex item of a viewport-high column, so it has to cap itself and give
          way rather than push its last entries under the dock (#2104). */}
      {drop && !split && (
        <div className="-mt-[6px] mb-3 max-h-[50dvh] min-h-0 overflow-y-auto rounded-2xl border border-[color:var(--m-rowbr)] bg-m-sheetop p-[6px] shadow-[0_16px_40px_-20px_rgba(0,0,0,.4)]">
          {listNav}
        </div>
      )}

      <MCollInvites invites={c.orderedInvites} onAccept={c.handleAcceptInvite} onDecline={c.handleDeclineInvite} t={t} />

      {c.isLibrary ? (
        // Every place of the trips and lists (PLC-07); it needs no list of one's own.
        <div className={c.view === 'map' ? 'flex min-h-0 flex-1 flex-col' : undefined}>
          <MPlacesLibrary categories={c.categories} language={c.language} dark={c.dark} view={c.view} onView={c.setView} navigate={(to, options) => void c.navigate(to, options)} t={t} />
        </div>
      ) : c.loading && c.collections.length === 0 ? (
        <MSkeleton variant="rows" count={5} className="pt-2" />
      ) : noLists ? (
        <div className="mt-6">
          {/* The dock's "+" starts the first list (see the ?create= handoff above). */}
          <EmptyNote scene="collections" title={t('collections.empty.firstTitle')} />
        </div>
      ) : (
        <>
          <MCollToolbar
            view={c.view} onView={c.setView} search={c.search} searchLabel={t('collections.search')} onSearch={c.setSearch}
            filtersOpen={filtersOpen} filterCount={savedListFilterCount(c)} t={t}
            onOpenFilters={c.selectMode ? undefined : () => setFiltersOpen(true)}
          />
          <MCollSavedFilters
            key={String(c.activeId)} c={c} open={filtersOpen} onClose={() => setFiltersOpen(false)}
            canManageLabels={canManageLabels} showSelect={c.view === 'list' && showSelect}
          />

          {/* Selecting: what is picked and the way out on one line, the actions as icons on
              the next, so nothing scrolls sideways or hides the way back. */}
          {c.view === 'list' && c.selectMode && (
            <div className="mt-2">
              <div className="flex items-center gap-2">
                <button type="button" onClick={c.handleSelectAll}
                  className="flex min-h-10 items-center gap-1.5 rounded-full border border-m-rowbr bg-m-sheetop px-3 py-2 text-start text-caption font-semibold text-m-ink">
                  <CheckCheck size={13} strokeWidth={2.2} />
                  {c.allVisibleSelected ? t('collections.deselectAll') : t('collections.selectAll')}
                </button>
                <span className="min-w-0 flex-1 truncate text-center font-geist text-[0.6875rem] font-bold text-m-muted">
                  {t('collections.selectedCount', { count: c.selectedIds.length })}
                </span>
                <button type="button" onClick={() => c.setSelectMode(false)} className="flex-none rounded-full bg-m-act px-[14px] py-2 text-caption font-semibold text-m-actfg">
                  {t('packing.editDone')}
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-[6px]">
                {canManageLabels && (
                  <SelectionAction label={t('collections.labels.assign')} onClick={() => c.setLabelPickerOpen(true)} disabled={none}>
                    <Tags size={16} strokeWidth={2} />
                  </SelectionAction>
                )}
                <SelectionAction label={t('collections.copyToTrip')} onClick={c.openCopyForSelection} disabled={none}>
                  <Copy size={16} strokeWidth={2} />
                </SelectionAction>
                {c.canDelete && (
                  <SelectionAction label={t('collections.moveToList')} onClick={() => c.setListPickerMode('move')} disabled={none}>
                    <FolderInput size={16} strokeWidth={2} />
                  </SelectionAction>
                )}
                <SelectionAction label={t('collections.duplicateToList')} onClick={() => c.setListPickerMode('copy')} disabled={none}>
                  <CopyPlus size={16} strokeWidth={2} />
                </SelectionAction>
                {c.canDelete && (
                  <SelectionAction label={t('common.delete')} onClick={c.handleDeleteSelected} disabled={none} danger>
                    <Trash2 size={16} strokeWidth={2} />
                  </SelectionAction>
                )}
              </div>
            </div>
          )}

          {/* List view */}
          {/* The whole tours the list keeps (LIB-03) open it, as rows like its places. */}
          {c.view === 'list' && <MCollTours search={c.search} />}
          {c.view === 'list' && (
            c.placesLoading && !hasPlaces ? (
              <MSkeleton variant="rows" count={5} className="pt-2" />
            ) : !hasPlaces ? (
              <EmptyNote scene="collections" title={t('collections.empty.title')} />
            ) : c.visiblePlaces.length === 0 ? (
              <EmptyNote icon={<Search size={19} strokeWidth={1.8} />} title={t('collections.empty.noMatchTitle')} />
            ) : (
              // Two columns of rows where the page has the room for them.
              <>
              {c.reorderBlocked && (
                <p className="mt-2 flex items-center gap-1.5 px-1 text-caption text-m-muted">
                  <Info size={13} className="flex-none" /> {t('collections.reorderBlocked')}
                </p>
              )}
              <div
                className="wide:grid wide:grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] wide:gap-x-3"
                data-touch-drag={reorder.enabled ? '' : undefined}
              >
                {c.visiblePlaces.map(p => (
                  <MCollPlaceRow
                    key={p.id}
                    place={p}
                    selectMode={c.selectMode}
                    selected={c.selectedIds.includes(p.id)}
                    canEdit={c.canEdit}
                    onOpen={c.setSelectedPlaceId}
                    onToggleSelect={c.toggleSelect}
                    onSetStatus={(id: number, status: CollectionStatus) => c.handleStatusChange(id, status)}
                    tags={(p.label_ids ?? []).flatMap(id => c.labels.filter(l => l.id === id)).map(l => ({ name: l.name, color: l.color ?? null }))}
                    reorder={reorder.enabled ? {
                      handle: reorder.handleProps(p.id),
                      row: reorder.rowProps(p.id),
                      dropSide: reorder.dropSide(p.id),
                      dragging: reorder.dragId === p.id,
                    } : undefined}
                    t={t}
                  />
                ))}
              </div>
              </>
            )
          )}

          {/* Map view — the real map stack with marker clustering */}
          {c.view === 'map' && (
            c.mappable.length === 0 ? (
              <EmptyNote icon={<MapIcon size={19} strokeWidth={1.8} />}
                title={t(c.visiblePlaces.length ? 'planner.noGeoPlaces' : 'collections.empty.noMatchTitle')} />
            ) : (
              <div className="relative mt-2 min-h-0 flex-1 overflow-hidden rounded-2xl border border-[color:var(--m-rowbr)]">
                <CollectionMap
                  places={c.mappable}
                  selectedPlaceId={c.selectedPlaceId}
                  onOpenPlace={c.setSelectedPlaceId}
                  onDeselect={() => c.setSelectedPlaceId(null)}
                  dark={c.dark}
                />
              </div>
            )
          )}
        </>
      )}

      </div>

      {/* Sheets */}
      <MCollPlaceSheet
        place={c.selectedPlace}
        canEdit={c.canEdit}
        canDelete={c.canDelete}
        categories={c.categories}
        labels={c.labels}
        onClose={c.handleCloseDetail}
        onSetStatus={c.handleDetailStatus}
        onSave={patch => c.updatePlace(c.selectedPlace!.id, patch)}
        onUploadImage={file => c.uploadPlaceImage(c.selectedPlace!.id, file)}
        onCopyToTrip={c.openCopyForSelectedPlace}
        onRemove={c.handleDetailRemove}
        onRate={r => c.handleRatePlace(c.selectedPlace!.id, r)}
        onPlaceChanged={c.handlePlaceChanged}
        t={t}
      />

      <MCollAddSheet
        open={c.showAddPlace}
        collectionId={canAddPlace ? (c.activeId as number) : null}
        collectionName={canAddPlace ? (c.activeCollection?.name ?? '') : ''}
        lists={c.ownedLists}
        categories={c.categories}
        onClose={() => c.setShowAddPlace(false)}
        onAdded={c.handlePlaceAdded}
        t={t}
      />

      <MCollShareSheet
        open={c.showShare && c.canShare}
        collectionId={typeof c.activeId === 'number' ? c.activeId : null}
        collectionName={c.activeCollection?.name ?? ''}
        isOwner={c.isOwner}
        members={c.members}
        onClose={() => c.setShowShare(false)}
        onAfterLeave={c.handleAfterLeave}
        t={t}
      />

      <MCollEditSheet
        target={c.editorTarget}
        onClose={() => c.setEditorTarget(null)}
        onCreated={c.handleEditorCreated}
        onRequestDelete={c.setConfirmDeleteList}
        t={t}
      />

      <MCollLabelsSheet
        open={c.showLabelManager || c.labelPickerOpen}
        mode={c.labelPickerOpen ? 'assign' : 'manage'}
        labels={c.labelOptions}
        selectedCount={c.selectedIds.length}
        onCreate={c.handleCreateLabel}
        onUpdate={c.handleUpdateLabel}
        onDelete={c.handleDeleteLabel}
        onAssign={c.handleBulkAssignLabels}
        onSwitchToManage={() => { c.setLabelPickerOpen(false); c.setShowLabelManager(true) }}
        onClose={() => { c.setShowLabelManager(false); c.setLabelPickerOpen(false) }}
        t={t}
      />

      <MCollTripPickerSheet
        open={c.copyIds != null}
        count={c.copyIds?.length ?? 0}
        onCopy={c.handleCopyToTrip}
        carryOptions={c.copyCarryOptions}
        onClose={c.closeCopy}
        t={t}
      />

      <MCollListPickerSheet
        mode={c.listPickerMode}
        lists={c.writableLists.filter(l => l.id !== c.activeId)}
        count={c.selectedIds.length}
        onPick={id => (c.listPickerMode === 'move' ? c.handleMoveToList(id) : c.handleDuplicateToList(id))}
        onClose={() => c.setListPickerMode(null)}
        t={t}
      />

      <MConfirmSheet
        open={c.confirmRemove != null}
        onClose={c.closeConfirmRemove}
        onConfirm={() => void c.handleConfirmRemove()}
        title={t('common.delete')}
        message={c.confirmRemove?.lists.join(', ')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
      />

      {/* Delete-list confirm */}
      <MConfirmSheet
        open={c.confirmDeleteList != null}
        onClose={() => c.setConfirmDeleteList(null)}
        title={t('collections.deleteList')}
        message={t('collections.deleteListConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={c.handleDeleteList}
      />
    </div>
  )
}

/** One action on the picked places: an icon, named by its label, as wide as its share of the row. */
function SelectionAction({ label, onClick, disabled, danger = false, children }: {
  label: string
  onClick: () => void
  disabled: boolean
  danger?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`flex h-10 min-w-0 flex-1 items-center justify-center rounded-full border border-[color:var(--m-rowbr)] bg-m-sheetop disabled:opacity-40 ${danger ? 'text-[color:var(--m-st-danger)]' : 'text-m-ink'}`}
    >
      {children}
    </button>
  )
}
