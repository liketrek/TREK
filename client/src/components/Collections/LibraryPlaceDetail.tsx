import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { BookmarkPlus, Check, Copy, Loader2, Navigation, Pencil } from 'lucide-react';
import React, { createElement, useId, useRef, useState } from 'react';
import type { Category, TranslationFn } from '../../types';
import { entityGradient } from '../../utils/gradients';
import { getNavigationTargets, navigationTargetLabel, openNavigationTarget } from '../Planner/placeNavigation';
import { getCategoryIcon } from '../shared/categoryIcons';
import { DialogShell } from '../shared/DialogShell';
import MarkdownText from '../shared/MarkdownText';
import { NavigationMenu } from '../shared/NavigationMenu';
import { Tooltip } from '../shared/Tooltip';
import { originPairs, type ListPair, type TripDetail, type TripOrigin, type TripPair } from './libraryPairs';
import PlaceEditForm from './PlaceEditForm';
import PlaceLocationBadge from './PlaceLocationBadge';
import PlaceOrigins from './PlaceOrigins';
import PlaceRatingRow from './PlaceRatingRow';
import './placeSheet.css';
import PlaceSheetTabs from './PlaceSheetTabs';
import PlaceTagsCard from './PlaceTagsCard';
import { usePlaceEdit, type PlaceEditState } from './usePlaceEdit';
import { usePlaceRating } from './usePlaceRating';
import { usePlaceSheet } from './usePlaceSheet';
import { usePlaceTags } from './usePlaceTags';

interface LibraryPlaceDetailProps {
  data: PlacesLibraryDetailResponse | null;
  loading: boolean;
  /** The place's own image, or the provider's photo for it. */
  cover: string | null;
  language: string;
  categories: Category[];
  /** True while a dialog opened from here is open: Escape and the backdrop leave this one alone. */
  blocked?: boolean;
  onClose: () => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  onOpenTrip: (tripId: number, placeId: number) => void;
  /** Keeps the place in a list, from what the trip knows of it. */
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  /** Copies a saved place into a trip (the list's own copy flow). */
  onCopyToTrip: (collectionPlaceId: number) => void;
  /** Something of the place was saved: read it again. */
  onNotesSaved: () => void;
  t: TranslationFn;
}

type Entry = NonNullable<PlacesLibraryDetailResponse['entry']>;

/** The cover band: the picture or a gradient, the category and the name. */
function DetailCover({
  entry,
  cover,
  labelId,
  t,
}: {
  entry: Entry | null;
  cover: string | null;
  labelId: string;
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
      </div>
      {entry && (
        <div className="col-detail-head">
          <h2 id={labelId} className="col-detail-name">
            {entry.name}
          </h2>
          <PlaceLocationBadge address={entry.address} lat={entry.lat} lng={entry.lng} t={t} />
        </div>
      )}
    </div>
  );
}

/** The footer: edit, navigate there, save the trip's place to a list, copy the list's place to a trip. */
function DetailFooter({
  entry,
  trip,
  list,
  edit,
  onSaveToList,
  onCopyToTrip,
  t,
}: {
  entry: Entry;
  trip: TripPair | undefined;
  list: ListPair | undefined;
  edit: PlaceEditState;
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  onCopyToTrip: (collectionPlaceId: number) => void;
  t: TranslationFn;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLButtonElement>(null);
  const targets = getNavigationTargets({ name: entry.name, address: entry.address, lat: entry.lat, lng: entry.lng });
  const single = targets.length === 1 ? targets[0] : null;
  if (edit.editing) {
    return (
      <div className="col-detail-footer">
        <div className="col-detail-footer-spacer" />
        <button type="button" onClick={edit.cancel} className="col-detail-btn">
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={() => void edit.save()}
          disabled={edit.saving}
          className="col-detail-btn primary"
        >
          <Check size={14} /> {t('common.save')}
        </button>
      </div>
    );
  }
  return (
    <div className="col-detail-footer">
      {edit.canEdit && (
        <Tooltip label={t('common.edit')}>
          <button type="button" onClick={edit.start} aria-label={t('common.edit')} className="place-icon-btn">
            <Pencil size={15} />
          </button>
        </Tooltip>
      )}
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
      {trip && !list && (
        <button
          type="button"
          className="col-detail-btn"
          aria-label={t('inspector.saveToCollection')}
          onClick={() => onSaveToList(trip.origin, trip.detail)}
        >
          <BookmarkPlus size={14} /> {t('inspector.saveToCollectionShort')}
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
 * One place of All places (PLC-08) in the one place view a list opens too: a wide
 * dialog with the place on the start side (cover, name, where it is, what it is,
 * the things to do with it) and its tabs beside it. The overview names every trip
 * and list it sits in and the tags they give it; the other tabs hold its notes,
 * tours and bookings, pictures and files, and its changes.
 */
export default function LibraryPlaceDetail({
  data,
  loading,
  cover,
  language,
  categories,
  blocked,
  onClose,
  onOpenList,
  onOpenTrip,
  onSaveToList,
  onCopyToTrip,
  onNotesSaved,
  t,
}: LibraryPlaceDetailProps): React.ReactElement {
  const labelId = useId();
  const entry = data?.entry ?? null;
  const { trips, lists, description } = originPairs(data);
  const sheet = usePlaceSheet({ data, onChanged: onNotesSaved, t });
  const tags = usePlaceTags({ data, onChanged: onNotesSaved, t });
  const edit = usePlaceEdit({ data, onSaved: onNotesSaved, t });
  const rating = usePlaceRating({ data, onChanged: onNotesSaved, t });

  return (
    <DialogShell
      onClose={onClose}
      labelledBy={labelId}
      width="wide"
      blocked={blocked}
      header={null}
      bodyClassName="trek-dash place-sheet"
      discardGuard={edit.editing ? edit.draft : undefined}
    >
      <aside className="place-aside">
        <DetailCover entry={entry} cover={cover} labelId={labelId} t={t} />
        <div className="place-aside-body">
          {entry && !edit.editing && <PlaceRatingRow rating={rating} />}
          {loading && !entry && (
            <div className="flex justify-center py-6 text-content-faint">
              <Loader2 size={20} className="animate-spin" />
            </div>
          )}
          {edit.editing ? (
            <PlaceEditForm edit={edit} categories={categories} t={t} />
          ) : (
            description && <MarkdownText className="col-detail-md">{description}</MarkdownText>
          )}
        </div>
        {entry && (
          <DetailFooter
            entry={entry}
            trip={trips[0]}
            list={lists[0]}
            edit={edit}
            onSaveToList={onSaveToList}
            onCopyToTrip={onCopyToTrip}
            t={t}
          />
        )}
      </aside>
      <PlaceSheetTabs
        sheet={sheet}
        onClose={onClose}
        language={language}
        t={t}
        overview={
          entry && (
            <>
              <PlaceTagsCard tags={tags} t={t} />
              <PlaceOrigins
                entry={entry}
                trips={trips}
                lists={lists}
                language={language}
                onOpenTrip={onOpenTrip}
                onOpenList={onOpenList}
                t={t}
              />
            </>
          )
        }
      />
    </DialogShell>
  );
}
