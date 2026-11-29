import type { CollectionLabel, CollectionLink, CollectionPlace, CollectionStatus } from '@trek/shared';
import { Camera, Check, Copy, ExternalLink, Loader2, Navigation, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { useNavigate } from 'react-router';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { originPairs } from '../../../components/Collections/libraryPairs';
import { useCollectionPlaceForm } from '../../../components/Collections/useCollectionPlaceForm';
import { useLibraryPlace } from '../../../components/Collections/useLibraryPlace';
import { usePlaceSheet } from '../../../components/Collections/usePlaceSheet';
import { usePlaceTags } from '../../../components/Collections/usePlaceTags';
import { getNavigationTargets, openNavigationTarget } from '../../../components/Planner/placeNavigation';
import { NavigationMenu } from '../../../components/shared/NavigationMenu';
import PlaceRating from '../../../components/shared/StarRating';
import { useTranslation } from '../../../i18n';
import { normalizeLinkUrl, STATUS_ORDER } from '../../../pages/collections/collectionsModel';
import type { Category, TranslationFn } from '../../../types';
import { placesPath } from '../../../utils/placesRoutes';
import { STATUS_SPEC } from './collectionsMobileModel';
import MCollCategoryPicker from './MCollCategoryPicker';
import MCollLinksEditor from './MCollLinksEditor';
import MCollLocationSearch from './MCollLocationSearch';
import { Eyebrow, INPUT_CLS, TEXTAREA_CLS } from './MCollSheetKit';
import MPlaceOrigins from './MPlaceOrigins';
import MPlaceSheetShell, { COVER_BTN, SHEET_ACTION } from './MPlaceSheetShell';
import MPlaceSheetTabs from './MPlaceSheetTabs';
import MPlaceTagsCard from './MPlaceTagsCard';

function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

type PlacePatch = {
  name?: string;
  description?: string | null;
  notes?: string | null;
  links?: CollectionLink[];
  category_id?: number | null;
  label_ids?: number[];
  image_url?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
};

interface MCollPlaceSheetProps {
  place: CollectionPlace | null;
  canEdit: boolean;
  canDelete: boolean;
  categories: Category[];
  labels: CollectionLabel[];
  onClose: () => void;
  onSetStatus: (status: CollectionStatus) => void;
  onSave: (patch: PlacePatch) => Promise<void>;
  onUploadImage?: (file: File) => Promise<void>;
  onCopyToTrip: () => void;
  onRemove: () => void;
  /** Cast/clear the current user's star vote (#1435); every member may vote. */
  onRate?: (rating: number | null) => Promise<void> | void;
  t: TranslationFn;
}

type Form = ReturnType<typeof useCollectionPlaceForm>;

/** The list's status of the place, two by two on a phone so every label keeps its room. */
function StatusGrid({
  status,
  canEdit,
  onSet,
  t,
}: {
  status: CollectionStatus;
  canEdit: boolean;
  onSet: (s: CollectionStatus) => void;
  t: TranslationFn;
}) {
  return (
    <div className="grid grid-cols-2 gap-[6px] wide:grid-cols-4">
      {STATUS_ORDER.map((s) => {
        const meta = STATUS_SPEC[s];
        const Icon = meta.icon;
        const on = status === s;
        return (
          <button
            key={s}
            type="button"
            disabled={!canEdit}
            onClick={() => onSet(s)}
            aria-pressed={on}
            className={
              on
                ? 'flex flex-1 items-center justify-center gap-[5px] rounded-[12px] bg-m-act py-[9px] text-caption font-bold text-m-actfg'
                : 'flex flex-1 items-center justify-center gap-[5px] rounded-[12px] border border-m-rowbr bg-m-sheetop py-[9px] text-caption font-bold text-m-ink'
            }
          >
            <Icon size={13} strokeWidth={2.2} style={on ? undefined : { color: meta.color }} />
            <span className="truncate">{t(meta.labelKey)}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The edit form: name with category, address (and a lookup without a position), description, links. */
function EditForm({ form, categories, t }: { form: Form; categories: Category[]; t: TranslationFn }) {
  return (
    <div className="flex flex-col pt-3">
      <Eyebrow className="mb-[6px]">{t('common.name').toUpperCase()}</Eyebrow>
      <MCollCategoryPicker
        variant="tile"
        categories={categories}
        value={form.categoryId}
        onChange={form.setCategoryId}
        t={t}
      >
        <input value={form.name} onChange={(e) => form.setName(e.target.value)} className={INPUT_CLS} />
      </MCollCategoryPicker>
      <Eyebrow className="mb-[6px] mt-[14px]">{t('places.formAddress').toUpperCase()}</Eyebrow>
      <input
        value={form.address}
        onChange={(e) => form.setAddress(e.target.value)}
        placeholder={t('places.formAddressPlaceholder')}
        className={INPUT_CLS}
      />
      {form.needsPosition && <MCollLocationSearch picked={form.positionPicked} onPick={form.pickPosition} t={t} />}
      <Eyebrow className="mb-[6px] mt-[14px]">{t('collections.description').toUpperCase()}</Eyebrow>
      <textarea
        rows={5}
        value={form.description}
        onChange={(e) => form.setDescription(e.target.value)}
        placeholder={t('collections.descriptionPlaceholder')}
        className={TEXTAREA_CLS}
      />
      <Eyebrow className="mb-[6px] mt-[14px]">{t('collections.links').toUpperCase()}</Eyebrow>
      <MCollLinksEditor links={form.links} onChange={form.setLinks} t={t} />
    </div>
  );
}

/** The bottom row: edit, get there, copy into a trip, take it off the list. */
function Actions({
  place,
  form,
  canEdit,
  canDelete,
  onCopyToTrip,
  onRemove,
  t,
}: {
  place: CollectionPlace;
  form: Form;
  canEdit: boolean;
  canDelete: boolean;
  onCopyToTrip: () => void;
  onRemove: () => void;
  t: TranslationFn;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLButtonElement | null>(null);
  const targets = getNavigationTargets(place);
  if (form.editing) {
    return (
      <>
        <button type="button" onClick={form.cancelEdit} className={SHEET_ACTION}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={() => void form.save()}
          disabled={form.saving}
          className="flex flex-1 items-center justify-center gap-[6px] rounded-[13px] bg-m-act px-2 py-[11px] text-caption font-bold text-m-actfg"
        >
          <Check size={14} /> {t('common.save')}
        </button>
      </>
    );
  }
  return (
    <>
      {canEdit && (
        <button
          type="button"
          onClick={() => form.setEditing(true)}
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
            onClick={() => (targets.length === 1 ? openNavigationTarget(targets[0]) : setNavOpen(true))}
          >
            <Navigation size={14} />
          </button>
          {navOpen && (
            <NavigationMenu
              targets={targets}
              anchor={navRef.current}
              onClose={() => setNavOpen(false)}
              title={t('inspector.openWith')}
            />
          )}
        </>
      )}
      <button type="button" onClick={onCopyToTrip} className={SHEET_ACTION}>
        <Copy size={14} /> {t('collections.copyToTrip')}
      </button>
      {canDelete && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('collections.removeFromList')}
          className={`${SHEET_ACTION} !flex-none px-4 text-danger`}
        >
          <Trash2 size={14} />
        </button>
      )}
    </>
  );
}

/**
 * A place of a list on the phone, in the one place view All places opens too:
 * the same cover, then the list's status and votes, the description and links,
 * then the same tabs (where it is kept and its tags, notes, tours and bookings,
 * pictures, changes) and the things to do with it in the bottom row.
 */
export default function MCollPlaceSheet({
  place,
  canEdit,
  canDelete,
  categories,
  labels,
  onClose,
  onSetStatus,
  onSave,
  onUploadImage,
  onCopyToTrip,
  onRemove,
  onRate,
  t,
}: MCollPlaceSheetProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();
  const { language } = useTranslation();
  // The list's own change (status, votes, an edit, a remote one) shows in the tabs too.
  const library = useLibraryPlace('list', place?.id ?? null, place);
  const { reload } = library;
  const save = async (patch: PlacePatch) => {
    await onSave(patch);
    reload();
  };
  const form = useCollectionPlaceForm({
    place,
    labels,
    onSave: save,
    onUploadImage,
    t,
    normalizeLinkUrl,
    holdLastPlace: true,
    dropPhotoOnPlaceUpdate: true,
  });
  const sheet = usePlaceSheet({ data: library.data, onChanged: reload, t });
  const tags = usePlaceTags({ data: library.data, onChanged: reload, t });
  const held = form.shown;
  const entry = library.data?.entry ?? null;
  const { trips, lists } = originPairs(library.data);

  return (
    <MPlaceSheetShell
      open={place != null}
      name={held?.name ?? null}
      category={held?.category?.name ? { ...held.category, name: held.category.name } : null}
      cover={form.cover}
      seed={held?.id ?? 0}
      // While editing, the form's address and position fields stand for them (#1870).
      address={form.editing ? null : held?.address}
      lat={form.editing ? null : held?.lat}
      lng={form.editing ? null : held?.lng}
      onClose={onClose}
      t={t}
      controls={
        held &&
        canEdit &&
        onUploadImage && (
          <>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,.heic,.heif"
              className="hidden"
              onChange={form.handleImagePick}
            />
            {held.image_url && !form.imgBusy && (
              <button
                type="button"
                onClick={form.handleImageRemove}
                aria-label={t('places.removeImage')}
                className={COVER_BTN}
              >
                <Trash2 size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!form.imgBusy) imageInputRef.current?.click();
              }}
              aria-label={held.image_url ? t('places.changeImage') : t('places.uploadImage')}
              className={COVER_BTN}
            >
              {form.imgBusy ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
            </button>
          </>
        )
      }
      footer={
        held && (
          <Actions
            place={held}
            form={form}
            canEdit={canEdit}
            canDelete={canDelete}
            onCopyToTrip={onCopyToTrip}
            onRemove={onRemove}
            t={t}
          />
        )
      }
    >
      {held && form.editing && <EditForm form={form} categories={categories} t={t} />}
      {held && !form.editing && (
        <>
          <div className="mt-3">
            <StatusGrid status={held.status} canEdit={canEdit} onSet={onSetStatus} t={t} />
          </div>
          {/* Collaborative rating (#1435): tap a star to cast or clear your vote. */}
          {onRate && (
            <div className="mt-3 flex min-h-[46px] items-center rounded-[14px] border border-m-rowbr bg-m-sheet px-3 py-2">
              <PlaceRating ratings={held.ratings ?? []} ratingAvg={held.rating_avg} onRate={onRate} size={18} />
            </div>
          )}
          {held.description && (
            <div className="collab-note-md mt-3 text-body leading-[1.55] text-m-ink">
              <Markdown remarkPlugins={[remarkGfm, remarkBreaks]}>{held.description}</Markdown>
            </div>
          )}
          {held.links && held.links.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-[6px]">
              {held.links.map((l, i) => (
                <a
                  key={i}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-[5px] rounded-full border border-m-rowbr bg-m-sheet px-3 py-[7px] text-caption font-semibold text-m-ink"
                >
                  <ExternalLink size={13} className="text-m-muted" /> {l.label || linkHost(l.url)}
                </a>
              ))}
            </div>
          )}
          <MPlaceSheetTabs
            sheet={sheet}
            language={language}
            t={t}
            overview={
              entry && (
                <>
                  <MPlaceTagsCard tags={tags} t={t} />
                  <MPlaceOrigins
                    entry={entry}
                    trips={trips}
                    lists={lists}
                    language={language}
                    onOpenTrip={(tripId, placeId) => void navigate(`/trips/${tripId}?place=${placeId}`)}
                    onOpenList={(collectionId, placeId) =>
                      void navigate(`${placesPath(collectionId)}?place=${placeId}`)
                    }
                    t={t}
                  />
                </>
              )
            }
          />
        </>
      )}
    </MPlaceSheetShell>
  );
}
