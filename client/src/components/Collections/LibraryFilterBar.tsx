import type { CollectionStatus, PlacesLibraryCounts, PlacesLibrarySort } from '@trek/shared';
import { ArrowDownUp, Bookmark, CopyCheck, Globe2, Layers, Luggage, Star, Tag } from 'lucide-react';
import React from 'react';
import type { Category, TranslationFn } from '../../types';
import { getCategoryIcon } from '../shared/categoryIcons';
import { FilledStar } from '../shared/StarRating';
import { STATUS_META, STATUS_ORDER } from './collectionStatus';
import FilterDropdown, { type FilterOption } from './FilterDropdown';
import TagFilterDropdown from './TagFilterDropdown';
import type { LibraryKindFilter } from './usePlacesLibrary';

interface LibraryFilterBarProps {
  kind: LibraryKindFilter;
  counts: PlacesLibraryCounts;
  onKind: (kind: LibraryKindFilter) => void;
  status: CollectionStatus | 'all';
  onStatus: (status: CollectionStatus | 'all') => void;
  categoryId: number | 'all';
  categories: Category[];
  onCategory: (id: number | 'all') => void;
  sort: PlacesLibrarySort;
  onSort: (sort: PlacesLibrarySort) => void;
  /** At least this many stars on the average vote, or all places. */
  minRating?: number | 'all';
  onMinRating?: (minRating: number | 'all') => void;
  /** How many pairs look like one place (PLC-13); the button shows while there are any. */
  duplicates?: number;
  duplicatesMore?: boolean;
  onDuplicates?: () => void;
  /** The tag names on the places, and the ones the list is narrowed to. */
  tags?: readonly { name: string; color: string | null }[];
  tagNames?: readonly string[];
  onToggleTag?: (name: string) => void;
  t: TranslationFn;
}

const RATING_FLOORS = [5, 4, 3, 2, 1] as const;

/**
 * The filter row of "All places", built from the same compact dropdowns as the
 * lists' row: where a place comes from (trips, lists or both, with their counts),
 * the status it has in a list, its category, its rating, and the order.
 */
export default function LibraryFilterBar({
  kind,
  counts,
  onKind,
  status,
  onStatus,
  categoryId,
  categories,
  onCategory,
  sort,
  onSort,
  minRating = 'all',
  onMinRating,
  duplicates = 0,
  duplicatesMore = false,
  onDuplicates,
  tags = [],
  tagNames = [],
  onToggleTag,
  t,
}: LibraryFilterBarProps): React.ReactElement {
  const kindOpts: FilterOption[] = [
    { key: 'all', label: t('collections.library.kindAll'), count: counts.all },
    { key: 'trip', label: t('collections.library.kindTrips'), icon: <Luggage size={13} />, count: counts.trip },
    { key: 'list', label: t('collections.library.kindLists'), icon: <Bookmark size={13} />, count: counts.list },
  ];
  const statusOpts: FilterOption[] = [
    { key: 'all', label: t('common.all') },
    ...STATUS_ORDER.map((s) => {
      const Icon = STATUS_META[s].icon;
      return {
        key: s,
        label: t(STATUS_META[s].labelKey),
        icon: <Icon size={13} style={{ color: STATUS_META[s].color }} />,
      };
    }),
  ];
  const catOpts: FilterOption[] = [
    { key: 'all', label: t('common.all') },
    ...categories.map((c) => {
      const Icon = getCategoryIcon(c.icon ?? undefined);
      return { key: c.id, label: c.name, icon: <Icon size={13} style={{ color: c.color ?? undefined }} /> };
    }),
  ];
  // As the lists' rating filter: all, then at least 5 down to 1 stars.
  const ratingOpts: FilterOption[] = [
    { key: 'all', label: t('common.all') },
    ...RATING_FLOORS.map((n) => ({ key: n, label: `${n}+`, icon: <FilledStar size={13} /> })),
  ];
  const sortOpts: FilterOption[] = [
    { key: 'name', label: t('collections.sort.nameAsc') },
    { key: 'updated', label: t('collections.library.sortUpdated') },
    { key: 'rating', label: t('collections.library.sortRating') },
  ];
  return (
    <div className="col-filterbar">
      <FilterDropdown
        label={t('collections.library.eyebrow')}
        current={kind}
        options={kindOpts}
        onSelect={(k) => onKind(k as LibraryKindFilter)}
        lead={<Globe2 size={13} />}
      />
      <FilterDropdown
        label={t('mobileCollections.status')}
        current={status}
        options={statusOpts}
        onSelect={(k) => onStatus(k as CollectionStatus | 'all')}
        lead={<Layers size={13} />}
      />
      {categories.length > 0 && (
        <FilterDropdown
          label={t('collections.category')}
          current={categoryId}
          options={catOpts}
          onSelect={(k) => onCategory(k as number | 'all')}
          lead={<Tag size={13} />}
        />
      )}
      {onMinRating && (
        <FilterDropdown
          label={t('places.filterByRating')}
          current={minRating}
          options={ratingOpts}
          onSelect={(k) => onMinRating(k as number | 'all')}
          lead={<Star size={13} />}
        />
      )}
      {onToggleTag && <TagFilterDropdown tags={tags} picked={tagNames} onToggle={onToggleTag} t={t} />}
      <FilterDropdown
        label={t('collections.library.sortLabel')}
        current={sort}
        options={sortOpts}
        onSelect={(k) => onSort(k as PlacesLibrarySort)}
        lead={<ArrowDownUp size={13} />}
      />
      {duplicates > 0 && onDuplicates && (
        <button type="button" onClick={onDuplicates} className="col-filter-btn ms-auto">
          <CopyCheck size={13} />
          <span className="col-filter-lbl">
            {t('collections.duplicates.button', { count: duplicates })}
            {duplicatesMore ? '+' : ''}
          </span>
        </button>
      )}
    </div>
  );
}
