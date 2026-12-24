import React from 'react'
import { Layers, Tag, CheckSquare, Star, Plus, ArrowDownUp, DownloadCloud } from 'lucide-react'
import type { StatusFilter, CollectionSortMode } from '../../store/collectionStore'
import type { TranslationFn } from '../../types'
import { getCategoryIcon } from '../shared/categoryIcons'
import { Tooltip } from '../shared/Tooltip'
import { STATUS_META, STATUS_ORDER } from '../../pages/collections/collectionsModel'
import type { CategoryOption, LabelOption } from '../../pages/collections/collectionsModel'
import CollectionLabelFilter from './CollectionLabelFilter'
import FilterDropdown, { type FilterOption as Opt } from './FilterDropdown'

interface CollectionFilterBarProps {
  statusFilter: StatusFilter
  counts: Record<StatusFilter, number>
  categoryFilter: number | 'all'
  categoryOptions: CategoryOption[]
  ratingFilter: number | 'all'
  sortMode: CollectionSortMode
  onStatusFilter: (f: StatusFilter) => void
  onCategoryFilter: (f: number | 'all') => void
  onRatingFilter: (f: number | 'all') => void
  onSortMode: (m: CollectionSortMode) => void
  // Add a place to the current list — leads the row when the list is editable.
  canAddPlace: boolean
  onAddPlace: () => void
  // Per-collection labels (hidden on the "All saved" union).
  showLabels: boolean
  labelOptions: LabelOption[]
  labelFilter: number[]
  onLabelFilter: (ids: number[]) => void
  canManageLabels: boolean
  onManageLabels: () => void
  showSelect: boolean
  selectMode: boolean
  onToggleSelect: () => void
  /** Bulk import from a trip — only on a real list, never the "All saved" union,
   *  which has no single destination to import into. */
  canImport: boolean
  onImport: () => void
  t: TranslationFn
}

/**
 * Filter row above the places — a status dropdown (All / Idea / Want / Visited
 * with counts) and, when the list has categorised places, a category dropdown.
 * Custom compact dropdowns so they barely take any space.
 */
export default function CollectionFilterBar({
  statusFilter, counts, categoryFilter, categoryOptions, ratingFilter, sortMode,
  onStatusFilter, onCategoryFilter, onRatingFilter, onSortMode,
  canAddPlace, onAddPlace,
  showLabels, labelOptions, labelFilter, onLabelFilter, canManageLabels, onManageLabels,
  showSelect, selectMode, onToggleSelect, canImport, onImport, t,
}: CollectionFilterBarProps): React.ReactElement {
  const statusOpts: Opt[] = [
    { key: 'all', label: t('common.all'), count: counts.all },
    ...STATUS_ORDER.map(s => {
      const Icon = STATUS_META[s].icon
      return { key: s, label: t(STATUS_META[s].labelKey), icon: <Icon size={13} style={{ color: STATUS_META[s].color }} />, count: counts[s] }
    }),
  ]

  const catTotal = categoryOptions.reduce((n, c) => n + c.count, 0)
  const catOpts: Opt[] = [
    { key: 'all', label: t('common.all'), count: catTotal },
    ...categoryOptions.map(c => {
      const Icon = getCategoryIcon(c.icon ?? undefined)
      return { key: c.id, label: c.name, icon: <Icon size={13} style={{ color: c.color ?? undefined }} />, count: c.count }
    }),
  ]

  // Minimum-average-rating filter (#1435): All, then ≥5…≥1 stars.
  const ratingOpts: Opt[] = [
    { key: 'all', label: t('common.all') },
    ...[5, 4, 3, 2, 1].map(n => ({
      key: n,
      label: `${n}+`,
      icon: <Star size={13} color="#facc15" fill="#facc15" />,
    })),
  ]

  // Display order: the saved order, or alphabetical by name.
  const sortOpts: Opt[] = [
    { key: 'default', label: t('collections.sort.default') },
    { key: 'name_asc', label: t('collections.sort.nameAsc') },
  ]

  return (
    <div className="col-filterbar">
      {canAddPlace && (
        <Tooltip label={t('collections.addPlace')}>
          <button type="button" onClick={onAddPlace} className="col-filter-btn col-filter-add" aria-label={t('collections.addPlace')}>
            <Plus size={15} />
          </button>
        </Tooltip>
      )}
      <FilterDropdown label={t('mobileCollections.status')} current={statusFilter} options={statusOpts} onSelect={k => onStatusFilter(k as StatusFilter)} lead={<Layers size={13} />} />
      {categoryOptions.length > 0 && (
        <FilterDropdown label={t('collections.category')} current={categoryFilter} options={catOpts} onSelect={k => onCategoryFilter(k as number | 'all')} lead={<Tag size={13} />} />
      )}
      <FilterDropdown label={t('places.filterByRating')} current={ratingFilter} options={ratingOpts} onSelect={k => onRatingFilter(k as number | 'all')} lead={<Star size={13} />} />
      <FilterDropdown label={t('collections.library.sortLabel')} current={sortMode} options={sortOpts} onSelect={k => onSortMode(k as CollectionSortMode)} lead={<ArrowDownUp size={13} />} />
      {showSelect && (
        <Tooltip label={t('collections.select')}>
          <button
            type="button"
            onClick={onToggleSelect}
            className={`col-filter-btn col-filter-icon col-filter-select${selectMode ? ' on' : ''}`}
            aria-pressed={selectMode}
            aria-label={t('collections.select')}
          >
            <CheckSquare size={15} />
          </button>
        </Tooltip>
      )}
      {canImport && (
        <Tooltip label={t('collections.importFromTrip')}>
          <button
            type="button"
            onClick={onImport}
            className="col-filter-btn col-filter-icon"
            aria-label={t('collections.importFromTrip')}
          >
            <DownloadCloud size={15} />
          </button>
        </Tooltip>
      )}
      {showLabels && (labelOptions.length > 0 || canManageLabels) && (
        <CollectionLabelFilter
          labelOptions={labelOptions}
          labelFilter={labelFilter}
          onLabelFilter={onLabelFilter}
          canManageLabels={canManageLabels}
          onManageLabels={onManageLabels}
          t={t}
        />
      )}
    </div>
  )
}
