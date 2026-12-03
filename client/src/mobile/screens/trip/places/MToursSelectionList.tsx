import { createElement, useState, type ReactNode } from 'react'
import { Mountain, Plus, Search, SlidersHorizontal } from 'lucide-react'
import type { TourListItem } from '@trek/shared'
import { hikeSourceBadgeLabel, ORIGIN_LABEL_KEY, tourSource } from '../../../../components/Tours/tourPresentation'
import { tourDayRowIcon } from '../../../../components/Tours/tourDayRowIcon'
import { useTourDays } from '../../../../components/Tours/tourDays'
import { resolveTrackColor } from '../../../../components/Map/trackColors'
import type { TourListFilters } from '../../../../components/Tours/useTourListFilters'
import MSheet from '../../../components/MSheet'
import TourDayRowFacts from '../../../../components/Tours/TourDayRowFacts'
import { TourCautionBadge } from '../../../../components/Tours/tourParts'
import MPlanOnDesktopBadge from '../../../components/MPlanOnDesktopBadge'
import type { TripPlanner, MTripShellApi } from '../MTripShell'
import { useTourPermissions, type TourPermissionProps } from '../../../../components/Tours/useTourPermissions'
import { DETAIL_SECTION_TITLE, TileHeader } from '../sheets/MTripSheetUi'
import { MPlacesSearch } from './MPlacesFilterControls'

interface MToursSelectionListProps extends TourPermissionProps {
  planner: TripPlanner
  shell: MTripShellApi
  filters: TourListFilters
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'places.all' },
  { value: 'unplanned', label: 'places.unplanned' },
  { value: 'planned', label: 'places.planned' },
] as const

