import type { PlacesLibraryDetailResponse } from '@trek/shared';
import {
  Bookmark,
  BookmarkPlus,
  ChevronRight,
  Copy,
  Hotel,
  Loader2,
  Luggage,
  Navigation,
  Star,
  Ticket,
  X,
} from 'lucide-react';
import React, { createElement, useRef, useState } from 'react';
import type { TranslationFn } from '../../types';
import { entityGradient } from '../../utils/gradients';
import { getNavigationTargets, navigationTargetLabel, openNavigationTarget } from '../Planner/placeNavigation';
import { getCategoryIcon } from '../shared/categoryIcons';
import { NavigationMenu } from '../shared/NavigationMenu';
import { STATUS_META } from './collectionStatus';
import { dockStyle, type DockRect } from './detailDock';
import EntryTagsSection from './EntryTagsSection';
import { tripLine } from './libraryDates';
import {
  originPairs,
  type ListDetail,
  type ListOrigin,
  type ListPair,
  type TripDetail,
  type TripOrigin,
  type TripPair,
} from './libraryPairs';
import { listIcon } from './listIcons';
import { originName } from './originName';
import OriginNotesSection from './OriginNotesSection';
import PlaceActivitiesSection from './PlaceActivitiesSection';
import PlaceHistorySection from './PlaceHistorySection';
import PlaceLocationBadge from './PlaceLocationBadge';
import PlaceMediaSection from './PlaceMediaSection';
import StatusBadge from './StatusBadge';
import VisitsSection from './VisitsSection';

interface LibraryPlaceDetailProps {
  data: PlacesLibraryDetailResponse | null;
  loading: boolean;
  /** The place's own image, or the provider's photo for it. */
  cover: string | null;
  language: string;
  /** Where the sheet docks: over the list column in the split, centred otherwise. */
  anchorRect?: DockRect | null;
  onClose: () => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  onOpenTrip: (tripId: number, placeId: number) => void;
  /** Keeps the place in a list, from what the trip knows of it. */
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  /** Copies a saved place into a trip (the list's own copy flow). */
  onCopyToTrip: (collectionPlaceId: number) => void;
  /** A note was saved: read the place again. */
  onNotesSaved: () => void;
  t: TranslationFn;
}

