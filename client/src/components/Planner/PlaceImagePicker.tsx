import type { PlacePhotoCandidate } from '@trek/shared';
import { Check, ImageOff, ImagePlus, Loader2 } from 'lucide-react';
import React, { useRef, useState } from 'react';
import type { TranslationFn, TripFile } from '../../types';
import { normalizeImageFile } from '../../utils/convertHeic';
import { Tooltip } from '../shared/Tooltip';
import { offersPictures, type ChosenImage } from './placeImageChoice';
import { creditOf } from './placePhotoCredit';
import { useAttachedImage } from './useAttachedImage';

/** The place's own pictures beside the sources' ones: what it has, what it can get, what waits for the save. */
export interface PlaceImageOwn {
  /** The picture the place has now; null on a new place or one without. */
  currentUrl: string | null;
  /** The attached file that picture was made from, by name; missing where none is known. */
  currentName?: string | null;
  /** Images attached to the place that can stand as its picture. */
  attached: TripFile[];
  /** The picture from the device that waits for the save, as a preview. */
  pendingPreview: string | null;
  /** False where the user may not upload files; the upload tile is then left out. */
  canUpload: boolean;
  onUpload: (file: File) => void;
  onPickAttached: (file: TripFile) => void;
  onRemove: () => void;
}

interface PlaceImagePickerProps {
  /** What the sources know, as found for the place; empty while they load or when there are none. */
  photos: PlacePhotoCandidate[];
  chosen: ChosenImage;
  onPickUrl: (url: string | null) => void;
  /** Left out where only the sources' pictures are offered. */
  own?: PlaceImageOwn;
  /** On a white card, with the app's tooltips in place of the native ones. */
  dialog?: boolean;
  mobile?: boolean;
  t: TranslationFn;
}

const TILE = 'group relative block aspect-square w-full overflow-hidden rounded-lg transition-shadow';

function ring(selected: boolean, dialog: boolean): string {
  if (selected)
    return `ring-2 ring-accent ring-offset-2 ${dialog ? 'ring-offset-surface-card' : 'ring-offset-surface-secondary'}`;
  return 'ring-1 ring-edge hover:ring-content-muted';
}

function Picked(): React.ReactElement {
  return (
    <span className="absolute end-1 top-1 rounded-full bg-accent p-0.5 shadow-card">
      <Check className="h-2.5 w-2.5 text-accent-on" />
    </span>
  );
}

/** What the credit line under the grid says: a source's photo with its author and licence, or the place's own. */
type Credit = { kind: 'photo'; photo: PlacePhotoCandidate } | { kind: 'own'; label: string } | null;

/**
 * The one place a place's picture is chosen, in the editor: a tile to upload
 * one from the device, the picture it has now, the images attached to it and
 * the pictures its sources know. The chosen tile is ringed and ticked; a
 * second tap on a source's photo lets go of it, and "Remove image" lets go of
 * a pick, or drops the picture the place has when that is the chosen one.
 * Nothing is sent before the form is saved.
 */
export default function PlaceImagePicker({
  photos,
  chosen,
  onPickUrl,
  own,
  dialog = false,
  mobile = false,
  t,
}: PlaceImagePickerProps): React.ReactElement | null {
  const [hovered, setHovered] = useState<Credit>(null);
  const current = currentWithoutPhoto(own, photos);
  const attached = own?.attached ?? [];
  if (!offersPictures(photos, own)) return null;

  const removable = !!own && chosen.kind !== 'none';
  const choice = creditFor(chosen, photos, attached, own, t);
  // Beside "Remove image" stands the picture it acts on; the other tiles are named in tooltips there.
  const shown = removable ? choice : (hovered ?? choice);
  const tips = dialog && removable;
  const currentLabel = currentLabelOf(own, t);
  const upload = own?.canUpload && (
    <UploadTile
      own={own}
      selected={chosen.kind === 'upload'}
      dialog={dialog}
      mobile={mobile}
      onHover={(on) => setHovered(on ? { kind: 'own', label: t('places.image.own') } : null)}
      t={t}
    />
  );
  const showUploadRow = mobile && !own?.pendingPreview;

  const renderGallery = () => {
    const showTiles = Boolean(current || attached.length || photos.length || (upload && !showUploadRow));
    return (
      <>
        {showTiles && (
          <div className={`grid grid-cols-3 gap-1.5 ${showUploadRow && upload ? 'mt-2' : ''}`}>
            {!showUploadRow && upload}
            {current && (
              <CurrentTile
                src={current}
                label={currentLabel}
                selected={chosen.kind === 'current'}
                onPick={() => (chosen.kind === 'current' ? own?.onRemove() : onPickUrl(current))}
                onHover={(on) => setHovered(on ? { kind: 'own', label: currentLabel } : null)}
                dialog={dialog}
                tips={tips}
                t={t}
              />
            )}
            {attached.map((file) => (
              <AttachedTile
                key={file.id}
                file={file}
                selected={chosen.kind === 'attached' && chosen.fileId === file.id}
                onPick={() => own?.onPickAttached(file)}
                onHover={(on) => setHovered(on ? { kind: 'own', label: file.original_name } : null)}
                dialog={dialog}
                tips={tips}
              />
            ))}
            {photos.map((photo) => (
              <PhotoTile
                key={photo.key}
                photo={photo}
                selected={photo.url === chosenPhotoUrl(chosen, own)}
                onPick={chosen.kind === 'current' && photo.url === own?.currentUrl ? own.onRemove : onPickUrl}
                onHover={(on) => setHovered(on ? { kind: 'photo', photo } : null)}
                dialog={dialog}
                tips={tips}
                t={t}
              />
            ))}
          </div>
        )}
      </>
    );
  };

  return (
    <>
      {showUploadRow && upload}
      {renderGallery()}
      {(shown || removable) && (
        <CreditLine shown={shown} onRemove={removable ? own?.onRemove : undefined} dialog={dialog} t={t} />
      )}
    </>
  );
}