/** One value of a dimension as a chip of the row; tapping a chosen one clears it. */
function FacetChip({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-10 items-center gap-1.5 rounded-full px-3 py-1 text-start text-caption font-semibold ${
        active ? 'bg-m-act text-m-actfg' : 'bg-[color:var(--m-ic)] text-m-ink'
      }`}
    >
      {label}
      <span className="font-geist text-caption opacity-60">{count}</span>
    </button>
  )
}

function FacetGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h3 className={`mb-2 ${DETAIL_SECTION_TITLE}`}>{label}</h3>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  )
}

/**
 * The tour's tile, the size of a place's avatar: its grade where it has one,
 * its type otherwise, and a small mark under it when it came in from outside.
 */
function TourTile({ tour, t }: { tour: TourListItem; t: TripPlanner['t'] }) {
  const level = tour.max_hiking_difficulty
  const source = tourSource(tour)
  const label = level != null ? t(`tours.planner.difficulty.t${level}`) : t(`tourTypes.${tour.tour_type}`)
  return (
    <span className="relative flex-none">
      <span
        role="img"
        aria-label={label}
        className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-[color:var(--m-avbr)] bg-[color:var(--m-ic)] font-geist text-[length:calc(12px*var(--fs-scale-body,1))] font-bold tabular-nums text-m-ink"
      >
        {level != null
          ? `T${level}`
          : createElement(tourDayRowIcon(tour.tour_type), { size: 16, strokeWidth: 1.9, 'aria-hidden': true })}
      </span>
      {source !== 'trek' && (
        <span
          aria-label={hikeSourceBadgeLabel(tour, t)}
          className="absolute inset-x-0 -bottom-1 mx-auto w-fit rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-sheetop)] px-[4px] font-geist text-[length:calc(7px*var(--fs-scale-caption,1))] font-bold normal-case leading-[11px] tracking-[.02em] text-m-muted"
        >
          {t(`tours.badgeShort.${source}`)}
        </span>
      )}
    </span>
  )
}

/** A tour as a row of the browser, laid out like a place: tap opens it, the right side is its day. */
function TourRow({ tour, planner, shell, canAssign }: {
  tour: TourListItem
  planner: TripPlanner
  shell: MTripShellApi
  canAssign: boolean
}) {
  const { t } = planner
  const tourDays = useTourDays(tour.place_id, planner.days)
  const place = planner.places.find(p => p.id === tour.place_id)
  const selected = planner.selectedPlaceId === tour.place_id
  return (
    <div
      data-testid="mobile-tour-row"
      className={`flex min-h-[60px] items-center gap-2.5 px-3 py-2.5 ${selected ? 'bg-m-ic' : ''}`}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => planner.handlePlaceClick(tour.place_id)}
        className="flex min-w-0 flex-1 items-center gap-[11px] text-start"
      >
        <TourTile tour={tour} t={t} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-[6px]">
            {place?.route_geometry && (
              // The line's colour on the map: on the phone the row is the only thing tying the two together.
              <span aria-hidden="true" className="h-[3px] w-[14px] flex-none rounded-full" style={{ background: resolveTrackColor(place) }} />
            )}
            <span className="truncate text-[length:calc(13px*var(--fs-scale-body,1))] font-semibold text-m-ink">{tour.name}</span>
          </span>
          <span data-testid="mobile-tour-metrics" className="mt-[3px] flex min-w-0 items-center gap-1">
            <TourCautionBadge tour={tour} />
            <span className="min-w-0 flex-1"><TourDayRowFacts tour={tour} mobile /></span>
          </span>
        </span>
      </button>
      {tourDays.length > 0 ? (
        <span className="flex-none whitespace-nowrap rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] px-[9px] py-1 font-geist text-[length:calc(9.5px*var(--fs-scale-caption,1))] font-bold uppercase tracking-[.05em] text-m-muted">
          {t('planner.dayN', { n: tourDays[0].index + 1 })}
          {tourDays.length > 1 && ` +${tourDays.length - 1}`}
        </span>
      ) : canAssign && (
        <button
          type="button"
          onClick={() => shell.openSheet('bract', { placeId: tour.place_id, dayPicker: true })}
          aria-label={t('tours.addToDay')}
          className="m-round-control grid size-11 shrink-0 place-items-center rounded-full bg-m-ic text-m-ink"
        >
          <Plus size={14} strokeWidth={2.2} />
        </button>
      )}
    </div>
  )
}

/**
 * Tours mode of the mobile places browser: the trip's tours in the same rows
 * as its places, to open and to put on a day. Tours are planned on a bigger
 * screen, which the badge under the list says once; the phone never creates or
 * imports one.
 *
 * "Add to day" reuses the 'bract' place-actions sheet's day picker, the same
 * one an unplanned place's plus opens: a tour is a Place under the hood.
 */
export default function MToursSelectionList({ planner, shell, filters, canAssign: assignPermission }: MToursSelectionListProps) {
  const { canAssign } = useTourPermissions({ tripId: planner.tripId, canAssign: assignPermission })
  const { t } = planner
  const { facets, selection } = filters
  const [query, setQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const search = query.trim().toLowerCase()
  const filtered = search ? filters.filtered.filter(tour => tour.name.toLowerCase().includes(search)) : filters.filtered
  const showLabel = t('places.filters')
  const filterCount = filters.activeFacets + Number(filters.status !== 'all')

  if (planner.tours.length === 0) {
    return (
      <div className="mx-auto mt-4 flex max-w-lg flex-col items-center rounded-2xl bg-m-sheetop px-5 py-8 text-center">
        <span className="mb-3 grid size-11 place-items-center rounded-full bg-m-ic text-m-muted"><Mountain size={20} aria-hidden /></span>
        <h2 className={DETAIL_SECTION_TITLE}>{t('tours.empty.title')}</h2>
        <p className="mt-1.5 max-w-[30ch] text-caption leading-snug text-m-muted">{t('mobileTrip.toursEmptyBody')}</p>
        <MPlanOnDesktopBadge className="mt-4 w-full max-w-[28ch] border-t border-m-rowbr pt-3" />
      </div>
    )
  }

  return (
    <>
      <MPlacesSearch value={query} label={t('tours.library.search')} filterLabel={showLabel}
        filterCount={filterCount} filterOpen={filterOpen} onChange={setQuery} onOpenFilters={() => setFilterOpen(true)} />
      {filtered.length === 0 ? (
        <div className="mx-auto mt-3 flex max-w-lg flex-col items-center rounded-2xl bg-m-sheetop px-5 py-7 text-center">
          <span className="mb-3 grid size-11 place-items-center rounded-full bg-m-ic text-m-muted"><Search size={20} aria-hidden /></span>
          <p role="status" className={DETAIL_SECTION_TITLE}>{t('tours.filter.empty')}</p>
          <button type="button" onClick={() => { filters.reset(); setQuery('') }} className="mt-3 min-h-11 rounded-full bg-m-ic px-4 text-caption font-semibold">
            {t('tours.filter.reset')}
          </button>
        </div>
      ) : (
        <>
          <span className="sr-only" aria-live="polite">{t('mobileTrip.toursCount', { count: filtered.length })}</span>
          <div className="mt-3 divide-y divide-m-rowbr overflow-hidden rounded-2xl bg-m-sheetop">
            {filtered.map(tour => <TourRow key={tour.place_id} tour={tour} planner={planner} shell={shell} canAssign={canAssign} />)}
          </div>
        </>
      )}
      <div className="mt-5 flex justify-center">
        <MPlanOnDesktopBadge />
      </div>
      <MSheet open={filterOpen} onClose={() => setFilterOpen(false)} variant="card" material="glass" ariaLabel={showLabel}>
        <div className="flex-none px-4 pt-4">
          <TileHeader icon={<SlidersHorizontal size={19} aria-hidden />} title={showLabel}
            closeLabel={t('common.close')} onClose={() => setFilterOpen(false)} />
        </div>
        <div className="m-scroll-fade mt-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4 pt-2">
          <FacetGroup label={t('tours.filter.status')}>
            {STATUS_OPTIONS.map(({ value, label }) => (
              <FacetChip key={value} active={filters.status === value} label={t(label)} count={filters.statusCounts[value]} onClick={() => filters.setStatus(value)} />
            ))}
          </FacetGroup>
          {facets.origin.length > 0 && (
            <FacetGroup label={t('tours.filter.source')}>
              {facets.origin.map(option => (
                <FacetChip key={option.value} active={selection.origin === option.value} label={t(ORIGIN_LABEL_KEY[option.value])}
                  count={option.count} onClick={() => filters.select('origin', option.value)} />
              ))}
            </FacetGroup>
          )}
          {facets.grade.length > 0 && (
            <FacetGroup label={t('tours.filter.grade')}>
              {facets.grade.map(option => (
                <FacetChip key={option.value} active={selection.grade === option.value} label={`T${option.value}`}
                  count={option.count} onClick={() => filters.select('grade', option.value)} />
              ))}
            </FacetGroup>
          )}
          {facets.type.length > 0 && (
            <FacetGroup label={t('tours.filter.type')}>
              {facets.type.map(option => (
                <FacetChip key={option.value} active={selection.type === option.value} label={t(`tourTypes.${option.value}`)}
                  count={option.count} onClick={() => filters.select('type', option.value)} />
              ))}
            </FacetGroup>
          )}
        </div>
        {filterCount > 0 && (
          <div className="flex justify-end border-t border-m-rowbr px-4 py-3">
            <button type="button" onClick={filters.reset} className="min-h-11 rounded-full bg-m-ic px-4 text-caption font-semibold">
              {t('tours.filter.reset')}
            </button>
          </div>
        )}
      </MSheet>
    </>
  )
}
