import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { BookmarkPlus, Copy, Loader2, Navigation, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { originPairs, type TripDetail, type TripOrigin } from '../../../components/Collections/libraryPairs';
import PlaceRatingRow from '../../../components/Collections/PlaceRatingRow';
import { usePlaceEdit } from '../../../components/Collections/usePlaceEdit';
import { usePlaceRating } from '../../../components/Collections/usePlaceRating';
import { usePlaceSheet } from '../../../components/Collections/usePlaceSheet';
import { usePlaceTags } from '../../../components/Collections/usePlaceTags';
import { getNavigationTargets, openNavigationTarget } from '../../../components/Planner/placeNavigation';
import MarkdownText from '../../../components/shared/MarkdownText';
import { NavigationMenu } from '../../../components/shared/NavigationMenu';
import type { Category, TranslationFn } from '../../../types';
import MIconBtn from '../../components/MIconBtn';
import { SHEET_PRIMARY, SHEET_ROUND } from '../trip/sheets/MTripSheetUi';
import { FormSheetFooter } from '../trip/sheets/PlSheetChrome';
import MPlaceEditForm from './MPlaceEditForm';
import MPlaceOrigins from './MPlaceOrigins';
import MPlaceSheetShell from './MPlaceSheetShell';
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

/** Navigation and the available trip/list action. */
function Actions({
  entry,
  data,
  onSaveToList,
  onCopyToTrip,
  t,
}: {
  entry: Entry;
  data: PlacesLibraryDetailResponse | null;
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
  return (
    <>
      {targets.length > 0 && (
        <>
          <button
            ref={navRef}
            type="button"
            aria-label={t('inspector.navigation')}
            className={`${SHEET_PRIMARY} min-w-0 !flex-1 justify-center`}
            onClick={() => (single ? openNavigationTarget(single) : setNavOpen((o) => !o))}
          >
            <Navigation size={16} aria-hidden />
            <span className="truncate">{t('inspector.navigation')}</span>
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
        <button
          type="button"
          aria-label={t('inspector.saveToCollection')}
          className={targets.length ? SHEET_ROUND : SHEET_PRIMARY}
          onClick={() => onSaveToList(trip.origin, trip.detail)}
        >
          <BookmarkPlus size={16} aria-hidden /> {targets.length === 0 && t('inspector.saveToCollection')}
        </button>
      )}
      {list && (
        <button
          type="button"
          aria-label={t('collections.copyToTrip')}
          className={targets.length ? SHEET_ROUND : SHEET_PRIMARY}
          onClick={() => onCopyToTrip(list.origin.collection_place_id)}
        >
          <Copy size={16} aria-hidden /> {targets.length === 0 && t('collections.copyToTrip')}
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
  const renderControls = () =>
    entry &&
    edit.canEdit &&
    !edit.editing && (
      <MIconBtn variant="neutral" size={36} ariaLabel={t('common.edit')} onClick={edit.start}>
        <Pencil size={16} aria-hidden />
      </MIconBtn>
    );
  const renderEditFooter = () =>
    entry &&
    edit.editing && (
      <FormSheetFooter
        onCancel={edit.cancel}
        cancelLabel={t('common.cancel')}
        onSubmit={() => void edit.save()}
        submitLabel={t('common.save')}
        submitDisabled={edit.saving}
      />
    );
  return (
    <MPlaceSheetShell
      open={open}
      name={entry?.name ?? null}
      category={entry?.category}
      cover={cover}
      address={entry?.address}
      lat={entry?.lat}
      lng={entry?.lng}
      onClose={edit.editing ? edit.cancel : onClose}
      t={t}
      controls={renderControls()}
      editFooter={renderEditFooter()}
      footer={
        entry &&
        !edit.editing && (
          <Actions entry={entry} data={data} onSaveToList={onSaveToList} onCopyToTrip={onCopyToTrip} t={t} />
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
          <div className="mt-3 flex min-h-11 items-center rounded-xl bg-m-ic px-3 py-2">
            <PlaceRatingRow rating={rating} />
          </div>
          {description && (
            <MarkdownText className="mt-3 rounded-xl bg-m-ic px-3 py-2.5 text-control leading-snug text-m-ink">
              {description}
            </MarkdownText>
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