/** The picture the place has now, named by its file where that is known. */
function CurrentTile({
  src,
  label,
  selected,
  onPick,
  onHover,
  dialog,
  tips,
  t,
}: {
  src: string;
  label: string;
  selected: boolean;
  onPick: () => void;
  onHover: (on: boolean) => void;
  dialog: boolean;
  tips: boolean;
  t: TranslationFn;
}): React.ReactElement {
  return (
    <Tooltip label={label} placement="top" disabled={!tips}>
      <button
        type="button"
        onClick={onPick}
        aria-pressed={selected}
        aria-label={t('places.image.current')}
        onMouseEnter={() => onHover(true)}
        onMouseLeave={() => onHover(false)}
        className={`${TILE} ${ring(selected, dialog)}`}
      >
        <img src={src} alt="" className="h-full w-full object-cover" />
        {selected && <Picked />}
      </button>
    </Tooltip>
  );
}

/** The tile that takes a picture from the device, or shows the one waiting for the save. */
function UploadTile({
  own,
  selected,
  dialog,
  mobile,
  onHover,
  t,
}: {
  own: PlaceImageOwn;
  selected: boolean;
  dialog: boolean;
  mobile: boolean;
  onHover: (on: boolean) => void;
  t: TranslationFn;
}): React.ReactElement {
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReading(true);
    try {
      own.onUpload(await normalizeImageFile(file));
    } finally {
      setReading(false);
    }
  };
  const preview = own.pendingPreview;
  return (
    <>
      {mobile && !preview ? (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={reading}
          aria-busy={reading}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-m-rowbr bg-m-sheetop px-3 py-2 text-start text-control font-medium text-m-ink disabled:opacity-60"
        >
          {reading ? (
            <Loader2 size={17} className="shrink-0 animate-spin text-m-muted" aria-hidden />
          ) : (
            <ImagePlus size={17} className="shrink-0 text-m-muted" aria-hidden />
          )}
          {t('places.uploadImage')}
        </button>
      ) : (
        <Tooltip label={t('places.uploadImage')} placement="top">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={reading}
            aria-pressed={selected}
            aria-label={t('places.uploadImage')}
            className={`${TILE} ${ring(selected, dialog)} ${preview ? '' : dialog ? 'border border-dashed border-edge bg-surface-input hover:bg-surface-hover' : 'border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)]'}`}
            onMouseEnter={() => onHover(!!preview)}
            onMouseLeave={() => onHover(false)}
          >
            {preview ? (
              <>
                <img src={preview} alt="" className="h-full w-full object-cover" />
                {selected && <Picked />}
              </>
            ) : (
              // Icon only: the tooltip and the button's name say what it does.
              <span className="flex h-full w-full items-center justify-center">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-surface-card text-content-muted shadow-sm transition-transform duration-150 group-hover:scale-105 group-hover:text-content">
                  {reading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-5 w-5" strokeWidth={1.9} />
                  )}
                </span>
              </span>
            )}
          </button>
        </Tooltip>
      )}
      <input ref={fileRef} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={(e) => void pick(e)} />
    </>
  );
}

/** Who the chosen picture is from, and the way to let go of it. */
function CreditLine({
  shown,
  onRemove,
  dialog,
  t,
}: {
  shown: Credit;
  onRemove?: () => void;
  dialog: boolean;
  t: TranslationFn;
}): React.ReactElement {
  return (
    <div
      className={`${dialog ? 'mt-2' : 'mt-1.5'} flex min-w-0 items-center gap-2 text-caption leading-tight text-content-faint`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {shown?.kind === 'photo' && <PhotoCredit photo={shown.photo} />}
        {shown?.kind === 'own' && <span className="min-w-0 truncate">{shown.label}</span>}
      </span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex flex-none items-center gap-1 rounded-md px-1.5 py-0.5 text-content-muted transition-colors hover:bg-surface-hover hover:text-content"
        >
          <ImageOff className="h-3 w-3" />
          {t('places.removeImage')}
        </button>
      )}
    </div>
  );
}

