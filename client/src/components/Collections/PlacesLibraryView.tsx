import type { CollectionPlace, PlacesLibraryEntry } from '@trek/shared';
import { Loader2, MapPin, Search } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useCollectionStore } from '../../store/collectionStore';
import { useSaveToCollectionStore } from '../../store/saveToCollectionStore';
import type { Category, TranslationFn } from '../../types';
import { placesPath } from '../../utils/placesRoutes';
import EmptyState from '../shared/EmptyState';
import PlaceAvatar from '../shared/PlaceAvatar';
import CategoryBadge from './CategoryBadge';
import CollectionMapPanel from './CollectionMapPanel';
import CopyToTripModal from './CopyToTripModal';
import DuplicatesDialog from './DuplicatesDialog';
import EntryTagDots from './EntryTagDots';
import LibraryFilterBar from './LibraryFilterBar';
import LibraryOrigins from './LibraryOrigins';
import { libraryCarryOptions, saveDraftOf } from './libraryPairs';
import LibraryPlaceDetail from './LibraryPlaceDetail';
import { ratingBadge } from './ratingLabel';
import { usePlaceDuplicates } from './usePlaceDuplicates';
import { usePlacesLibrary } from './usePlacesLibrary';
import VisitedMark from './VisitedMark';

interface PlacesLibraryViewProps {
  categories: Category[];
  dark: boolean;
  isWide: boolean;
  language: string;
  /** The list and map halves of the page, shared with the lists: split, or the map alone. */
  view: 'list' | 'map';
  onView: (view: 'list' | 'map') => void;
  mapLocked: boolean;
  onToggleMapLocked: () => void;
  navigate: (to: string) => void;
  t: TranslationFn;
}

