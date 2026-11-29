import type { PlacesLibraryDetailResponse, Tag as TagRow } from '@trek/shared';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { TranslationFn } from '../../types';
import ConfirmDialog from '../shared/ConfirmDialog';
import { Tooltip } from '../shared/Tooltip';
import { useEntryTags } from './useEntryTags';

type EntryTags = ReturnType<typeof useEntryTags>;

/** A tag's colour as a dot, the one data-driven value of the chip. */
function Dot({ color }: { color: string | null | undefined }) {
  return <span className="h-2 w-2 flex-none rounded-full" style={{ background: color || 'var(--accent)' }} />;
}

const ROW = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-body hover:bg-surface-secondary';
const ICON_BTN =
  'grid h-6 w-6 flex-none place-items-center rounded-md text-content-muted hover:bg-surface-tertiary hover:text-content';

/** One tag in the picker: ticked when the place carries it, renamed or deleted in place. */
function TagRowItem({ tag, on, tags, t }: { tag: TagRow; on: boolean; tags: EntryTags; t: TranslationFn }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(String(tag.name));
  const [confirm, setConfirm] = useState(false);
  if (editing) {
    return (
      <form
        className="flex items-center gap-1.5 px-1 py-1"
        onSubmit={(e) => {
          e.preventDefault();
          void tags.rename(tag.id, name);
          setEditing(false);
        }}
      >
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={t('placeTags.rename')}
          className="min-w-0 flex-1 rounded-md border border-edge bg-surface-input px-2 py-1 text-body text-content outline-none"
        />
        <button type="submit" aria-label={t('common.save')} className={ICON_BTN}>
          <Check size={13} />
        </button>
        <button type="button" onClick={() => setEditing(false)} aria-label={t('common.cancel')} className={ICON_BTN}>
          <X size={13} />
        </button>
      </form>
    );
  }
  return (
    <div className="group flex items-center gap-1">
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={on}
        onClick={() => void tags.toggle(tag.id)}
        className={ROW}
      >
        <Dot color={tag.color} />
        <span className="min-w-0 flex-1 truncate text-content">{tag.name}</span>
        {on && <Check size={14} className="flex-none text-accent" />}
      </button>
      <Tooltip label={t('placeTags.rename')}>
        <button type="button" onClick={() => setEditing(true)} aria-label={t('placeTags.rename')} className={ICON_BTN}>
          <Pencil size={12} />
        </button>
      </Tooltip>
      <Tooltip label={t('placeTags.delete')}>
        <button type="button" onClick={() => setConfirm(true)} aria-label={t('placeTags.delete')} className={ICON_BTN}>
          <Trash2 size={12} />
        </button>
      </Tooltip>
      <ConfirmDialog
        isOpen={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => void tags.destroy(tag.id)}
        title={t('placeTags.deleteTitle', { name: String(tag.name) })}
        message={t('placeTags.deleteMessage')}
        confirmLabel={t('placeTags.delete')}
        danger
      />
    </div>
  );
}

/**
 * The reader's own tags on a place of All places in the desktop sheet (PLC-21):
 * the ones it carries as chips, and a picker to tick others, make a new one from
 * the search, rename or delete a tag. Only the reader sees them.
 */
export default function EntryTagsSection({
  data,
  onChanged,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onChanged: () => void;
  t: TranslationFn;
}): React.ReactElement {
  const tags = useEntryTags({ entry: data?.entry ?? null, onChanged, t });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      // A dialog over the picker (delete) is outside it but belongs to it.
      if (
        ref.current &&
        !ref.current.contains(e.target as Node) &&
        !(e.target as Element).closest?.('[role="dialog"]')
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <section className="col-detail-field">
      <div ref={ref} className="relative flex items-center gap-2">
        <span className="col-detail-label">
          <Tag size={12} /> {t('placeTags.title')}
        </span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="col-detail-action ms-auto"
        >
          <Plus size={13} /> {t('placeTags.add')}
        </button>
        {open && (
          <div
            role="menu"
            aria-label={t('placeTags.title')}
            className="absolute end-0 top-[calc(100%+6px)] z-30 w-[280px] rounded-xl border border-edge-faint bg-surface-card p-1.5 shadow-lg"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (tags.canCreate) void tags.createAndAdd();
              }}
            >
              <input
                autoFocus
                value={tags.query}
                onChange={(e) => tags.setQuery(e.target.value)}
                placeholder={t('placeTags.search')}
                aria-label={t('placeTags.search')}
                className="mb-1 w-full rounded-lg border border-edge bg-surface-input px-2.5 py-1.5 text-body text-content outline-none placeholder:text-content-faint"
              />
            </form>
            <div className="max-h-[240px] overflow-y-auto">
              {tags.matches.map((tag) => (
                <TagRowItem key={tag.id} tag={tag} on={tags.assignedIds.includes(tag.id)} tags={tags} t={t} />
              ))}
              {tags.matches.length === 0 && !tags.canCreate && (
                <p className="m-0 px-2 py-2 text-caption text-content-faint">{t('placeTags.none')}</p>
              )}
            </div>
            {tags.canCreate && (
              <button
                type="button"
                onClick={() => void tags.createAndAdd()}
                disabled={tags.busy}
                className={`${ROW} mt-1`}
              >
                <Plus size={14} className="flex-none text-content-muted" />
                <span className="min-w-0 flex-1 truncate text-content">
                  {t('placeTags.create', { name: tags.query.trim() })}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
      {tags.assigned.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {tags.assigned.map((tag) => (
            <span key={tag.id} className="col-origin-chip">
              <Dot color={tag.color} />
              {tag.name}
              <button
                type="button"
                onClick={() => void tags.toggle(tag.id)}
                aria-label={t('placeTags.removeFrom', { name: tag.name })}
                className="-me-1 grid h-4 w-4 place-items-center rounded-full text-content-faint hover:text-content"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="col-origin-sub m-0">{t('placeTags.private')}</p>
      )}
    </section>
  );
}
