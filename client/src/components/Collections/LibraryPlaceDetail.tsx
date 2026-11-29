import type { PlacesLibraryDetail, PlacesLibraryDetailResponse, PlacesLibraryOrigin } from '@trek/shared';
import {
  Bookmark,
  BookmarkPlus,
  ChevronRight,
  Copy,
  Hotel,
  Loader2,
  Luggage,
  MapPin,
  MapPinOff,
  Navigation,
  NotebookPen,
  Star,
  Ticket,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import type { TranslationFn } from '../../types';
import { entityGradient } from '../../utils/gradients';
import { getNavigationTargets, navigationTargetLabel, openNavigationTarget } from '../Planner/placeNavigation';
import { getCategoryIcon } from '../shared/categoryIcons';
import { NavigationMenu } from '../shared/NavigationMenu';
import { tripLine } from './libraryDates';
import { originName } from './LibraryOrigins';
import StatusBadge from './StatusBadge';

type TripOrigin = Extract<PlacesLibraryOrigin, { kind: 'trip' }>;
type ListOrigin = Extract<PlacesLibraryOrigin, { kind: 'list' }>;
type TripDetail = Extract<PlacesLibraryDetail, { kind: 'trip' }>;
type ListDetail = Extract<PlacesLibraryDetail, { kind: 'list' }>;

interface LibraryPlaceDetailProps {
  data: PlacesLibraryDetailResponse | null;
  loading: boolean;
  /** The place's own image, or the provider's photo for it. */
  cover: string | null;
  language: string;
  /** Where the sheet docks: over the list column in the split, centred otherwise. */
  anchorRect?: { left: number; width: number } | null;
  onClose: () => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  onOpenTrip: (tripId: number, placeId: number) => void;
  /** Keeps the place in a list, from what the trip knows of it. */
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  /** Copies a saved place into a trip (the list's own copy flow). */
  onCopyToTrip: (collectionPlaceId: number) => void;
  t: TranslationFn;
}

function Notes({ text, t }: { text: string | null; t: TranslationFn }) {
  if (!text?.trim()) return null;
  return (
    <span className="col-origin-notes">
      <span className="col-detail-label">
        <NotebookPen size={11} /> {t('collections.notes')}
      </span>
      <span className="txt">{text}</span>
    </span>
  );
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
          <Luggage size={15} />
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
      <Notes text={detail.notes} t={t} />
    </button>
  );
}

function ListCard({
  origin,
  detail,
  entryName,
  onOpen,
  t,
}: {
  origin: ListOrigin;
  detail: ListDetail;
  entryName: string;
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
        <span className="col-origin-ico">
          <Bookmark size={15} />
        </span>
        <span className="col-origin-title">
          <span className="nm">{originName(origin)}</span>
        </span>
        <StatusBadge status={origin.status} t={t} />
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
      <Notes text={detail.notes} t={t} />
    </button>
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
  t,
}: LibraryPlaceDetailProps): React.ReactElement {
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLButtonElement>(null);
  const entry = data?.entry ?? null;
  const CatIcon = getCategoryIcon(entry?.category?.icon ?? undefined);
  const targets = entry
    ? getNavigationTargets({ name: entry.name, address: entry.address, lat: entry.lat, lng: entry.lng })
    : [];
  const pairs =
    entry && data
      ? entry.origins.map((origin, i) => ({ origin, detail: data.details[i] })).filter((p) => p.detail)
      : [];
  const trips = pairs.filter(
    (p): p is { origin: TripOrigin; detail: TripDetail } => p.origin.kind === 'trip' && p.detail.kind === 'trip'
  );
  const lists = pairs.filter(
    (p): p is { origin: ListOrigin; detail: ListDetail } => p.origin.kind === 'list' && p.detail.kind === 'list'
  );
  const description = pairs.map((p) => p.detail.info.description).find((d) => d?.trim());
  const dockStyle = anchorRect
    ? { left: anchorRect.left, width: anchorRect.width, transform: 'none' as const }
    : undefined;

  return (
    <div
      className={`col-detail${anchorRect ? 'docked' : ''}`}
      style={dockStyle}
      role="dialog"
      aria-label={entry?.name ?? t('collections.library.title')}
    >
      <div
        className="col-detail-cover"
        style={
          cover ? undefined : { backgroundImage: entityGradient(entry ? entry.key.length + entry.name.length : 0) }
        }
      >
        {cover && <img src={cover} alt="" />}
        <div className="col-detail-cover-scrim" />
        <div className="absolute end-[12px] start-[14px] top-[12px] z-[2] flex items-center gap-[8px]">
          {entry?.category && (
            <span
              className="col-detail-cover-cat min-w-0"
              style={{ ['--cat' as string]: entry.category.color || 'var(--accent)' }}
            >
              <CatIcon size={12} className="flex-none" />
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
          </div>
        )}
      </div>

      <div className="col-detail-body">
        {loading && !entry ? (
          <div className="flex justify-center py-6 text-content-faint">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : (
          entry && (
            <>
              {(entry.address || entry.lat == null || entry.lng == null) && (
                <div className="col-detail-meta">
                  {entry.address && (
                    <span className="col-detail-addr">
                      <MapPin size={13} /> {entry.address}
                    </span>
                  )}
                  {(entry.lat == null || entry.lng == null) && (
                    <span className="col-detail-addr">
                      <MapPinOff size={13} className="text-warning" /> {t('places.noCoordinates')}
                    </span>
                  )}
                </div>
              )}
              {description && <div className="col-detail-md whitespace-pre-wrap">{description}</div>}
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
                      onOpen={() => onOpenList(origin.collection_id, origin.collection_place_id)}
                      t={t}
                    />
                  ))}
                </section>
              )}
            </>
          )
        )}
      </div>

      {entry && (
        <div className="col-detail-footer">
          {targets.length > 0 && (
            <>
              <button
                ref={navRef}
                type="button"
                className="col-detail-btn"
                onClick={() => (targets.length === 1 ? openNavigationTarget(targets[0]) : setNavOpen((o) => !o))}
              >
                <Navigation size={14} />{' '}
                {targets.length === 1 ? navigationTargetLabel(targets[0], t) : t('inspector.navigation')}
              </button>
              {navOpen && (
                <NavigationMenu targets={targets} anchor={navRef.current} onClose={() => setNavOpen(false)} />
              )}
            </>
          )}
          <div className="col-detail-footer-spacer" />
          {trips[0] && (
            <button
              type="button"
              className="col-detail-btn"
              onClick={() => onSaveToList(trips[0].origin, trips[0].detail)}
            >
              <BookmarkPlus size={14} /> {t('inspector.saveToCollection')}
            </button>
          )}
          {lists[0] && (
            <button
              type="button"
              className="col-detail-btn"
              onClick={() => onCopyToTrip(lists[0].origin.collection_place_id)}
            >
              <Copy size={14} /> {t('collections.copyToTrip')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
