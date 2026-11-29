import { X } from 'lucide-react';
import { createElement, type ReactNode } from 'react';
import PlaceLocationBadge from '../../../components/Collections/PlaceLocationBadge';
import type { TranslationFn } from '../../../types';
import { entityGradient } from '../../../utils/gradients';
import MSheet from '../../components/MSheet';
import { categoryMeta, UNCATEGORIZED_META } from './collectionsMobileModel';
import './libraryCover.css';

/** A round control on the cover, beside close (change or remove the picture). */
export const COVER_BTN = 'm-libcover-btn flex h-8 w-8 items-center justify-center rounded-full';

/** An action in the sheet's bottom row. */
export const SHEET_ACTION =
  'flex flex-1 items-center justify-center gap-[6px] rounded-[13px] border border-m-rowbr bg-m-sheet px-2 py-[11px] text-caption font-semibold text-m-ink';

/**
 * The frame of the one place view on the phone, the same from All places and from
 * a list: the cover with the category, its controls and close, the name and where
 * the place is; then the scrolling body; then the row of things to do with it.
 */
export default function MPlaceSheetShell({
  open,
  name,
  category,
  cover,
  seed,
  address,
  lat,
  lng,
  controls,
  head,
  footer,
  onClose,
  t,
  children,
}: {
  open: boolean;
  name: string | null;
  category: { name: string; color?: string | null; icon?: string | null } | null | undefined;
  cover: string | null;
  /** Picks the gradient when there is no picture. */
  seed: number;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  /** More round buttons on the cover, before close. */
  controls?: ReactNode;
  /** Replaces the name and position on the cover (the edit form's name field). */
  head?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  t: TranslationFn;
  children: ReactNode;
}) {
  const meta = categoryMeta(category) ?? UNCATEGORIZED_META;
  return (
    <MSheet open={open} onClose={onClose} ariaLabel={name ?? undefined}>
      <div
        className="relative h-[164px] flex-none overflow-hidden"
        style={cover ? undefined : { backgroundImage: entityGradient(seed) }}
      >
        {cover && <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="m-libcover-scrim absolute inset-0" />
        <div className="absolute inset-x-3 top-3 flex items-center gap-2">
          {category && (
            <span
              className="inline-flex min-w-0 items-center gap-1 rounded-full bg-m-sheetop px-[10px] py-[3px] text-caption font-bold"
              style={{ color: meta.color }}
            >
              {createElement(meta.icon, { size: 12, className: 'flex-none' })}{' '}
              <span className="truncate">{category.name}</span>
            </span>
          )}
          <div className="ms-auto flex flex-none gap-[6px]">
            {controls}
            <button type="button" onClick={onClose} aria-label={t('common.close')} className={COVER_BTN}>
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="absolute inset-x-4 bottom-3 min-w-0">
          {head ??
            (name && (
              <>
                <h2 dir="auto" className="m-libcover-name m-0 truncate text-title font-extrabold">
                  {name}
                </h2>
                <PlaceLocationBadge address={address} lat={lat} lng={lng} t={t} />
              </>
            ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
      {footer && <div className="flex flex-none gap-2 border-t border-m-rowbr px-4 py-3">{footer}</div>}
    </MSheet>
  );
}
