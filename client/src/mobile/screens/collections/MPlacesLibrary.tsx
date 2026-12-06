import type { CollectionPlace, CollectionStatus, PlacesLibraryEntry, PlacesLibrarySort } from '@trek/shared';
import { tripTagKey } from '@trek/shared';
import {
  ArrowDownUp,
  Bookmark,
  CopyCheck,
  Globe2,
  Layers,
  Loader2,
  Luggage,
  Map as MapIcon,
  MapPin,
  Shapes,
  Star,
  Tag,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, type NavigateOptions } from 'react-router';
import CollectionMap from '../../../components/Collections/CollectionMap';
import EntryTagDots from '../../../components/Collections/EntryTagDots';
import { libraryCarryOptions, saveDraftOf } from '../../../components/Collections/libraryPairs';
import { originName } from '../../../components/Collections/originName';
import { ratingBadge } from '../../../components/Collections/ratingLabel';
import { usePlaceDuplicates } from '../../../components/Collections/usePlaceDuplicates';
import {
  usePlacesLibrary,
  type LibraryKindFilter,
  type PlacesLibraryFilters,
} from '../../../components/Collections/usePlacesLibrary';
import VisitedMark from '../../../components/Collections/VisitedMark';
import { STATUS_ORDER } from '../../../pages/collections/collectionsModel';
import { useAuthStore } from '../../../store/authStore';
import { useCollectionStore } from '../../../store/collectionStore';
import { useSaveToCollectionStore } from '../../../store/saveToCollectionStore';
import type { Category, TranslationFn } from '../../../types';
import { MOBILE_PLACES_ORIGIN, placesPath } from '../../../utils/placesRoutes';
import MListRow from '../../components/MListRow';
import { categoryMeta, STATUS_SPEC, tint, UNCATEGORIZED_META } from './collectionsMobileModel';
import './libraryCover.css';
import { CollFilterSection, CollFiltersSheet, DropRow, EmptyNote } from './MCollFilterKit';
import MCollToolbar from './MCollToolbar';
import MCollTripPickerSheet from './MCollTripPickerSheet';
import MDuplicatesSheet from './MDuplicatesSheet';
import MLibraryPlaceSheet from './MLibraryPlaceSheet';

interface MPlacesLibraryProps {
  categories: Category[];
  language: string;
  dark: boolean;
  /** The screen's list or map, shared with the lists so the screen lays itself out for it. */
  view: 'list' | 'map';
  onView: (view: 'list' | 'map') => void;
  navigate: (to: string, options?: NavigateOptions) => void;
  t: TranslationFn;
}

type Drop = 'kind' | 'status' | 'category' | 'tags' | 'rating' | 'sort';

/** Restore only the library entry that opened a place's origin, in this account. */
let pendingLibraryReturn: {
  routeKey: string;
  userId: number;
  selectedKey: string;
  view: MPlacesLibraryProps['view'];
  filters: PlacesLibraryFilters;
} | null = null;

/** The orders of All places and their names. */
const SORT_LABELS: Record<PlacesLibrarySort, string> = {
  name: 'collections.sort.nameAsc',
  updated: 'collections.library.sortUpdated',
  rating: 'collections.library.sortRating',
};

/** The rating floors, as the desktop filter offers them. */
const RATING_FLOORS = ['all', 5, 4, 3, 2, 1] as const;

/** A map point per entry with a position; the map speaks CollectionPlace, keyed by a running id. */
function toMapPlaces(entries: PlacesLibraryEntry[]) {
  const keyOf = new Map<number, string>();
  const places = entries.flatMap((entry, i) => {
    if (entry.lat == null || entry.lng == null) return [];
    keyOf.set(i + 1, entry.key);
    return [
      {
        id: i + 1,
        name: entry.name,
        lat: entry.lat,
        lng: entry.lng,
        address: entry.address,
        image_url: entry.image_url,
        category_id: entry.category?.id ?? null,
        category: entry.category,
        status: 'idea',
      } as unknown as CollectionPlace,
    ];
  });
  return { places, keyOf };
}

