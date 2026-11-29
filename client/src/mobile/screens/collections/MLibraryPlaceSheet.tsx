import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { BookmarkPlus, Check, Copy, Loader2, Navigation, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { originPairs, type TripDetail, type TripOrigin } from '../../../components/Collections/libraryPairs';
import PlaceRatingRow from '../../../components/Collections/PlaceRatingRow';
import { usePlaceEdit, type PlaceEditState } from '../../../components/Collections/usePlaceEdit';
import { usePlaceRating } from '../../../components/Collections/usePlaceRating';
import { usePlaceSheet } from '../../../components/Collections/usePlaceSheet';
import { usePlaceTags } from '../../../components/Collections/usePlaceTags';
import { getNavigationTargets, openNavigationTarget } from '../../../components/Planner/placeNavigation';
import { NavigationMenu } from '../../../components/shared/NavigationMenu';
import type { Category, TranslationFn } from '../../../types';
import MPlaceEditForm from './MPlaceEditForm';
import MPlaceOrigins from './MPlaceOrigins';
import MPlaceSheetShell, { SHEET_ACTION } from './MPlaceSheetShell';
import MPlaceSheetTabs from './MPlaceSheetTabs';
import MPlaceTagsCard from './MPlaceTagsCard';

interface MLibraryPlaceSheetProps {
  open: boolean;
  data: PlacesLibraryDetailResponse | null;
  loading: boolean;
  cover: string | null;
  language: string;
  categories: Category[];
  onClose: () => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  onOpenTrip: (tripId: number, placeId: number) => void;
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  onCopyToTrip: (collectionPlaceId: number) => void;
  /** Something of the place was saved: read it again. */
  onNotesSaved: () => void;
  t: TranslationFn;
}

type Entry = NonNullable<PlacesLibraryDetailResponse['entry']>;

/** The bottom row: edit, get there, save the trip's place to a list, copy the list's place to a trip. */
function Actions({
  entry,
  data,
  edit,
  onSaveToList,
  onCopyToTrip,
  t,
}: {
  entry: Entry;
  data: PlacesLibraryDetailResponse | null;
  edit: PlaceEditState;
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  onCopyToTrip: (collectionPlaceId: number) => void;
  t: TranslationFn;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLButtonElement | null>(null);
  const { trips, lists } = originPairs(data);
  const trip = trips[0];
  const list = lists[0];
  const targets = getNavigationTargets({ name: entry.name, address: entry.address, lat: entry.lat, lng: entry.lng });
  const single = targets.length === 1 ? targets[0] : null;
  if (edit.editing) {
    return (
      <>
        <button type="button" onClick={edit.cancel} className={SHEET_ACTION}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={() => void edit.save()}
          disabled={edit.saving}
          className="flex flex-1 items-center justify-center gap-[6px] rounded-[13px] bg-m-act px-2 py-[11px] text-caption font-bold text-m-actfg"
        >
          <Check size={14} /> {t('common.save')}
        </button>
      </>
    );
  }
  return (
    <>
      {edit.canEdit && (
        <button
          type="button"
          onClick={edit.start}
          aria-label={t('common.edit')}
          className={`${SHEET_ACTION} !flex-none px-4`}
        >
          <Pencil size={14} />
        </button>
      )}
      {targets.length > 0 && (
        <>
          <button
            ref={navRef}
            type="button"
            aria-label={t('inspector.navigation')}
            className={`${SHEET_ACTION} !flex-none px-4`}
            onClick={() => (single ? openNavigationTarget(single) : setNavOpen((o) => !o))}
          >
            <Navigation size={14} />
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
      {trip && !list && (
        <button type="button" className={SHEET_ACTION} onClick={() => onSaveToList(trip.origin, trip.detail)}>
          <BookmarkPlus size={14} /> {t('inspector.saveToCollection')}
        </button>
      )}
      {list && (
        <button type="button" className={SHEET_ACTION} onClick={() => onCopyToTrip(list.origin.collection_place_id)}>
          <Copy size={14} /> {t('collections.copyToTrip')}
        </button>
      )}
    </>
  );
}

/**
 * One place of All places on the phone (PLC-08), in the one place view a list's
 * place opens too: the cover, the description, then the same tabs as on the
 * desktop, and the things to do with it in the bottom row.
 */
export default function MLibraryPlaceSheet({
  open,
  data,
  loading,
  cover,
  language,
  categories,
  onClose,
  onOpenList,
  onOpenTrip,
  onSaveToList,
  onCopyToTrip,
  onNotesSaved,
  t,
}: MLibraryPlaceSheetProps) {
  const entry = data?.entry ?? null;
  const { trips, lists, description } = originPairs(data);
  const sheet = usePlaceSheet({ data, onChanged: onNotesSaved, t });
  const tags = usePlaceTags({ data, onChanged: onNotesSaved, t });
  const edit = usePlaceEdit({ data, onSaved: onNotesSaved, t });
  const rating = usePlaceRating({ data, onChanged: onNotesSaved, t });
  return (
    <MPlaceSheetShell
      open={open}
      name={entry?.name ?? null}
      category={entry?.category}
      cover={cover}
      seed={entry ? entry.name.length + entry.key.length : 0}
      address={entry?.address}
      lat={entry?.lat}
      lng={entry?.lng}
      onClose={onClose}
      t={t}
      footer={
        entry && (
          <Actions
            entry={entry}
            data={data}
            edit={edit}
            onSaveToList={onSaveToList}
            onCopyToTrip={onCopyToTrip}
            t={t}
          />
        )
      }
    >
      {loading && !entry && (
        <div className="flex justify-center py-10 text-m-faint">
          <Loader2 size={20} className="animate-spin" />
        </div>
      )}
      {entry && edit.editing && <MPlaceEditForm edit={edit} categories={categories} t={t} />}
      {entry && !edit.editing && (
        <>
          <div className="mt-3 flex min-h-[46px] items-center rounded-[14px] border border-m-rowbr bg-m-sheet px-3 py-2">
            <PlaceRatingRow rating={rating} />
          </div>
          {description && (
            <p dir="auto" className="m-0 mt-3 whitespace-pre-wrap text-body text-m-ink">
              {description}
            </p>
          )}
          <MPlaceSheetTabs
            sheet={sheet}
            language={language}
            t={t}
            overview={
              <>
                <MPlaceTagsCard tags={tags} t={t} />
                <MPlaceOrigins
                  entry={entry}
                  trips={trips}
                  lists={lists}
                  language={language}
                  onOpenTrip={onOpenTrip}
                  onOpenList={onOpenList}
                  t={t}
                />
              </>
            }
          />
        </>
      )}
    </MPlaceSheetShell>
  );
}