/** The picture the place has, unless a source's photo already stands for it in the grid. */
function currentWithoutPhoto(own: PlaceImageOwn | undefined, photos: PlacePhotoCandidate[]): string | null {
  const url = own?.currentUrl ?? null;
  return photos.some((p) => p.url === url) ? null : url;
}

/** What the picture the place has goes by: its file's name where that is known. */
function currentLabelOf(own: PlaceImageOwn | undefined, t: TranslationFn): string {
  return own?.currentName ?? t('places.image.current');
}

/** The source's photo that is chosen: a fresh pick, or the picture the place has when it came from there. */
function chosenPhotoUrl(chosen: ChosenImage, own: PlaceImageOwn | undefined): string | null {
  if (chosen.kind === 'url') return chosen.url;
  return chosen.kind === 'current' ? (own?.currentUrl ?? null) : null;
}

/** The credit line for the chosen tile: a source's photo, the place's own picture, or nothing to say. */
function creditFor(
  chosen: ChosenImage,
  photos: PlacePhotoCandidate[],
  attached: TripFile[],
  own: PlaceImageOwn | undefined,
  t: TranslationFn
): Credit {
  const chosenPhoto = photos.find((p) => p.url === chosenPhotoUrl(chosen, own));
  if (chosenPhoto) return { kind: 'photo', photo: chosenPhoto };
  if (chosen.kind === 'current') return { kind: 'own', label: currentLabelOf(own, t) };
  if (chosen.kind === 'upload') return { kind: 'own', label: t('places.image.own') };
  if (chosen.kind === 'attached') {
    const file = attached.find((f) => f.id === chosen.fileId);
    if (file) return { kind: 'own', label: file.original_name };
  }
  if (chosen.kind === 'none' && own?.currentUrl) return { kind: 'own', label: t('places.image.none') };
  // A chosen picture without a tile, such as a photo its source no longer lists, borrows no other's credit.
  if (own && chosen.kind !== 'none') return null;
  return photos[0] ? { kind: 'photo', photo: photos[0] } : null;
}

function PhotoTile({
  photo,
  selected,
  onPick,
  onHover,
  dialog,
  tips,
  t,
}: {
  photo: PlacePhotoCandidate;
  selected: boolean;
  onPick: (url: string | null) => void;
  onHover: (on: boolean) => void;
  dialog: boolean;
  tips: boolean;
  t: TranslationFn;
}): React.ReactElement {
  const credit = creditOf(photo);
  const label = photo.license ? `${credit}, ${photo.license}` : credit;
  return (
    <Tooltip label={label} placement="top" disabled={!tips}>
      <button
        type="button"
        onClick={() => onPick(selected ? null : photo.url)}
        onMouseEnter={() => onHover(true)}
        onMouseLeave={() => onHover(false)}
        onFocus={() => onHover(true)}
        onBlur={() => onHover(false)}
        aria-pressed={selected}
        aria-label={`${t('places.details.pickImage')}: ${credit}`}
        title={dialog ? undefined : label}
        className={`${TILE} ${ring(selected, dialog)}`}
      >
        <img
          src={photo.url}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
        />
        {selected && <Picked />}
      </button>
    </Tooltip>
  );
}

/** An image attached to the place, loaded through the authenticated file route. */
function AttachedTile({
  file,
  selected,
  onPick,
  onHover,
  dialog,
  tips,
}: {
  file: TripFile;
  selected: boolean;
  onPick: () => void;
  onHover: (on: boolean) => void;
  dialog: boolean;
  tips: boolean;
}): React.ReactElement {
  const src = useAttachedImage(file.url);
  return (
    <Tooltip label={file.original_name} placement="top" disabled={!tips}>
      <button
        type="button"
        onClick={onPick}
        onMouseEnter={() => onHover(true)}
        onMouseLeave={() => onHover(false)}
        onFocus={() => onHover(true)}
        onBlur={() => onHover(false)}
        aria-pressed={selected}
        aria-label={file.original_name}
        title={dialog ? undefined : file.original_name}
        className={`${TILE} bg-surface-card ${ring(selected, dialog)}`}
      >
        {src && <img src={src} alt="" className="h-full w-full object-cover" />}
        {selected && <Picked />}
      </button>
    </Tooltip>
  );
}

/**
 * Author and licence of the source's photo in play, each linked to its page.
 *
 * Not decoration: Commons images are largely CC BY / CC BY-SA, and reusing one
 * without naming its author does not satisfy those terms. When a source hands
 * us no author (Google), we say where it came from rather than inventing one.
 */
export function PhotoCredit({ photo }: { photo: PlacePhotoCandidate }): React.ReactElement {
  const credit = creditOf(photo);
  return (
    <>
      <span className="min-w-0 truncate">
        {photo.sourceUrl ? (
          <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
            {credit}
          </a>
        ) : (
          credit
        )}
      </span>
      {photo.license && (
        <span className="flex-none">
          {photo.licenseUrl ? (
            <a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {photo.license}
            </a>
          ) : (
            photo.license
          )}
        </span>
      )}
    </>
  );
}
