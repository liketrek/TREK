import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { Bookmark, ChevronRight, Hotel, Luggage, Ticket } from 'lucide-react';
import { createElement } from 'react';
import { tripLine } from '../../../components/Collections/libraryDates';
import type { ListPair, TripPair } from '../../../components/Collections/libraryPairs';
import { listIcon } from '../../../components/Collections/listIcons';
import { originName } from '../../../components/Collections/originName';
import type { TranslationFn } from '../../../types';
import { STATUS_SPEC, tint } from './collectionsMobileModel';
import MPlaceCard, { M_ICO } from './MPlaceCard';

const ROW = 'flex w-full flex-col gap-[9px] rounded-[14px] border border-m-inbr bg-m-inner p-[10px] text-start';
const CHIP =
  'inline-flex items-center gap-1 rounded-full border border-m-rowbr bg-m-ic px-[9px] py-[3px] text-caption font-semibold text-m-muted';

type Entry = NonNullable<PlacesLibraryDetailResponse['entry']>;

/** A trip the place is in: its day or dates, whether it is only readable, and what the trip keeps. */
function TripCard({
  pair,
  entryName,
  language,
  onOpen,
  t,
}: {
  pair: TripPair;
  entryName: string;
  language: string;
  onOpen: () => void;
  t: TranslationFn;
}) {
  const { origin, detail } = pair;
  const line = tripLine(origin, detail, language, t);
  const renamed = detail.info.name !== entryName;
  return (
    <button
      type="button"
      className={ROW}
      onClick={onOpen}
      aria-label={`${t('collections.library.openTrip')}: ${originName(origin)}`}
    >
      <span className="flex items-center gap-[10px]">
        <span className={`${M_ICO} overflow-hidden`}>
          {origin.trip_cover ? (
            <img src={origin.trip_cover} alt="" className="h-full w-full object-cover" />
          ) : (
            <Luggage size={15} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate text-body font-bold text-m-ink">
            {originName(origin)}
          </span>
          {line && <span className="block truncate text-caption text-m-muted">{line}</span>}
        </span>
        {origin.read_only && <span className={CHIP}>{t('collections.library.readOnly')}</span>}
        <ChevronRight size={16} className="flex-none text-m-faint rtl:-scale-x-100" />
      </span>
      {(detail.has_accommodation || detail.has_reservation || renamed) && (
        <span className="flex flex-wrap gap-[6px]">
          {renamed && <span className={CHIP}>{t('collections.library.calledHere', { name: detail.info.name })}</span>}
          {detail.has_accommodation && (
            <span className={CHIP}>
              <Hotel size={11} /> {t('collections.library.stay')}
            </span>
          )}
          {detail.has_reservation && (
            <span className={CHIP}>
              <Ticket size={11} /> {t('collections.library.booking')}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

/** A list the place is in, with its status there. */
function ListCard({
  pair,
  entryName,
  onOpen,
  t,
}: {
  pair: ListPair;
  entryName: string;
  onOpen: () => void;
  t: TranslationFn;
}) {
  const { origin, detail } = pair;
  const status = STATUS_SPEC[origin.status];
  const renamed = detail.info.name !== entryName;
  return (
    <button
      type="button"
      className={ROW}
      onClick={onOpen}
      aria-label={`${t('collections.library.openList')}: ${originName(origin)}`}
    >
      <span className="flex items-center gap-[10px]">
        <span
          className={M_ICO}
          // The list's own colour, the one data-driven value of the tile.
          style={{
            color: origin.collection_color || 'var(--m-act)',
            background: `color-mix(in srgb, ${origin.collection_color || 'var(--m-act)'} 16%, var(--m-ic))`,
          }}
        >
          {createElement(listIcon(origin.collection_icon), { size: 15 })}
        </span>
        <span dir="auto" className="min-w-0 flex-1 truncate text-body font-bold text-m-ink">
          {originName(origin)}
        </span>
        <span
          className="inline-flex flex-none items-center gap-1 rounded-full px-[9px] py-[3px] text-caption font-bold"
          style={{ background: tint(status.color, '1f'), color: status.color }}
        >
          {createElement(status.icon, { size: 11 })} {t(status.labelKey)}
        </span>
        <ChevronRight size={16} className="flex-none text-m-faint rtl:-scale-x-100" />
      </span>
      {renamed && (
        <span className="flex flex-wrap gap-[6px]">
          {renamed && <span className={CHIP}>{t('collections.library.calledHere', { name: detail.info.name })}</span>}
        </span>
      )}
    </button>
  );
}

/**
 * Where the place is kept, in the overview of the one place view on the phone:
 * its lists and its trips, each a card that opens the place there.
 */
export default function MPlaceOrigins({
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
        <MPlaceCard icon={<Bookmark size={14} />} title={t('collections.library.inLists')} count={lists.length}>
          {lists.map((pair) => (
            <ListCard
              key={pair.origin.collection_place_id}
              pair={pair}
              entryName={entry.name}
              onOpen={() => onOpenList(pair.origin.collection_id, pair.origin.collection_place_id)}
              t={t}
            />
          ))}
        </MPlaceCard>
      )}
      {trips.length > 0 && (
        <MPlaceCard icon={<Luggage size={14} />} title={t('collections.library.inTrips')} count={trips.length}>
          {trips.map((pair) => (
            <TripCard
              key={pair.origin.place_id}
              pair={pair}
              entryName={entry.name}
              language={language}
              onOpen={() => onOpenTrip(pair.origin.trip_id, pair.origin.place_id)}
              t={t}
            />
          ))}
        </MPlaceCard>
      )}
    </>
  );
}
