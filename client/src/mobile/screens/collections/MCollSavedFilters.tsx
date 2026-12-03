import { ArrowDownUp, CheckSquare, Layers, Settings2, Shapes, Star, Tag } from 'lucide-react';
import { useState } from 'react';
import { STATUS_ORDER } from '../../../pages/collections/collectionsModel';
import type { useCollections } from '../../../pages/collections/useCollections';
import MListRow from '../../components/MListRow';
import { CollFilterSection, CollFiltersSheet, DropRow } from './MCollFilterKit';
import { categoryMeta, STATUS_SPEC } from './collectionsMobileModel';

type Collections = ReturnType<typeof useCollections>;
type Group = 'status' | 'category' | 'tags' | 'rating' | 'sort';

const SORT_LABELS = { default: 'collections.sort.default', name_asc: 'collections.sort.nameAsc' } as const;
const RATING_FLOORS = ['all', 5, 4, 3, 2, 1] as const;

export function savedListFilterCount(c: Collections) {
  return [
    c.statusFilter !== 'all',
    c.categoryFilter !== 'all',
    !c.isAllSaved && c.labelFilter.length > 0,
    c.ratingFilter !== 'all',
  ].filter(Boolean).length;
}

export default function MCollSavedFilters({
  c,
  open,
  onClose,
  canManageLabels,
  showSelect,
}: {
  c: Collections;
  open: boolean;
  onClose: () => void;
  canManageLabels: boolean;
  showSelect: boolean;
}) {
  const { t } = c;
  const [group, setGroup] = useState<Group | null>(null);
  const all = t('collections.status.filterAll');
  const category =
    c.categoryOptions.find((option) => option.id === c.categoryFilter) ??
    c.categories.find((option) => option.id === c.categoryFilter);
  const labelValue =
    c.labelFilter.length === 1
      ? (c.labelOptions.find((label) => label.id === c.labelFilter[0])?.name ?? '1')
      : c.labelFilter.length > 1
        ? String(c.labelFilter.length)
        : all;
  const showTags = !c.isAllSaved && typeof c.activeId === 'number';
  const categoryTotal = c.categoryOptions.reduce((sum, option) => sum + option.count, 0);
  const toggle = (id: Group) => () => setGroup((current) => (current === id ? null : id));
  const choose = (change: () => void) => {
    change();
    setGroup(null);
  };
  const close = () => {
    setGroup(null);
    onClose();
  };

  return (
    <CollFiltersSheet open={open} onClose={close} t={t}>
      <CollFilterSection
        icon={Layers}
        label={t('mobileCollections.status')}
        value={c.statusFilter === 'all' ? all : t(STATUS_SPEC[c.statusFilter].labelKey)}
        expanded={group === 'status'}
        onToggle={toggle('status')}
      >
        <DropRow
          icon={<Layers size={15} aria-hidden />}
          label={all}
          count={c.counts.all}
          on={c.statusFilter === 'all'}
          onPick={() => choose(() => c.setStatusFilter('all'))}
        />
        {STATUS_ORDER.map((status) => {
          const { icon: Icon, labelKey, color } = STATUS_SPEC[status];
          return (
            <DropRow
              key={status}
              icon={<Icon size={15} style={{ color }} aria-hidden />}
              label={t(labelKey)}
              count={c.counts[status]}
              on={c.statusFilter === status}
              onPick={() => choose(() => c.setStatusFilter(status))}
            />
          );
        })}
      </CollFilterSection>
      {(c.categoryOptions.length > 0 || c.categoryFilter !== 'all') && (
        <CollFilterSection
          icon={Shapes}
          label={t('categories.title')}
          value={category?.name ?? all}
          expanded={group === 'category'}
          onToggle={toggle('category')}
        >
          <DropRow
            icon={<Shapes size={15} aria-hidden />}
            label={all}
            count={categoryTotal}
            on={c.categoryFilter === 'all'}
            onPick={() => choose(() => c.setCategoryFilter('all'))}
          />
          {c.categoryOptions.map((option) => {
            const meta = categoryMeta(option);
            const Icon = meta?.icon ?? Shapes;
            return (
              <DropRow
                key={option.id}
                icon={<Icon size={15} style={{ color: meta?.color }} aria-hidden />}
                label={option.name}
                count={option.count}
                on={c.categoryFilter === option.id}
                onPick={() => choose(() => c.setCategoryFilter(option.id))}
              />
            );
          })}
        </CollFilterSection>
      )}
      {showTags && (
        <CollFilterSection
          icon={Tag}
          label={t('placeTags.title')}
          value={labelValue}
          expanded={group === 'tags'}
          onToggle={toggle('tags')}
        >
          {c.labelOptions.length > 0 || c.labelFilter.length > 0 ? (
            <DropRow
              icon={<Tag size={15} aria-hidden />}
              label={all}
              on={c.labelFilter.length === 0}
              onPick={() => choose(() => c.setLabelFilter([]))}
            />
          ) : (
            <p className="m-0 px-2.5 py-2 text-caption text-m-muted">{t('collections.labels.empty')}</p>
          )}
          {c.labelOptions.map((label) => {
            const selected = c.labelFilter.includes(label.id);
            return (
              <DropRow
                key={label.id}
                label={label.name}
                count={label.count}
                on={selected}
                icon={
                  <span
                    className="size-2.5 flex-none rounded-full bg-m-muted"
                    style={{ background: label.color || undefined }}
                    aria-hidden
                  />
                }
                onPick={() =>
                  c.setLabelFilter(
                    selected ? c.labelFilter.filter((id) => id !== label.id) : [...c.labelFilter, label.id]
                  )
                }
              />
            );
          })}
          {canManageLabels && (
            <MListRow
              icon={Settings2}
              label={t(c.labelOptions.length ? 'collections.labels.manage' : 'collections.labels.add')}
              onClick={() => {
                close();
                c.setShowLabelManager(true);
              }}
            />
          )}
        </CollFilterSection>
      )}
      <CollFilterSection
        icon={Star}
        label={t('places.filterByRating')}
        value={c.ratingFilter === 'all' ? all : `${c.ratingFilter}+`}
        expanded={group === 'rating'}
        onToggle={toggle('rating')}
      >
        {RATING_FLOORS.map((rating) => (
          <DropRow
            key={rating}
            icon={<Star size={15} aria-hidden />}
            label={rating === 'all' ? all : `${rating}+`}
            on={c.ratingFilter === rating}
            onPick={() => choose(() => c.setRatingFilter(rating))}
          />
        ))}
      </CollFilterSection>
      <CollFilterSection
        icon={ArrowDownUp}
        label={t('collections.library.sortLabel')}
        value={t(SORT_LABELS[c.sortMode])}
        expanded={group === 'sort'}
        onToggle={toggle('sort')}
      >
        {(['default', 'name_asc'] as const).map((mode) => (
          <DropRow
            key={mode}
            icon={<ArrowDownUp size={15} aria-hidden />}
            label={t(SORT_LABELS[mode])}
            on={c.sortMode === mode}
            onPick={() => choose(() => c.setSortMode(mode))}
          />
        ))}
      </CollFilterSection>
      {savedListFilterCount(c) > 0 && (
        <MListRow
          label={t('collections.library.resetFilters')}
          onClick={() =>
            choose(() => {
              c.setStatusFilter('all');
              c.setCategoryFilter('all');
              c.setRatingFilter('all');
              if (showTags) c.setLabelFilter([]);
            })
          }
        />
      )}
      {showSelect && (
        <MListRow
          icon={CheckSquare}
          label={t('collections.select')}
          onClick={() => {
            close();
            c.setSelectMode(true);
          }}
        />
      )}
    </CollFiltersSheet>
  );
}
