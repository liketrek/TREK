import { useState } from 'react'
import { Bookmark, Calendar, ChevronLeft, ChevronRight, Eye, Pencil, Trash2, MapPin } from 'lucide-react'
import MIconBtn from '../../../components/MIconBtn'
import MSheet from '../../../components/MSheet'
import type { MTripSheetsProps } from '../MTripShell'
import { useTranslation } from '../../../../i18n'
import { useAddonStore } from '../../../../store/addonStore'
import { useSaveToCollectionStore } from '../../../../store/saveToCollectionStore'
import { placeToSaveTarget } from '../../../../components/Collections/saveTarget'
import { useTourDayAssignment } from '../../../../components/Tours/useTourDayAssignment'
import { stageKeysOfTour } from '../../../../components/Tours/stages/stageSpread'
import { INNER_CLS, TileHeader } from './MTripSheetUi'

interface BrowseActionsPayload {
  placeId?: number
  /** True opens the day picker directly from quick-add. */
  dayPicker?: boolean
}

/**
 * Places-pool context menu ('bract', payload { placeId, dayPicker? }): view
 * details, edit, save to collection, assign to a day (full day list) and delete.
 */
export default function MBrowseActionsSheet({ planner, shell }: MTripSheetsProps) {
  const { t, locale } = useTranslation()
  const open = shell.sheet?.id === 'bract'
  const payload = (shell.sheet?.payload ?? {}) as BrowseActionsPayload
  const livePlace = open ? planner.places.find(p => p.id === payload.placeId) ?? null : null
  const directEntry = Boolean(payload.dayPicker)

  const canEditPlaces = planner.can('place_edit', planner.trip)
  const canEditDays = planner.can('day_edit', planner.trip)
  const collectionsEnabled = useAddonStore(s => s.isEnabled('collections'))
  const openSavePicker = useSaveToCollectionStore(s => s.open)

  // Hold the place and current screen during the sheet's exit animation.
  const [view, setView] = useState({ livePlace, place: livePlace, direct: directEntry, showDays: false })
  if (livePlace !== view.livePlace || (livePlace && directEntry !== view.direct)) {
    setView({
      livePlace,
      place: livePlace ?? view.place,
      direct: livePlace ? directEntry : view.direct,
      showDays: livePlace && livePlace.id !== view.livePlace?.id ? false : view.showDays,
    })
  }
  const place = view.place
  const setShowDayPicker = (showDays: boolean) => setView(current => ({ ...current, showDays }))
  // A tour goes onto a day by the rules every tour list shares (PR1-18); a place keeps its own way.
  const dayAssignment = useTourDayAssignment({ canAssign: canEditDays, onAssignToDay: planner.handleAssignToDay })

  if (!place) {
    return <MSheet open={false} onClose={shell.closeSheet} variant="card" material="glass" />
  }
  const isTourPlace = planner.isTourPlace(place.id)

  const viewDetails = () => {
    shell.closeSheet()
    planner.handlePlaceClick(place.id)
  }

  const editPlace = () => {
    shell.closeSheet()
    planner.openPlaceEditor(place)
  }

  const saveToCollection = () => {
    shell.closeSheet()
    openSavePicker(placeToSaveTarget(place))
  }

  // A multi-day tour can still go from a day that holds it, as stages (MDT-02); the plan asks which way.
  const staged = stageKeysOfTour(planner.tours.find(tour => tour.place_id === place.id)).length > 1
  const tourUnavailableOnDay = (dayId: number) =>
    isTourPlace && !dayAssignment.isAvailable(place.id, dayId, staged ? 'stages' : 'whole')

  const assignToDay = async (dayId: number) => {
    const assigned = isTourPlace
      ? await dayAssignment.assign(place.id, dayId, staged ? 'ask' : undefined)
      : await planner.handleAssignToDay(place.id, dayId)
    if (assigned !== false) shell.closeSheet()
  }

  const deletePlace = () => {
    shell.closeSheet()
    planner.handleDeletePlace(place.id)
  }

  const canAssignDay = canEditDays && planner.days.length > 0
  const directPicker = view.direct
  const daysOpen = canAssignDay && (directPicker || view.showDays)
  const title = daysOpen ? t('places.assignToDay') : place.name
  const rowCls = 'flex min-h-11 w-full items-center gap-3 px-3 py-2 text-start text-body font-medium'

  return (
    <MSheet open={open && !!livePlace} onClose={shell.closeSheet} variant="card" material="glass" ariaLabel={title}>
      <div className="flex flex-none items-center gap-3 px-4 pt-4">
        {daysOpen && !directPicker && (
          <MIconBtn ariaLabel={t('common.back')} onClick={() => setShowDayPicker(false)} variant="neutral" size={40}>
            <ChevronLeft size={18} className="rtl:rotate-180" />
          </MIconBtn>
        )}
        <div className="min-w-0 flex-1">
          <TileHeader
            icon={daysOpen
              ? directPicker && <Calendar size={19} aria-hidden />
              : <MapPin size={19} aria-hidden />}
            title={<span className="truncate">{title}</span>}
            sub={daysOpen ? place.name : place.address || place.description || undefined}
            onClose={shell.closeSheet}
            closeLabel={t('common.close')}
          />
        </div>
      </div>

      <div className="m-scroll-fade mt-2 min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
        <div className={`divide-y divide-[color:var(--m-rowbr)] overflow-hidden rounded-[18px] ${INNER_CLS}`}>
        {daysOpen ? planner.days.map((day, index) => {
          const number = t('planner.dayN', { n: day.day_number || index + 1 })
          return (
            <button
              key={day.id}
              type="button"
              disabled={tourUnavailableOnDay(day.id)}
              onClick={() => { void assignToDay(day.id) }}
              className={`${rowCls} disabled:opacity-40`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{day.title || number}</span>
                {day.title && day.title !== number && <span className="block truncate text-caption text-m-muted">{number}</span>}
              </span>
              {day.date && (
                <span className="flex-none text-caption text-m-muted">
                  {new Date(`${day.date.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, {
                    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
                  })}
                </span>
              )}
            </button>
          )
        }) : <>
        <button type="button" onClick={viewDetails} className={rowCls}>
          <Eye size={16} strokeWidth={2} className="flex-none text-m-muted" />
          {t('mobileTrip.viewDetails')}
        </button>
        {canEditPlaces && !isTourPlace && (
          <button type="button" onClick={editPlace} className={rowCls}>
            <Pencil size={16} strokeWidth={2} className="flex-none text-m-muted" />
            {t('common.edit')}
          </button>
        )}
        {collectionsEnabled && !isTourPlace && (
          <button type="button" onClick={saveToCollection} className={rowCls}>
            <Bookmark size={16} strokeWidth={2} className="flex-none text-m-muted" />
            {t('inspector.saveToCollection')}
          </button>
        )}
        {canAssignDay && (
            <button type="button" onClick={() => setShowDayPicker(true)} className={rowCls}>
              <Calendar size={16} strokeWidth={2} className="flex-none text-m-muted" />
              <span className="flex-1">{t('places.assignToDay')}</span>
              <ChevronRight size={16} aria-hidden className="flex-none text-m-muted rtl:rotate-180" />
            </button>
        )}
        {canEditPlaces && !isTourPlace && (
          <button type="button" onClick={deletePlace} className={`${rowCls} text-[color:var(--m-st-danger)]`}>
            <Trash2 size={16} strokeWidth={2} className="flex-none" />
            {t('common.delete')}
          </button>
        )}
        </>}
        </div>
      </div>
    </MSheet>
  )
}
