import { ReactNode } from 'react'
import { Check, MapPin, Search, SlidersHorizontal, Star, Tag as TagIcon } from 'lucide-react'
import MChip from '../../../components/MChip'
import { DETAIL_SECTION_TITLE } from '../sheets/MTripSheetUi'
import { useTripStore } from '../../../../store/tripStore'
import { getCategoryIcon } from '../../../../components/shared/categoryIcons'
import { RATING_FLOORS, UNCATEGORIZED, tagFilterKey } from '../../../../utils/placesFilter'
import { useTranslation } from '../../../../i18n'
import { usePlacesCategoryFilter, usePlacesFilterTags } from '../../../../components/Planner/usePlacesPool'
import type { Category, Place } from '../../../../types'

/**
 * The phone's places filter controls, shared by the places browser's filter sheet
 * and the map's filter sheet. Both read and write the trip store, so whichever one
 * the user touches, the list and the map markers follow (#1541).
 */

/** 17px (panel) / 19px (row) square checkbox in the demo's act-fill style. */
export function SquareCheck({ checked, big = false }: { checked: boolean; big?: boolean }) {
  return (
    <span
      className={`flex flex-none items-center justify-center border-[1.5px] ${
        big ? 'h-[19px] w-[19px] rounded-[6px]' : 'h-[17px] w-[17px] rounded-[5px]'
      } ${checked ? 'border-[color:var(--m-act)] bg-m-act text-m-actfg' : 'border-[color:var(--m-trackoff)] text-transparent'}`}
    >
      <Check size={big ? 12 : 11} strokeWidth={3} />
    </span>
  )
}

function CategoryFilterRow({ checked, onToggle, label, children }: {
  checked: boolean
  onToggle: () => void
  label: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      role="checkbox"
      aria-checked={checked}
      className="flex min-h-[44px] w-full items-center gap-[10px] border-b border-[color:var(--m-rowbr)] px-[13px] py-[10px] text-start last:border-b-0"
    >
      <SquareCheck checked={checked} />
      {children}
      <span className="min-w-0 flex-1 truncate text-[0.78125rem] font-medium text-m-ink">{label}</span>
    </button>
  )
}

/**
 * The trip's categories as a multi-select, plus "no category" while a place has
 * none, and after them the tags, which filter through the same set.
 */
export function MCategoryFilterList({ categories, places }: { categories: Category[]; places: Place[] }) {
  const { t } = useTranslation()
  const { categoryFilters, toggleCategoryFilter: toggle } = usePlacesCategoryFilter()
  const tags = usePlacesFilterTags(places)
  return (
    <>
      {categories.map(c => {
        const CatIcon = getCategoryIcon(c.icon)
        return (
          <CategoryFilterRow
            key={c.id}
            checked={categoryFilters.has(String(c.id))}
            onToggle={() => toggle(String(c.id))}
            label={c.name}
          >
            <CatIcon size={14} strokeWidth={2} className="flex-none" style={{ color: c.color || 'var(--m-muted)' }} />
          </CategoryFilterRow>
        )
      })}
      {places.some(p => p.category_id == null) && (
        <CategoryFilterRow
          checked={categoryFilters.has(UNCATEGORIZED)}
          onToggle={() => toggle(UNCATEGORIZED)}
          label={t('places.noCategory')}
        >
          <MapPin size={14} strokeWidth={2} className="flex-none text-m-faint" />
        </CategoryFilterRow>
      )}
      {tags.map(tag => (
        <CategoryFilterRow
          key={tagFilterKey(tag.id)}
          checked={categoryFilters.has(tagFilterKey(tag.id))}
          onToggle={() => toggle(tagFilterKey(tag.id))}
          label={tag.name}
        >
          <TagIcon size={14} strokeWidth={2} className="flex-none text-m-faint" style={{ color: tag.color }} />
        </CategoryFilterRow>
      ))}
    </>
  )
}

/**
 * A minimum of stars, the same floors as the desktop list and the collections bar
 * (#1435). `onPick` runs after a floor is chosen: the places browser drops its
 * selection then, as it does for a new pool.
 */
export function MRatingFloorChips({ onPick }: { onPick?: () => void } = {}) {
  const { t } = useTranslation()
  const ratingFilter = useTripStore(s => s.placesRatingFilter)
  const setRatingFilter = useTripStore(s => s.setPlacesRatingFilter)
  return (
    <div role="group" aria-label={t('places.filterByRating')} className="flex flex-wrap gap-[6px]">
      {RATING_FLOORS.map(floor => (
        <MChip key={String(floor)} size="tap" pressable active={ratingFilter === floor} onClick={() => { setRatingFilter(floor); onPick?.() }}>
          {floor === 'all' ? t('common.all') : (
            <>
              <Star size={12} strokeWidth={2.2} fill="currentColor" className="flex-none" />
              {`${floor}+`}
            </>
          )}
        </MChip>
      ))}
    </div>
  )
}

export function MPlacesAdvancedFilters({ categories, places, onRatingPick }: {
  categories: Category[]
  places: Place[]
  onRatingPick?: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <section>
        <h3 className={`mb-2 ${DETAIL_SECTION_TITLE}`}>{t('places.filterByRating')}</h3>
        <MRatingFloorChips onPick={onRatingPick} />
      </section>
      <div className="overflow-hidden rounded-[14px] bg-m-ic empty:hidden">
        <MCategoryFilterList categories={categories} places={places} />
      </div>
    </>
  )
}

export function MPlacesSearch({ value, label, filterLabel, filterCount, filterOpen, onChange, onOpenFilters }: {
  value: string
  label: string
  filterLabel: string
  filterCount: number
  filterOpen: boolean
  onChange: (value: string) => void
  onOpenFilters: () => void
}) {
  return (
    <div role="search" className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-full bg-m-sheetop ps-3 pe-0.5 has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-m-act">
      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-m-muted">
        <Search size={16} aria-hidden className="shrink-0" />
        <input
          type="search"
          value={value}
          onChange={event => onChange(event.target.value)}
          enterKeyHint="search"
          aria-label={label}
          placeholder={label}
          className="min-w-0 flex-1 bg-transparent py-2 text-body text-m-ink outline-none placeholder:text-m-faint"
        />
      </label>
      <button
        type="button"
        onClick={onOpenFilters}
        aria-haspopup="dialog"
        aria-expanded={filterOpen}
        aria-label={filterLabel}
        className={`m-round-control relative grid size-10 shrink-0 place-items-center rounded-full ${filterCount > 0 ? 'bg-m-act text-m-actfg' : 'bg-m-ic text-m-muted'}`}
      >
        <SlidersHorizontal size={16} strokeWidth={2} aria-hidden />
        {filterCount > 0 && (
          <span className="absolute end-0 top-0 grid min-h-4 min-w-4 place-items-center rounded-full bg-m-actfg px-1 text-caption font-semibold leading-none text-m-act">
            {filterCount}
          </span>
        )}
      </button>
    </div>
  )
}