/** A map point per entry with a position; the map speaks CollectionPlace, keyed by a running id. */
function toMapPlaces(entries: PlacesLibraryEntry[]) {
  const keyOf = new Map<number, string>();
  const idOf = new Map<string, number>();
  const places = entries.flatMap((entry, i) => {
    if (entry.lat == null || entry.lng == null) return [];
    const id = i + 1;
    keyOf.set(id, entry.key);
    idOf.set(entry.key, id);
    return [
      {
        id,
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
  return { places, keyOf, idOf };
}

/** The rows of "All places": offline, an error, loading, empty, or the places with "more". */
function LibraryRows({
  lib,
  idOf,
  t,
}: {
  lib: ReturnType<typeof usePlacesLibrary>;
  idOf: ReadonlyMap<string, number>;
  t: TranslationFn;
}): React.ReactElement {
  if (lib.offline) return <EmptyState scene="search" title={t('collections.library.offline')} />;
  if (lib.error)
    return (
      <p role="alert" className="m-0 rounded-xl bg-danger-soft px-3 py-2 text-body text-danger">
        {lib.error}
      </p>
    );
  if (lib.loading && lib.entries.length === 0)
    return (
      <div className="col-loading">
        <div className="col-spinner" />
      </div>
    );
  if (lib.entries.length === 0) {
    return (
      <div className="flex flex-col items-center">
        <EmptyState
          scene={lib.filtered ? 'search' : 'collections'}
          title={t(lib.filtered ? 'collections.empty.noMatchTitle' : 'collections.library.emptyTitle')}
          className={lib.filtered ? 'pb-4' : undefined}
        />
        {lib.filtered && (
          <button type="button" onClick={lib.resetFilters} className="col-cta col-cta-ghost">
            {t('collections.library.resetFilters')}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="col-listview">
      {lib.entries.map((entry) => (
        <div
          key={entry.key}
          role="button"
          tabIndex={0}
          data-no-press
          onClick={() => lib.open(entry.key)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              lib.open(entry.key);
            }
          }}
          className={lib.selectedKey === entry.key ? 'col-lrow sel' : 'col-lrow'}
        >
          <span className="col-lrow-avatar">
            <PlaceAvatar
              place={{
                id: idOf.get(entry.key) ?? 0,
                name: entry.name,
                image_url: entry.image_url,
                google_place_id: null,
                osm_id: null,
                lat: entry.lat,
                lng: entry.lng,
              }}
              size={40}
              category={
                entry.category
                  ? ({ color: entry.category.color ?? undefined, icon: entry.category.icon ?? undefined } as Category)
                  : null
              }
            />
            {ratingBadge(entry.rating?.average) && (
              <span
                className="col-lrow-ratebadge"
                role="img"
                aria-label={t('collections.ratingBadge', { rating: ratingBadge(entry.rating?.average) })}
              >
                {ratingBadge(entry.rating?.average)}
              </span>
            )}
          </span>
          <div className="li">
            <div className="t">
              {entry.category?.name && <CategoryBadge category={entry.category} />}
              <span className="nm">{entry.name}</span>
              <VisitedMark count={entry.visit_count} t={t} />
              <EntryTagDots tags={entry.tags} />
            </div>
            {entry.address && (
              <div className="s">
                <MapPin size={11} />
                <span>{entry.address}</span>
              </div>
            )}
          </div>
          <LibraryOrigins origins={entry.origins} t={t} />
        </div>
      ))}
      {lib.hasMore && (
        <button
          type="button"
          onClick={() => void lib.loadMore()}
          disabled={lib.loadingMore}
          className="col-cta col-cta-ghost self-center"
        >
          {lib.loadingMore && <Loader2 size={15} className="animate-spin" />}{' '}
          {t('collections.library.more', { count: lib.total - lib.entries.length })}
        </button>
      )}
    </div>
  );
}

/**
 * "All places" on the desktop (PLC-07): every place of the user's trips and lists,
 * one row each with where it comes from, beside a map of them, with the same filter
 * row, map bar (search, lock, list toggle) and place sheet as a list. Opening a place
 * docks its sheet over the list column (PLC-08); the list keeps its scroll underneath.
 */
export default function PlacesLibraryView({
  categories,
  dark,
  isWide,
  language,
  view,
  onView,
  mapLocked,
  onToggleMapLocked,
  navigate,
  t,
}: PlacesLibraryViewProps): React.ReactElement {
  const lib = usePlacesLibrary({ active: true, t });
  const dup = usePlaceDuplicates({ active: true, onChanged: lib.reload, t });
  const [showDup, setShowDup] = useState(false);
  const openSave = useSaveToCollectionStore((s) => s.open);
  const saving = useSaveToCollectionStore((s) => s.target != null);
  const copyToTrip = useCollectionStore((s) => s.copyToTrip);
  const [copyId, setCopyId] = useState<number | null>(null);
  const map = useMemo(() => toMapPlaces(lib.entries), [lib.entries]);
  const selectedMapId = lib.selectedKey ? (map.idOf.get(lib.selectedKey) ?? null) : null;
  // Once the map is up it stays while a search or filter finds nothing located, so its search field keeps focus.
  const [hadMap, setHadMap] = useState(false);
  const located = map.places.length > 0;
  if (located !== hadMap && (located || (!lib.filtered && !lib.loading))) setHadMap(located);
  const split = isWide && (located || hadMap);

  const filterBar = (
    <LibraryFilterBar
      kind={lib.kind}
      counts={lib.counts}
      onKind={lib.setKind}
      status={lib.status}
      onStatus={lib.setStatus}
      categoryId={lib.categoryId}
      categories={categories}
      onCategory={lib.setCategoryId}
      sort={lib.sort}
      onSort={lib.setSort}
      minRating={lib.minRating}
      onMinRating={lib.setMinRating}
      duplicates={dup.pairs.length}
      duplicatesMore={dup.hasMore}
      onDuplicates={() => setShowDup(true)}
      tags={lib.tagOptions}
      tagNames={lib.tagNames}
      onToggleTag={lib.toggleTagName}
      t={t}
    />
  );

  const rows = <LibraryRows lib={lib} idOf={map.idOf} t={t} />;

  // The map carries the search on a wide screen, as it does for a list; without it the row above the places does.
  const listColumn = (
    <>
      {!split && (
        <div className="col-toolbar">
          <div className="col-toolbar-spacer" />
          <div className="col-search">
            <Search size={15} />
            <input
              value={lib.search}
              onChange={(e) => lib.setSearch(e.target.value)}
              placeholder={t('collections.library.search')}
              aria-label={t('collections.library.search')}
            />
          </div>
        </div>
      )}
      {filterBar}
      {rows}
    </>
  );

  return (
    <>
      {split ? (
        <div className={view === 'map' ? 'col-split map-full' : 'col-split'}>
          <div className="col-split-list">{listColumn}</div>
          <div className="col-split-map">
            <CollectionMapPanel
              places={map.places}
              selectedPlaceId={selectedMapId}
              onSelect={(id) => {
                const key = map.keyOf.get(id);
                if (key) lib.show(key);
              }}
              onDeselect={lib.close}
              dark={dark}
              overlay
              view={view}
              onToggleView={() => {
                if (view !== 'map') lib.close();
                onView(view === 'map' ? 'list' : 'map');
              }}
              search={lib.search}
              onSearch={lib.setSearch}
              mapLocked={mapLocked}
              onToggleMapLocked={onToggleMapLocked}
              t={t}
            />
          </div>
        </div>
      ) : (
        listColumn
      )}

      {lib.selectedKey && (
        <LibraryPlaceDetail
          data={lib.detail}
          loading={lib.detailLoading}
          onNotesSaved={lib.reload}
          cover={lib.cover}
          language={language}
          categories={categories}
          blocked={copyId != null || saving}
          onClose={lib.close}
          onOpenList={(collectionId, placeId) => navigate(`${placesPath(collectionId)}?place=${placeId}`)}
          onOpenTrip={(tripId, placeId) => navigate(`/trips/${tripId}?place=${placeId}`)}
          onSaveToList={(origin, d) => openSave(saveDraftOf(origin, d, lib.detail?.entry.category?.id))}
          onCopyToTrip={setCopyId}
          t={t}
        />
      )}

      {showDup && (
        <DuplicatesDialog
          pairs={dup.pairs}
          hasMore={dup.hasMore}
          loading={dup.loading}
          busy={dup.busy}
          lastMerge={dup.lastMerge}
          onMerge={(pair, leading) => void dup.merge(pair, leading)}
          onDismiss={(pair) => void dup.dismiss(pair)}
          onUndo={() => void dup.undo()}
          onClose={() => setShowDup(false)}
          t={t}
        />
      )}

      {copyId != null && (
        <CopyToTripModal
          carryOptions={libraryCarryOptions(lib.detail, copyId)}
          isOpen
          placeIds={[copyId]}
          onClose={() => setCopyId(null)}
          onCopy={(tripId, carry) =>
            copyToTrip(tripId, [copyId], undefined, carry).then((res) => {
              lib.reload();
              return res;
            })
          }
          t={t}
        />
      )}
    </>
  );
}
