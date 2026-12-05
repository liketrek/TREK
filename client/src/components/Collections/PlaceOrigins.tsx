import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { Bookmark, ChevronRight, Hotel, Luggage, Ticket } from 'lucide-react';
import { createElement } from 'react';
import type { TranslationFn } from '../../types';
import { STATUS_META } from './collectionStatus';
import { tripLine } from './libraryDates';
import type { ListDetail, ListOrigin, ListPair, TripDetail, TripOrigin, TripPair } from './libraryPairs';
import { listIcon } from './listIcons';
import { originName } from './originName';
import PlaceCard from './PlaceCard';

type Entry = NonNullable<PlacesLibraryDetailResponse['entry']>;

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
  onOpen,
  t,
}: {
  origin: ListOrigin;
  detail: ListDetail;
  entryName: string;
  onOpen: () => void;
  t: TranslationFn;
}) {
  const status = STATUS_META[origin.status];
  const extras = detail.info.name !== entryName;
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
          <span className="sub inline-flex items-center gap-1">
            {createElement(status.icon, { size: 12, strokeWidth: 2.4, style: { color: status.color } })}
            {t(status.labelKey)}
          </span>
        </span>
        <ChevronRight size={16} className="col-origin-chev" />
      </span>
      {extras && (
        <span className="col-origin-chips">
          {detail.info.name !== entryName && (
            <span className="col-origin-chip">{t('collections.library.calledHere', { name: detail.info.name })}</span>
          )}
        </span>
      )}
    </button>
  );
}

/**
 * Where the place is kept, in the overview of the one place view: its lists and
 * its trips, each a card that opens the place there.
 */
export default function PlaceOrigins({
  entry,
  trips,
  lists,
  language,
  onOpenTrip,
  onOpenList,
  t,
}: {
  entry: Entry;
  trips: TripPair[];
  lists: ListPair[];
  language: string;
  onOpenTrip: (tripId: number, placeId: number) => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  t: TranslationFn;
}) {
  return (
    <>
      {lists.length > 0 && (
        <PlaceCard icon={Bookmark} title={t('collections.library.inLists')} count={lists.length} rows>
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
        </PlaceCard>
      )}
      {trips.length > 0 && (
        <PlaceCard icon={Luggage} title={t('collections.library.inTrips')} count={trips.length} rows>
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
        </PlaceCard>
      )}
    </>
  );
}
