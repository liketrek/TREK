import { Bookmark, Check, Luggage, Plus, Search, Tag, X } from 'lucide-react';
import React, { useEffect, useId, useRef } from 'react';
import type { TranslationFn } from '../../types';
import { focusRevealedEditor } from '../shared/dialogFocus';
import PlaceCard from './PlaceCard';
import type { PlaceTagsState, TagGroup } from './usePlaceTags';

/** The open group's picker: search, tick the list's or trip's tags, make a new one from the search. */
function TagPicker({
  id,
  tags,
  group,
  t,
  triggerRef,
}: {
  id: string;
  tags: PlaceTagsState;
  group: TagGroup;
  t: TranslationFn;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, []);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || triggerRef.current?.contains(target)) return;
      tags.openPicker(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // The picker closes, the dialog behind it stays.
        e.preventDefault();
        tags.openPicker(null);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [tags, triggerRef]);
  const assigned = new Set(group.assigned.map((x) => x.id));
  const name = tags.query.trim();
  return (
    <div ref={ref} id={id} role="menu" aria-label={t('placeTags.title')} className="place-picker" aria-busy={tags.busy}>
      <form
        className="place-picker-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (tags.canCreate && !tags.busy) void tags.createAndAdd();
        }}
      >
        <Search size={14} aria-hidden="true" />
        <input
          ref={focusRevealedEditor}
          value={tags.query}
          onChange={(e) => tags.setQuery(e.target.value)}
          placeholder={t('placeTags.search')}
          aria-label={t('placeTags.search')}
        />
      </form>
      <div className="place-picker-list">
        {tags.matches.map((tag) => {
          const on = assigned.has(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={on}
              disabled={tags.busy}
              onClick={() => void tags.toggle(group, tag.id)}
              className={on ? 'place-picker-opt on' : 'place-picker-opt'}
            >
              {/* The tag's own colour, the one data-driven value of the row. */}
              <span className="place-tag-dot" style={{ ['--tag' as string]: tag.color || 'var(--accent)' }} />
              <span className="min-w-0 flex-1 truncate">{tag.name}</span>
              {on && <Check size={14} className="flex-none" />}
            </button>
          );
        })}
        {tags.matches.length === 0 && !tags.canCreate && <p className="place-picker-empty">{t('placeTags.none')}</p>}
      </div>
      {tags.canCreate && (
        <>
          {tags.matches.length > 0 && <div className="place-picker-sep" />}
          <button
            type="button"
            onClick={() => void tags.createAndAdd()}
            disabled={tags.busy}
            className="place-picker-opt"
          >
            <span className="place-picker-plus" aria-hidden="true">
              <Plus size={12} strokeWidth={2.6} />
            </span>
            <span className="min-w-0 flex-1 truncate">
              {t('placeTags.createPrefix')} <strong className="place-picker-new">{name}</strong>
            </span>
          </button>
        </>
      )}
    </div>
  );
}

/**
 * One list's or trip's tags on the place: the chips in their colours, then a
 * dashed "+ Tag" chip in the same row that opens the picker. Where it comes from
 * is named only when the place sits in more than one list or trip.
 */
function Group({ group, named, tags, t }: { group: TagGroup; named: boolean; tags: PlaceTagsState; t: TranslationFn }) {
  const open = tags.openKey === group.key;
  const pickerId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  if (!group.canEdit && group.assigned.length === 0 && !named) {
    return <p className="col-origin-sub m-0">{t('placeTags.noneHere')}</p>;
  }
  return (
    <div className="place-tag-group">
      {named && (
        <span className="place-tag-src">
          {group.kind === 'trip' ? <Luggage size={12} /> : <Bookmark size={12} />}
          <span className="truncate">{group.source}</span>
        </span>
      )}
      <div className="place-tag-row">
        {group.assigned.map((tag) => (
          <span key={tag.id} className="place-tag-chip" style={{ ['--tag' as string]: tag.color || 'var(--accent)' }}>
            <span className="place-tag-dot" />
            {tag.name}
            {group.canEdit && (
              <button
                type="button"
                onClick={() => void tags.toggle(group, tag.id)}
                disabled={tags.busy}
                aria-label={t('placeTags.removeFrom', { name: tag.name })}
                className="place-tag-x"
              >
                <X size={11} strokeWidth={2.6} />
              </button>
            )}
          </span>
        ))}
        {group.canEdit && (
          <button
            ref={triggerRef}
            type="button"
            onClick={() => tags.openPicker(open ? null : group.key)}
            aria-expanded={open}
            aria-controls={open ? pickerId : undefined}
            className={open ? 'place-tag-add on' : 'place-tag-add'}
          >
            <Plus size={12} strokeWidth={2.6} /> {t('placeTags.add')}
          </button>
        )}
        {!group.canEdit && group.assigned.length === 0 && (
          <span className="col-origin-sub">{t('placeTags.noneHere')}</span>
        )}
      </div>
      {group.canEdit && open && <TagPicker id={pickerId} tags={tags} group={group} t={t} triggerRef={triggerRef} />}
    </div>
  );
}

/**
 * The tags of a place in the desktop view, wherever it opens: one group per list
 * and per trip it sits in, each with the tags everyone there sees, and a picker to
 * put one on, take one off or make a new one in that list or trip.
 */
export default function PlaceTagsCard({
  tags,
  t,
}: {
  tags: PlaceTagsState;
  t: TranslationFn;
}): React.ReactElement | null {
  if (tags.groups.length === 0) return null;
  return (
    <PlaceCard icon={Tag} title={t('placeTags.title')} count={tags.total} rows>
      {tags.groups.map((group) => (
        <Group key={group.key} group={group} named={tags.groups.length > 1} tags={tags} t={t} />
      ))}
    </PlaceCard>
  );
}
