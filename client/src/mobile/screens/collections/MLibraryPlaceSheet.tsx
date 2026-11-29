import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { BookmarkPlus, ChevronRight, Copy, Hotel, Loader2, Luggage, Navigation, Star, Ticket, X } from 'lucide-react';
import { createElement, useRef, useState } from 'react';
import { tripLine } from '../../../components/Collections/libraryDates';
import {
  originPairs,
  type ListPair,
  type TripDetail,
  type TripOrigin,
  type TripPair,
} from '../../../components/Collections/libraryPairs';
import { listIcon } from '../../../components/Collections/listIcons';
import { originName } from '../../../components/Collections/originName';
import PlaceLocationBadge from '../../../components/Collections/PlaceLocationBadge';
import {
  getNavigationTargets,
  navigationTargetLabel,
  openNavigationTarget,
} from '../../../components/Planner/placeNavigation';
import { NavigationMenu } from '../../../components/shared/NavigationMenu';
import type { TranslationFn } from '../../../types';
import { entityGradient } from '../../../utils/gradients';
import MSheet from '../../components/MSheet';
import { categoryMeta, STATUS_SPEC, tint, UNCATEGORIZED_META } from './collectionsMobileModel';
import './libraryCover.css';
import { Eyebrow } from './MCollSheetKit';
import MEntryTagsSection from './MEntryTagsSection';
import MOriginNotesSection from './MOriginNotesSection';
import MPlaceActivitiesSection from './MPlaceActivitiesSection';
import MPlaceHistorySection from './MPlaceHistorySection';
import MPlaceMediaSection from './MPlaceMediaSection';
import MVisitsSection from './MVisitsSection';

interface MLibraryPlaceSheetProps {
  open: boolean;
  data: PlacesLibraryDetailResponse | null;
  loading: boolean;
  cover: string | null;
  language: string;
  onClose: () => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  onOpenTrip: (tripId: number, placeId: number) => void;
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  onCopyToTrip: (collectionPlaceId: number) => void;
  /** A note was saved: read the place again. */
  onNotesSaved: () => void;
  t: TranslationFn;
}

const CARD = 'flex w-full flex-col gap-[9px] rounded-2xl border border-m-rowbr bg-m-sheet p-3 text-start';
const ICO = 'flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] bg-m-ic text-m-muted';
const CHIP =
  'inline-flex items-center gap-1 rounded-full border border-m-rowbr bg-m-ic px-[9px] py-[3px] text-caption font-semibold text-m-muted';
const ACTION =
  'flex flex-1 items-center justify-center gap-[6px] rounded-[13px] border border-m-rowbr bg-m-sheet px-2 py-[11px] text-caption font-semibold text-m-ink';

type Entry = NonNullable<PlacesLibraryDetailResponse['entry']>;