/** One entry of "All places" as a card: the category tile, name and address, and where it comes from. */
function Row({ entry, onOpen, t }: { entry: PlacesLibraryEntry; onOpen: () => void; t: TranslationFn }) {
  const meta = categoryMeta(entry.category) ?? UNCATEGORIZED_META;
  const Icon = meta.icon;
  const trips = entry.origins.filter((o) => o.kind === 'trip');
  const lists = entry.origins.filter((o) => o.kind === 'list');
  const first = trips[0] ?? lists[0];
  const more = entry.origins.length - 1;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mt-2 flex w-full items-center gap-[11px] rounded-2xl border border-m-rowbr bg-m-sheetop px-3 py-[11px] text-start"
    >
      <span
        className="relative flex h-10 w-10 flex-none items-center justify-center rounded-xl"
        style={{ background: tint(meta.color, '1f'), color: meta.color }}
      >
        <Icon size={17} strokeWidth={2.2} />
        {ratingBadge(entry.rating?.average) && (
          <span
            className="m-ratebadge"
            role="img"
            aria-label={t('collections.ratingBadge', { rating: ratingBadge(entry.rating?.average) })}
          >
            {ratingBadge(entry.rating?.average)}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <span dir="auto" className="truncate text-body font-bold text-m-ink">
            {entry.name}
          </span>
          <VisitedMark count={entry.visit_count} t={t} />
          <EntryTagDots tags={entry.tags} />
        </span>
        {entry.address && (
          <span className="mt-[2px] flex items-center gap-[3px] truncate text-caption text-m-muted">
            <MapPin size={10} strokeWidth={2.2} className="flex-none" />
            <span dir="auto" className="truncate">
              {entry.address}
            </span>
          </span>
        )}
      </span>
      {first && (
        <span className="inline-flex max-w-[38%] flex-none items-center gap-1.5 rounded-lg bg-m-ic px-2 py-1 text-caption font-medium text-m-muted">
          {first.kind === 'trip' ? (
            <Luggage size={12} className="flex-none text-m-faint" aria-hidden />
          ) : (
            <Bookmark size={12} className="flex-none text-m-faint" aria-hidden />
          )}
          <span dir="auto" className="truncate">
            {originName(first)}
          </span>
          {more > 0 && (
            <span className="flex-none text-m-faint">{t('collections.library.moreOrigins', { count: more })}</span>
          )}
        </span>
      )}
    </button>
  );
}

type Library = ReturnType<typeof usePlacesLibrary>;

/** The open dropdown's choices: where from, status, category or order. */
function FilterDrop({
  drop,
  lib,
  categories,
  tagOptions,
  kindLabel,
  pick,
  t,
}: {
  drop: Drop;
  lib: Library;
  categories: Category[];
  tagOptions: readonly { name: string; color: string | null }[];
  kindLabel: (k: LibraryKindFilter) => string;
  pick: (fn: () => void) => void;
  t: TranslationFn;
}) {
  return (
    <>
      {drop === 'kind' &&
        (['all', 'trip', 'list'] as const).map((k) => (
          <DropRow
            key={k}
            icon={
              k === 'trip' ? (
                <Luggage size={15} className="flex-none" />
              ) : k === 'list' ? (
                <Bookmark size={15} className="flex-none" />
              ) : (
                <Globe2 size={15} className="flex-none" />
              )
            }
            label={kindLabel(k)}
            count={lib.counts[k]}
            on={lib.kind === k}
            onPick={() => pick(() => lib.setKind(k))}
          />
        ))}
      {drop === 'status' && (
        <>
          <DropRow
            icon={<Layers size={15} className="flex-none" />}
            label={t('collections.status.filterAll')}
            on={lib.status === 'all'}
            onPick={() => pick(() => lib.setStatus('all'))}
          />
          {STATUS_ORDER.map((s: CollectionStatus) => {
            const meta = STATUS_SPEC[s];
            const Icon = meta.icon;
            return (
              <DropRow
                key={s}
                icon={<Icon size={15} className="flex-none" style={{ color: meta.color }} />}
                label={t(meta.labelKey)}
                on={lib.status === s}
                onPick={() => pick(() => lib.setStatus(s))}
              />
            );
          })}
        </>
      )}
      {drop === 'category' && (
        <>
          <DropRow
            icon={<Shapes size={15} className="flex-none" />}
            label={t('collections.status.filterAll')}
            on={lib.categoryId === 'all'}
            onPick={() => pick(() => lib.setCategoryId('all'))}
          />
          {categories.map((c) => {
            const meta = categoryMeta(c) ?? UNCATEGORIZED_META;
            const Icon = meta.icon;
            return (
              <DropRow
                key={c.id}
                icon={<Icon size={15} className="flex-none" style={{ color: meta.color }} />}
                label={c.name}
                on={lib.categoryId === c.id}
                onPick={() => pick(() => lib.setCategoryId(c.id))}
              />
            );
          })}
        </>
      )}
      {drop === 'tags' &&
        tagOptions.map((tag) => (
          <DropRow
            key={tag.name}
            icon={
              // The tag's own colour, the one data-driven value of the row.
              <span
                className="h-2.5 w-2.5 flex-none rounded-full"
                style={{ background: tag.color || 'var(--m-act)' }}
              />
            }
            label={tag.name}
            on={lib.tagNames.some((name) => tripTagKey(name) === tripTagKey(tag.name))}
            onPick={() => lib.toggleTagName(tag.name)}
          />
        ))}
      {drop === 'rating' &&
        RATING_FLOORS.map((floor) => (
          <DropRow
            key={floor}
            icon={<Star size={15} className="flex-none" />}
            label={floor === 'all' ? t('collections.status.filterAll') : `${floor}+`}
            on={lib.minRating === floor}
            onPick={() => pick(() => lib.setMinRating(floor))}
          />
        ))}
      {drop === 'sort' &&
        (Object.keys(SORT_LABELS) as PlacesLibrarySort[]).map((s) => (
          <DropRow
            key={s}
            icon={<ArrowDownUp size={15} className="flex-none" />}
            label={t(SORT_LABELS[s])}
            on={lib.sort === s}
            onPick={() => pick(() => lib.setSort(s))}
          />
        ))}
    </>
  );
}

/** What sits under the filters: offline, an error, loading, empty, the map or the rows. */
function Results({
  lib,
  view,
  map,
  dark,
  t,
}: {
  lib: Library;
  view: 'list' | 'map';
  map: ReturnType<typeof toMapPlaces>;
  dark: boolean;
  t: TranslationFn;
}) {
  return lib.offline ? (
    <EmptyNote scene="collections" title={t('collections.library.offline')} />
  ) : lib.error ? (
    <p role="alert" className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-body text-danger">
      {lib.error}
    </p>
  ) : lib.loading && lib.entries.length === 0 ? (
    <div className="flex justify-center py-16 text-m-faint">
      <Loader2 size={20} className="animate-spin" />
    </div>
  ) : lib.entries.length === 0 ? (
    <EmptyNote
      scene={lib.filtered ? 'search' : 'collections'}
      title={t(lib.filtered ? 'collections.empty.noMatchTitle' : 'collections.library.emptyTitle')}
    />
  ) : view === 'map' ? (
    map.places.length === 0 ? (
      <EmptyNote icon={<MapIcon size={19} strokeWidth={1.8} />} title={t('planner.noGeoPlaces')} />
    ) : (
      <div className="mt-2 min-h-0 flex-1 overflow-hidden rounded-2xl border border-m-rowbr">
        <CollectionMap
          places={map.places}
          selectedPlaceId={null}
          onOpenPlace={(id) => {
            const key = map.keyOf.get(id);
            if (key) lib.show(key);
          }}
          dark={dark}
        />
      </div>
    )
  ) : (
    <div className="wide:grid wide:grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] wide:gap-x-3">
      {lib.entries.map((entry) => (
        <Row key={entry.key} entry={entry} onOpen={() => lib.show(entry.key)} t={t} />
      ))}
      {lib.hasMore && (
        <button
          type="button"
          onClick={() => void lib.loadMore()}
          disabled={lib.loadingMore}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-m-rowbr bg-m-sheetop py-[10px] text-body font-semibold text-m-ink"
        >
          {lib.loadingMore && <Loader2 size={15} className="animate-spin" />}
          {t('collections.library.more', { count: lib.total - lib.entries.length })}
        </button>
      )}
    </div>
  );
}

/**
 * "All places" on the phone (PLC-07): every place of the user's trips and lists as
 * cards, with search, a map and a sheet for filters and sort order.
 */
export default function MPlacesLibrary({ categories, language, dark, view, onView, navigate, t }: MPlacesLibraryProps) {
  const { key: routeKey } = useLocation();
  const userId = useAuthStore((state) => state.user?.id);
  const [restored] = useState(() => {
    const pending = pendingLibraryReturn;
    return pending?.routeKey === routeKey && pending.userId === userId ? pending : null;
  });
  const lib = usePlacesLibrary({
    active: true,
    t,
    initialFilters: restored?.filters,
    initialKey: restored?.selectedKey,
  });
  useEffect(() => {
    if (!restored || pendingLibraryReturn !== restored) return;
    pendingLibraryReturn = null;
    onView(restored.view);
  }, [restored, onView]);
  const dup = usePlaceDuplicates({ active: true, onChanged: lib.reload, t });
  const [showDup, setShowDup] = useState(false);
  const openSave = useSaveToCollectionStore((s) => s.open);
  const copyToTrip = useCollectionStore((s) => s.copyToTrip);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [copyId, setCopyId] = useState<number | null>(null);
  const [copyCarry, setCopyCarry] = useState<ReturnType<typeof libraryCarryOptions>>(undefined);
  const map = useMemo(() => toMapPlaces(lib.entries), [lib.entries]);

  const rememberPlace = (selectedKey: string) => {
    if (userId == null) return;
    const { search, kind, categoryId, sort, status, minRating, tagNames } = lib;
    pendingLibraryReturn = {
      routeKey,
      userId,
      selectedKey,
      view,
      filters: { search, kind, categoryId, sort, status, minRating, tagNames },
    };
  };

  const kindLabel = (k: LibraryKindFilter) =>
    t(
      k === 'all'
        ? 'collections.library.kindAll'
        : k === 'trip'
          ? 'collections.library.kindTrips'
          : 'collections.library.kindLists'
    );
  const category = lib.categoryId === 'all' ? null : (categories.find((c) => c.id === lib.categoryId) ?? null);
  const closeFilters = () => {
    setDrop(null);
    setFiltersOpen(false);
  };
  const pick = (fn: () => void) => {
    fn();
    setDrop(null);
  };
  const filterCount = [
    lib.kind !== 'all',
    lib.status !== 'all',
    lib.categoryId !== 'all',
    lib.tagNames.length > 0,
    lib.minRating !== 'all',
  ].filter(Boolean).length;
  const all = t('collections.status.filterAll');
  const filters = [
    { id: 'kind', icon: Globe2, title: t('collections.library.eyebrow'), value: kindLabel(lib.kind) },
    {
      id: 'status',
      icon: Layers,
      title: t('mobileCollections.status'),
      value: lib.status === 'all' ? all : t(STATUS_SPEC[lib.status].labelKey),
    },
    {
      id: 'category',
      icon: Shapes,
      title: t('collections.category'),
      value: category?.name ?? all,
      hidden: categories.length === 0,
    },
    {
      id: 'tags',
      icon: Tag,
      title: t('placeTags.title'),
      value: lib.tagNames.join(', ') || all,
      hidden: lib.tagOptions.length === 0,
    },
    {
      id: 'rating',
      icon: Star,
      title: t('places.filterByRating'),
      value: lib.minRating === 'all' ? all : `${lib.minRating}+`,
    },
    { id: 'sort', icon: ArrowDownUp, title: t('collections.library.sortLabel'), value: t(SORT_LABELS[lib.sort]) },
  ] as const;

  return (
    <div className={view === 'map' ? 'flex min-h-0 flex-1 flex-col' : ''}>
      <MCollToolbar
        view={view}
        onView={onView}
        search={lib.search}
        searchLabel={t('collections.library.search')}
        onSearch={lib.setSearch}
        filtersOpen={filtersOpen}
        filterCount={filterCount}
        onOpenFilters={() => setFiltersOpen(true)}
        t={t}
      />

      <CollFiltersSheet open={filtersOpen} onClose={closeFilters} t={t}>
        {filters
          .filter((entry) => !('hidden' in entry && entry.hidden))
          .map(({ id, icon, title, value }) => (
            <CollFilterSection
              key={id}
              icon={icon}
              label={title}
              value={value}
              expanded={drop === id}
              onToggle={() => setDrop((current) => (current === id ? null : id))}
            >
              <FilterDrop
                drop={id}
                lib={lib}
                categories={categories}
                tagOptions={lib.tagOptions}
                kindLabel={kindLabel}
                pick={pick}
                t={t}
              />
            </CollFilterSection>
          ))}
        {lib.filtered && (
          <MListRow
            label={t('collections.library.resetFilters')}
            onClick={() => {
              lib.resetFilters();
              setDrop(null);
            }}
          />
        )}
        {dup.pairs.length > 0 && (
          <MListRow
            icon={CopyCheck}
            label={t('collections.duplicates.title')}
            trailing={
              <span className="text-caption text-m-muted">
                {dup.pairs.length}
                {dup.hasMore ? '+' : ''}
              </span>
            }
            onClick={() => {
              closeFilters();
              setShowDup(true);
            }}
          />
        )}
      </CollFiltersSheet>

      <Results lib={lib} view={view} map={map} dark={dark} t={t} />

      <MLibraryPlaceSheet
        open={lib.selectedKey != null}
        categories={categories}
        data={lib.detail}
        loading={lib.detailLoading}
        onNotesSaved={lib.reload}
        cover={lib.cover}
        language={language}
        onClose={lib.close}
        onOpenList={(collectionId, placeId) => {
          rememberPlace(`list:${placeId}`);
          navigate(`${placesPath(collectionId)}?place=${placeId}`, { state: MOBILE_PLACES_ORIGIN });
        }}
        onOpenTrip={(tripId, placeId) => {
          rememberPlace(`trip:${placeId}`);
          navigate(`/trips/${tripId}?place=${placeId}`, { state: MOBILE_PLACES_ORIGIN });
        }}
        onSaveToList={(origin, d) => openSave(saveDraftOf(origin, d, lib.detail?.entry.category?.id))}
        onCopyToTrip={(id) => {
          // Read now: the sheet closes, and its place with it.
          setCopyCarry(libraryCarryOptions(lib.detail, id));
          lib.close();
          setCopyId(id);
        }}
        t={t}
      />
      <MDuplicatesSheet open={showDup} d={dup} onClose={() => setShowDup(false)} t={t} />
      <MCollTripPickerSheet
        carryOptions={copyCarry}
        open={copyId != null}
        count={1}
        onCopy={(tripId, carry) =>
          copyToTrip(tripId, copyId != null ? [copyId] : [], undefined, carry).then((res) => {
            lib.reload();
            return res;
          })
        }
        onClose={() => setCopyId(null)}
        t={t}
      />
    </div>
  );
}
