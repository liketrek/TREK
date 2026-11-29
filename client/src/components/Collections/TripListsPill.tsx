import { ArrowUpRight, Bookmark, Eye, EyeOff, Link2, X } from 'lucide-react';
import React, { createElement, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { TranslationFn } from '../../types';
import { placesPath } from '../../utils/placesRoutes';
import { MapTogglePill } from '../Map/MapTogglePill';
import ConfirmDialog from '../shared/ConfirmDialog';
import { Tooltip } from '../shared/Tooltip';
import { listIcon } from './listIcons';
import type { useTripLists } from './useTripLists';

type TripLists = ReturnType<typeof useTripLists>;

/** A list's symbol in its colour, as the rail and the place cards draw it. */
function ListTile({ color, icon }: { color?: string | null; icon?: string | null }) {
  const tone = color || 'var(--accent)';
  return (
    <span
      className="grid h-7 w-7 flex-none place-items-center rounded-lg"
      // The list's own colour, the one data-driven value of the tile.
      style={{ background: `color-mix(in srgb, ${tone} 16%, var(--bg-card))`, color: tone }}
    >
      {createElement(listIcon(icon), { size: 14 })}
    </span>
  );
}

const ICON_BTN =
  'grid h-7 w-7 flex-none place-items-center rounded-lg text-content-muted hover:bg-surface-secondary hover:text-content disabled:opacity-50';

/**
 * The trip map's one way in to the lists a trip draws on (PLC-15, PLC-16): a round
 * control beside the other map toggles that opens a card with the linked lists,
 * each shown on the map or not, opened in Places or unlinked, and the reader's
 * other lists to link. A pin of a shown list asks before it joins the trip.
 * Nothing is drawn for a reader with no linked list and no right to link one.
 */
export function TripListsPill({ lists, t }: { lists: TripLists; t: TranslationFn }): React.ReactElement | null {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (lists.links.length === 0 && !lists.canLink) return null;

  return (
    <div ref={ref} className="relative" style={{ pointerEvents: 'auto' }}>
      <MapTogglePill
        active={lists.visible.length > 0}
        onToggle={() => {
          setOpen((o) => !o);
          setPicking(false);
        }}
        label={t('tripLists.title')}
        badge={lists.visible.length}
        opensDialog
        testId="trip-lists-pill"
        icon={<Bookmark size={17} strokeWidth={2} />}
      />
      {open && (
        <div
          role="dialog"
          aria-label={t('tripLists.title')}
          className="absolute bottom-[calc(100%+8px)] end-0 z-30 w-[300px] rounded-2xl border border-edge-faint bg-surface-card p-2 shadow-lg"
        >
          <div className="px-2 pb-1.5 pt-1 text-caption font-semibold text-content-muted">{t('tripLists.title')}</div>
          {lists.links.length === 0 && (
            <p className="m-0 px-2 pb-2 text-caption text-content-faint">{t('tripLists.none')}</p>
          )}
          {lists.links.map((l) => {
            const on = lists.visible.includes(l.collection_id);
            const look = lists.lookOf.get(l.collection_id);
            return (
              <div
                key={l.collection_id}
                className="flex items-center gap-2 rounded-xl px-1.5 py-1.5 hover:bg-surface-secondary"
              >
                <ListTile color={look?.color ?? l.color} icon={look?.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold text-content">{l.name}</span>
                  <span className="block text-caption text-content-faint">
                    {t('tripLists.places', { count: l.place_count })}
                  </span>
                </span>
                <Tooltip label={t(on ? 'tripLists.hide' : 'tripLists.show')}>
                  <button
                    type="button"
                    onClick={() => lists.toggle(l.collection_id)}
                    aria-pressed={on}
                    aria-label={t(on ? 'tripLists.hide' : 'tripLists.show')}
                    className={on ? `${ICON_BTN} text-accent` : ICON_BTN}
                  >
                    {on ? <Eye size={15} /> : <EyeOff size={15} />}
                  </button>
                </Tooltip>
                <Tooltip label={t('tripLists.open')}>
                  <button
                    type="button"
                    onClick={() => void navigate(placesPath(l.collection_id))}
                    aria-label={t('tripLists.open')}
                    className={ICON_BTN}
                  >
                    <ArrowUpRight size={15} />
                  </button>
                </Tooltip>
                {lists.canLink && (
                  <Tooltip label={t('tripLists.unlink')}>
                    <button
                      type="button"
                      onClick={() => void lists.unlink(l.collection_id)}
                      disabled={lists.busy}
                      aria-label={t('tripLists.unlink')}
                      className={ICON_BTN}
                    >
                      <X size={15} />
                    </button>
                  </Tooltip>
                )}
              </div>
            );
          })}
          {lists.canLink && !picking && (
            <button
              type="button"
              onClick={() => {
                lists.loadLinkable();
                setPicking(true);
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-start text-body font-semibold text-content-muted hover:bg-surface-secondary hover:text-content"
            >
              <Link2 size={15} /> {t('tripLists.link')}
            </button>
          )}
          {picking && (
            <div className="mt-1 border-t border-edge-faint pt-1">
              {lists.linkable.length === 0 && (
                <p className="m-0 px-2 py-2 text-caption text-content-faint">{t('tripLists.nothingToLink')}</p>
              )}
              <div className="max-h-[220px] overflow-y-auto">
                {lists.linkable.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    disabled={lists.busy}
                    onClick={() => {
                      void lists.link(c.id);
                      setPicking(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-1.5 py-1.5 text-start hover:bg-surface-secondary disabled:opacity-50"
                  >
                    <ListTile color={c.color} icon={c.icon} />
                    <span className="min-w-0 flex-1 truncate text-body text-content">{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        isOpen={lists.pending !== null}
        onClose={lists.cancelPending}
        onConfirm={() => void lists.addPending()}
        title={t('tripLists.addTitle')}
        message={t('tripLists.addMessage', { name: lists.pending?.name ?? '' })}
        confirmLabel={t('tripLists.add')}
      />
    </div>
  );
}