/** The cover band: the picture or a gradient, the category, the close button and the name. */
function SheetCover({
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
  const meta = categoryMeta(entry?.category) ?? UNCATEGORIZED_META;
  const gradient = entry ? entry.name.length + entry.key.length : 0;
  return (
    <div
      className="relative h-[150px] flex-none overflow-hidden"
      style={cover ? undefined : { backgroundImage: entityGradient(gradient) }}
    >
      {cover && <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <div className="m-libcover-scrim absolute inset-0" />
      <div className="absolute inset-x-3 top-3 flex items-center gap-2">
        {entry?.category && (
          <span
            className="inline-flex min-w-0 items-center gap-1 rounded-full bg-m-sheetop px-[10px] py-[3px] text-caption font-bold"
            style={{ color: meta.color }}
          >
            {createElement(meta.icon, { size: 12, className: 'flex-none' })}{' '}
            <span className="truncate">{entry.category.name}</span>
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="m-libcover-btn ms-auto flex h-8 w-8 items-center justify-center rounded-full"
        >
          <X size={16} />
        </button>
      </div>
      {entry && (
        <div className="absolute inset-x-4 bottom-3 min-w-0">
          <h2 dir="auto" className="m-libcover-name m-0 truncate text-title font-extrabold">
            {entry.name}
          </h2>
          <PlaceLocationBadge address={entry.address} lat={entry.lat} lng={entry.lng} t={t} />
        </div>
      )}
    </div>
  );
}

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
      className={CARD}
      onClick={onOpen}
      aria-label={`${t('collections.library.openTrip')}: ${originName(origin)}`}
    >
      <span className="flex items-center gap-[10px]">
        <span className={`${ICO} overflow-hidden`}>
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

/** A list the place is in: its status there, its labels and the list's vote. */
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
  const average = detail.rating.average;
  return (
    <button
      type="button"
      className={CARD}
      onClick={onOpen}
      aria-label={`${t('collections.library.openList')}: ${originName(origin)}`}
    >
      <span className="flex items-center gap-[10px]">
        <span
          className={ICO}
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
      {(detail.labels.length > 0 || average != null || renamed) && (
        <span className="flex flex-wrap gap-[6px]">
          {renamed && <span className={CHIP}>{t('collections.library.calledHere', { name: detail.info.name })}</span>}
          {detail.labels.map((label) => (
            <span key={label.id} className={CHIP}>
              <span className="h-2 w-2 rounded-full" style={{ background: label.color || 'var(--m-act)' }} />{' '}
              {label.name}
            </span>
          ))}
          {average != null && (
            <span className={CHIP}>
              <Star size={11} />{' '}
              {t('collections.library.rating', { rating: average.toFixed(1), count: detail.rating.count })}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

/** Navigate there, save the trip's place to a list, copy the list's place to a trip. */
function SheetActions({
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
  const navRef = useRef<HTMLButtonElement | null>(null);
  const targets = getNavigationTargets({ name: entry.name, address: entry.address, lat: entry.lat, lng: entry.lng });
  const single = targets.length === 1 ? targets[0] : null;
  return (
    <div className="mt-4 flex gap-2">
      {targets.length > 0 && (
        <>
          <button
            ref={navRef}
            type="button"
            className={ACTION}
            onClick={() => (single ? openNavigationTarget(single) : setNavOpen((o) => !o))}
          >
            <Navigation size={14} /> {single ? navigationTargetLabel(single, t) : t('inspector.navigation')}
          </button>
          {navOpen && (
            <NavigationMenu
              targets={targets}
              anchor={navRef.current}
              onClose={() => setNavOpen(false)}
              title={t('inspector.navigation')}
            />
          )}
        </>
      )}
      {trip && (
        <button type="button" className={ACTION} onClick={() => onSaveToList(trip.origin, trip.detail)}>
          <BookmarkPlus size={14} /> {t('inspector.saveToCollection')}
        </button>
      )}
      {list && (
        <button type="button" className={ACTION} onClick={() => onCopyToTrip(list.origin.collection_place_id)}>
          <Copy size={14} /> {t('collections.copyToTrip')}
        </button>
      )}
    </div>
  );
}

/** Where it is, its description, its trips and lists, and what to do with it. */
function SheetBody({
  entry,
  data,
  language,
  onOpenList,
  onOpenTrip,
  onSaveToList,
  onCopyToTrip,
  onNotesSaved,
  t,
}: Omit<MLibraryPlaceSheetProps, 'open' | 'loading' | 'cover' | 'onClose'> & { entry: Entry }) {
  const { trips, lists, description } = originPairs(data);
  return (
    <>
      {description && (
        <p dir="auto" className="m-0 mt-3 whitespace-pre-wrap text-body text-m-ink">
          {description}
        </p>
      )}
      {trips.length > 0 && (
        <>
          <Eyebrow className="mb-[6px] mt-4">{t('collections.library.inTrips').toUpperCase()}</Eyebrow>
          <div className="flex flex-col gap-2">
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
          </div>
        </>
      )}
      {lists.length > 0 && (
        <>
          <Eyebrow className="mb-[6px] mt-4">{t('collections.library.inLists').toUpperCase()}</Eyebrow>
          <div className="flex flex-col gap-2">
            {lists.map((pair) => (
              <ListCard
                key={pair.origin.collection_place_id}
                pair={pair}
                entryName={entry.name}
                onOpen={() => onOpenList(pair.origin.collection_id, pair.origin.collection_place_id)}
                t={t}
              />
            ))}
          </div>
        </>
      )}
      <MEntryTagsSection data={data} onChanged={onNotesSaved} t={t} />
      <MOriginNotesSection data={data} onSaved={onNotesSaved} t={t} />
      <MPlaceMediaSection entry={entry} t={t} />
      <MVisitsSection entry={entry} language={language} t={t} />
      <MPlaceActivitiesSection entry={entry} language={language} t={t} />
      <MPlaceHistorySection entry={entry} language={language} t={t} />
      <SheetActions
        entry={entry}
        trip={trips[0]}
        list={lists[0]}
        onSaveToList={onSaveToList}
        onCopyToTrip={onCopyToTrip}
        t={t}
      />
    </>
  );
}

/**
 * One place of "All places" on the phone (PLC-08): the sheet a list's place opens
 * in, with the cover, then every trip and list the place sits in and what each
 * keeps of it, and the things to do with it at the bottom.
 */
export default function MLibraryPlaceSheet({ open, loading, cover, onClose, ...rest }: MLibraryPlaceSheetProps) {
  const entry = rest.data?.entry ?? null;
  return (
    <MSheet open={open} onClose={onClose} ariaLabel={entry?.name ?? rest.t('collections.library.title')}>
      <SheetCover entry={entry} cover={cover} onClose={onClose} t={rest.t} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
        {loading && !entry && (
          <div className="flex justify-center py-10 text-m-faint">
            <Loader2 size={20} className="animate-spin" />
          </div>
        )}
        {entry && <SheetBody entry={entry} {...rest} />}
      </div>
    </MSheet>
  );
}
