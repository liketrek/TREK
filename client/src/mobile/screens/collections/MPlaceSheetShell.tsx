import { MapPin, Pencil, X } from 'lucide-react';
import { createElement, useEffect, useRef, useState, type ReactNode } from 'react';
import PlaceLocationBadge from '../../../components/Collections/PlaceLocationBadge';
import { coordsText } from '../../../components/Collections/placeExtrasText';
import type { TranslationFn } from '../../../types';
import MIconBtn from '../../components/MIconBtn';
import MImageViewer from '../../components/MImageViewer';
import MSheet from '../../components/MSheet';
import { FormSheetBody, FormSheetHeader } from '../trip/sheets/PlSheetChrome';
import { categoryMeta, UNCATEGORIZED_META } from './collectionsMobileModel';
import './libraryCover.css';

/** A round control beside close (change or remove the picture). */
export const COVER_BTN = 'm-round-control grid size-9 place-items-center rounded-full bg-m-ic text-m-ink';

/** An action in the sheet's bottom row. */
export const SHEET_ACTION =
  'm-round-control flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-m-ic px-3 text-control font-semibold text-m-ink';

/**
 * The frame of the one place view on the phone, the same from All places and from
 * a list: photo, name and location in the header, then the scrolling body
 * with its category and the footer actions.
 */
export default function MPlaceSheetShell({
  open,
  name,
  category,
  cover,
  address,
  lat,
  lng,
  controls,
  head,
  footer,
  editFooter,
  onClose,
  t,
  children,
}: {
  open: boolean;
  name: string | null;
  category: { name: string; color?: string | null; icon?: string | null } | null | undefined;
  cover: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  /** More round buttons in the header, before close. */
  controls?: ReactNode;
  /** Replaces the read view title. */
  head?: ReactNode;
  footer?: ReactNode;
  editFooter?: ReactNode;
  onClose: () => void;
  t: TranslationFn;
  children: ReactNode;
}) {
  const meta = categoryMeta(category) ?? UNCATEGORIZED_META;
  const editing = Boolean(editFooter);
  const wasEditing = useRef(editing);
  const titleRef = useRef<HTMLElement | null>(null);
  const [viewingSrc, setViewingSrc] = useState<string | null>(null);
  const viewingCover = !!(open && cover && viewingSrc === cover);
  useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    if (open) titleRef.current?.closest<HTMLElement>('[data-m-sheet]')?.focus({ preventScroll: true });
  }, [editing, open]);

  if (editing) {
    const title = t('places.editPlace');
    return (
      <MSheet open={open} onClose={onClose} ariaLabel={title} form>
        <FormSheetHeader
          icon={Pencil}
          title={title}
          subtitle={
            <span
              ref={(node) => {
                titleRef.current = node;
              }}
              dir="auto"
            >
              {name}
            </span>
          }
          trailing={controls && <div className="flex flex-none gap-1">{controls}</div>}
          onClose={onClose}
          closeLabel={t('common.close')}
        />
        <FormSheetBody className="space-y-4">{children}</FormSheetBody>
        {editFooter}
      </MSheet>
    );
  }
  const location =
    name && (address?.trim() || (lat != null && lng != null ? coordsText(lat, lng) : t('places.noCoordinates')));
  const coverLabel = t('collections.coverImage');
  const placeName = name && (
    <bdi
      ref={(node) => {
        titleRef.current = node;
      }}
    >
      {name}
    </bdi>
  );
  const closeLabel = t('common.close');
  return (
    <>
      <MSheet open={open} onClose={onClose} ariaLabel={name ?? undefined} covered={viewingCover}>
        {cover ? (
          <header className="relative isolate h-[clamp(10rem,49vw,13.5rem)] flex-none overflow-hidden short:h-32">
            <button
              type="button"
              aria-label={coverLabel}
              aria-haspopup="dialog"
              onClick={() => setViewingSrc(cover)}
              className="m-libcover-photo absolute inset-0 size-full border-0 bg-m-ic p-0"
            >
              <img src={cover} alt="" className="size-full object-cover" />
            </button>
            <div className="m-libcover-scrim pointer-events-none absolute inset-0 z-[1]" />
            <div className="m-libcover-actions absolute end-3 top-3 z-[2] flex items-center gap-2">
              {controls}
              <MIconBtn variant="neutral" size={36} onClick={onClose} ariaLabel={closeLabel}>
                <X size={16} aria-hidden />
              </MIconBtn>
            </div>
            <div className="m-libcover-name pointer-events-none absolute inset-x-4 bottom-3 z-[2]">
              {head ? (
                <div className="pointer-events-auto">{head}</div>
              ) : (
                placeName && (
                  <>
                    <h2 className="m-0 line-clamp-2 break-words text-title font-bold leading-tight">{placeName}</h2>
                    <PlaceLocationBadge address={address} lat={lat} lng={lng} t={t} />
                  </>
                )
              )}
            </div>
          </header>
        ) : (
          <FormSheetHeader
            icon={meta.icon}
            title={head ?? placeName}
            subtitle={
              location && (
                <span className="flex min-w-0 items-center gap-1.5">
                  <MapPin size={13} className="flex-none" aria-hidden />
                  <bdi className="truncate">{location}</bdi>
                </span>
              )
            }
            trailing={controls && <div className="flex flex-none gap-1">{controls}</div>}
            onClose={onClose}
            closeLabel={closeLabel}
          />
        )}
        <FormSheetBody>
          {category && (
            <span
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-m-ic px-2 py-1 text-caption font-medium"
              style={{ color: meta.color }}
            >
              {createElement(meta.icon, { size: 13, className: 'flex-none', 'aria-hidden': true })}
              <bdi className="truncate">{category.name}</bdi>
            </span>
          )}
          {children}
        </FormSheetBody>
        {footer && (
          <div className="flex flex-none items-center gap-2 border-t border-m-rowbr px-[18px] py-3">{footer}</div>
        )}
      </MSheet>
      {viewingCover && cover && (
        <MImageViewer src={cover} alt={name || coverLabel} onClose={() => setViewingSrc(null)} />
      )}
    </>
  );
}