function TripCard({
  origin,
  detail,
  entryName,
  language,
  onOpen,
  t,
}: {
  origin: TripOrigin;
  detail: TripDetail;
  entryName: string;
  language: string;
  onOpen: () => void;
  t: TranslationFn;
}) {
  const line = tripLine(origin, detail, language, t);
  const extras = detail.has_accommodation || detail.has_reservation || detail.info.name !== entryName;
  return (
    <button
      type="button"
      className="col-origin"
      onClick={onOpen}
      aria-label={`${t('collections.library.openTrip')}: ${originName(origin)}`}
    >
      <span className="col-origin-head">
        <span className="col-origin-ico">
          {origin.trip_cover ? (
            <img src={origin.trip_cover} alt="" className="col-origin-cover" />
          ) : (
            <Luggage size={15} />
          )}
        </span>
        <span className="col-origin-title">
          <span className="nm">{originName(origin)}</span>
          {line && <span className="sub">{line}</span>}
        </span>
        {origin.read_only && <span className="col-origin-tag">{t('collections.library.readOnly')}</span>}
        <ChevronRight size={16} className="col-origin-chev" />
      </span>
      {extras && (
        <span className="col-origin-chips">
          {detail.info.name !== entryName && (
            <span className="col-origin-chip">{t('collections.library.calledHere', { name: detail.info.name })}</span>
          )}
          {detail.has_accommodation && (
            <span className="col-origin-chip">
              <Hotel size={11} /> {t('collections.library.stay')}
            </span>
          )}
          {detail.has_reservation && (
            <span className="col-origin-chip">
              <Ticket size={11} /> {t('collections.library.booking')}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

function ListCard({
  origin,
  detail,
  entryName,
  compact,
  onOpen,
  t,
}: {
  origin: ListOrigin;
  detail: ListDetail;
  entryName: string;
  /** Beside the trips: the status under the name.  */
  compact: boolean;
  onOpen: () => void;
  t: TranslationFn;
}) {
  const extras = detail.labels.length > 0 || detail.rating.average != null || detail.info.name !== entryName;
  return (
    <button
      type="button"
      className="col-origin"
      onClick={onOpen}
      aria-label={`${t('collections.library.openList')}: ${originName(origin)}`}
    >
      <span className="col-origin-head">
        <span
          className="col-origin-ico col-origin-ico-list"
          style={{ ['--list' as string]: origin.collection_color || 'var(--accent)' }}
        >
          {createElement(listIcon(origin.collection_icon), { size: 15 })}
        </span>
        <span className="col-origin-title">
          <span className="nm">{originName(origin)}</span>
          {compact && (
            <span className="sub inline-flex items-center gap-1">
              {createElement(STATUS_META[origin.status].icon, {
                size: 12,
                strokeWidth: 2.4,
                style: { color: STATUS_META[origin.status].color },
              })}
              {t(STATUS_META[origin.status].labelKey)}
            </span>
          )}
        </span>
        {!compact && <StatusBadge status={origin.status} t={t} />}
        <ChevronRight size={16} className="col-origin-chev" />
      </span>
      {extras && (
        <span className="col-origin-chips">
          {detail.info.name !== entryName && (
            <span className="col-origin-chip">{t('collections.library.calledHere', { name: detail.info.name })}</span>
          )}
          {detail.labels.map((label) => (
            <span
              key={label.id}
              className="col-labelchip on static"
              style={{ ['--label' as string]: label.color || 'var(--accent)' }}
            >
              <span className="col-labelchip-dot" /> {label.name}
            </span>
          ))}
          {detail.rating.average != null && (
            <span className="col-origin-chip">
              <Star size={11} />{' '}
              {t('collections.library.rating', {
                rating: detail.rating.average.toFixed(1),
                count: detail.rating.count,
              })}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

type Entry = NonNullable<PlacesLibraryDetailResponse['entry']>;

/** The cover band: the picture or a gradient, the category, the close button and the name. */
function DetailCover({
  entry,
  cover,
  onClose,
  t,
}: {
  entry: Entry | null;
  cover: string | null;
  onClose: () => void;
  t: TranslationFn;
}) {
  const gradient = entry ? entry.key.length + entry.name.length : 0;
  return (
    <div className="col-detail-cover" style={cover ? undefined : { backgroundImage: entityGradient(gradient) }}>
      {cover && <img src={cover} alt="" />}
      <div className="col-detail-cover-scrim" />
      <div className="absolute end-[12px] start-[14px] top-[12px] z-[2] flex items-center gap-[8px]">
        {entry?.category && (
          <span
            className="col-detail-cover-cat min-w-0"
            style={{ ['--cat' as string]: entry.category.color || 'var(--accent)' }}
          >
            {createElement(getCategoryIcon(entry.category.icon ?? undefined), { size: 12, className: 'flex-none' })}
            <span className="truncate">{entry.category.name}</span>
          </span>
        )}
        <button type="button" className="col-detail-close ms-auto" onClick={onClose} aria-label={t('common.close')}>
          <X size={16} />
        </button>
      </div>
      {entry && (
        <div className="col-detail-head">
          <h2 className="col-detail-name">{entry.name}</h2>
          <PlaceLocationBadge address={entry.address} lat={entry.lat} lng={entry.lng} t={t} />
        </div>
      )}
    </div>
  );
}

/** The body: where it is, its description, then every trip and every list it sits in. */
function DetailBody({
  data,
  onNotesSaved,
  entry,
  trips,
  lists,
  description,
  language,
  onOpenTrip,
  onOpenList,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onNotesSaved: () => void;
  entry: Entry;
  trips: TripPair[];
  lists: ListPair[];
  description: string | undefined;
  language: string;
  onOpenTrip: (tripId: number, placeId: number) => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  t: TranslationFn;
}) {
  const paired = trips.length > 0 && lists.length > 0;
  return (
    <>
      {description && <div className="col-detail-md whitespace-pre-wrap">{description}</div>}
      {/* Trips and lists side by side when the place is in both, so neither is pushed below the fold. */}
      <div className={paired ? 'col-origin-pair' : 'contents'}>
        {trips.length > 0 && (
          <section className="col-detail-field">
            <div className="col-detail-label">
              <Luggage size={12} /> {t('collections.library.inTrips')}
            </div>
            {trips.map(({ origin, detail }) => (
              <TripCard
                key={origin.place_id}
                origin={origin}
                detail={detail}
                entryName={entry.name}
                language={language}
                onOpen={() => onOpenTrip(origin.trip_id, origin.place_id)}
                t={t}
              />
            ))}
          </section>
        )}
        {lists.length > 0 && (
          <section className="col-detail-field">
            <div className="col-detail-label">
              <Bookmark size={12} /> {t('collections.library.inLists')}
            </div>
            {lists.map(({ origin, detail }) => (
              <ListCard
                key={origin.collection_place_id}
                origin={origin}
                detail={detail}
                entryName={entry.name}
                compact={paired}
                onOpen={() => onOpenList(origin.collection_id, origin.collection_place_id)}
                t={t}
              />
            ))}
          </section>
        )}
      </div>
      <EntryTagsSection data={data} onChanged={onNotesSaved} t={t} />
      <OriginNotesSection data={data} onSaved={onNotesSaved} t={t} />
      <PlaceMediaSection entry={entry} t={t} />
      <VisitsSection entry={entry} language={language} t={t} />
      <PlaceActivitiesSection entry={entry} language={language} t={t} />
      <PlaceHistorySection entry={entry} language={language} t={t} />
    </>
  );
}

/** The footer: navigate there, save the trip's place to a list, copy the list's place to a trip. */
function DetailFooter({
  entry,
  trip,
  list,
  onSaveToList,
  onCopyToTrip,
  t,
}: {
  entry: Entry;
  trip: TripPair | undefined;
  list: ListPair | undefined;
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  onCopyToTrip: (collectionPlaceId: number) => void;
  t: TranslationFn;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLButtonElement>(null);
  const targets = getNavigationTargets({ name: entry.name, address: entry.address, lat: entry.lat, lng: entry.lng });
  const single = targets.length === 1 ? targets[0] : null;
  return (
    <div className="col-detail-footer">
      {targets.length > 0 && (
        <>
          <button
            ref={navRef}
            type="button"
            className="col-detail-btn"
            onClick={() => (single ? openNavigationTarget(single) : setNavOpen((o) => !o))}
          >
            <Navigation size={14} /> {single ? navigationTargetLabel(single, t) : t('inspector.navigation')}
          </button>
          {navOpen && <NavigationMenu targets={targets} anchor={navRef.current} onClose={() => setNavOpen(false)} />}
        </>
      )}
      <div className="col-detail-footer-spacer" />
      {trip && (
        <button type="button" className="col-detail-btn" onClick={() => onSaveToList(trip.origin, trip.detail)}>
          <BookmarkPlus size={14} /> {t('inspector.saveToCollection')}
        </button>
      )}
      {list && (
        <button type="button" className="col-detail-btn" onClick={() => onCopyToTrip(list.origin.collection_place_id)}>
          <Copy size={14} /> {t('collections.copyToTrip')}
        </button>
      )}
    </div>
  );
}

/**
 * One place of "All places" (PLC-08), in the same sheet a saved place opens in:
 * docked over the list column, cover and category on top, then every trip and list
 * the place sits in with what each keeps of it, so a note from a list and a day from
 * a trip are never mistaken for one another. The list stays as it was underneath.
 */
export default function LibraryPlaceDetail({
  data,
  loading,
  cover,
  language,
  anchorRect,
  onClose,
  onOpenList,
  onOpenTrip,
  onSaveToList,
  onCopyToTrip,
  onNotesSaved,
  t,
}: LibraryPlaceDetailProps): React.ReactElement {
  const entry = data?.entry ?? null;
  const { trips, lists, description } = originPairs(data);

  return (
    <div
      className={anchorRect ? 'col-detail docked' : 'col-detail'}
      style={dockStyle(anchorRect)}
      role="dialog"
      aria-label={entry?.name ?? t('collections.library.title')}
    >
      <DetailCover entry={entry} cover={cover} onClose={onClose} t={t} />
      <div className="col-detail-body">
        {loading && !entry && (
          <div className="flex justify-center py-6 text-content-faint">
            <Loader2 size={20} className="animate-spin" />
          </div>
        )}
        {entry && (
          <DetailBody
            data={data}
            onNotesSaved={onNotesSaved}
            entry={entry}
            trips={trips}
            lists={lists}
            description={description}
            language={language}
            onOpenTrip={onOpenTrip}
            onOpenList={onOpenList}
            t={t}
          />
        )}
      </div>
      {entry && (
        <DetailFooter
          entry={entry}
          trip={trips[0]}
          list={lists[0]}
          onSaveToList={onSaveToList}
          onCopyToTrip={onCopyToTrip}
          t={t}
        />
      )}
    </div>
  );
}
