import { Bookmark, Check, Luggage, Plus, Search, Tag, X } from 'lucide-react';
import type { PlaceTagsState, TagGroup } from '../../../components/Collections/usePlaceTags';
import type { TranslationFn } from '../../../types';
import MPlaceCard from './MPlaceCard';

function Dot({ color }: { color: string | null }) {
  // The tag's own colour, the one data-driven value of the chip.
  return <span className="h-2 w-2 flex-none rounded-full" style={{ background: color || 'var(--m-act)' }} />;
}

/** The open group's picker on the phone: search, tick, or make a new tag from the search. */
function MTagPicker({ tags, group, t }: { tags: PlaceTagsState; group: TagGroup; t: TranslationFn }) {
  const assigned = new Set(group.assigned.map((x) => x.id));
  const name = tags.query.trim();
  const row = 'flex w-full items-center gap-[10px] rounded-[10px] px-2 py-[9px] text-start text-body text-m-ink';
  return (
    <div className="flex flex-col gap-[2px] rounded-[14px] border border-m-inbr bg-m-inner p-[6px]">
      <form
        className="mb-1 flex h-[38px] items-center gap-2 rounded-[10px] bg-m-ic px-3 text-m-faint"
        onSubmit={(e) => {
          e.preventDefault();
          if (tags.canCreate) void tags.createAndAdd();
        }}
      >
        <Search size={15} aria-hidden="true" />
        <input
          value={tags.query}
          onChange={(e) => tags.setQuery(e.target.value)}
          placeholder={t('placeTags.search')}
          aria-label={t('placeTags.search')}
          className="min-w-0 flex-1 border-0 bg-transparent text-body text-m-ink outline-none placeholder:text-m-faint"
        />
      </form>
      <div className="flex max-h-[240px] flex-col gap-[2px] overflow-y-auto">
        {tags.matches.map((tag) => {
          const on = assigned.has(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              aria-pressed={on}
              disabled={tags.busy}
              onClick={() => void tags.toggle(group, tag.id)}
              className={on ? `${row} font-semibold` : row}
            >
              <Dot color={tag.color} />
              <span className="min-w-0 flex-1 truncate">{tag.name}</span>
              {on && <Check size={15} className="flex-none" />}
            </button>
          );
        })}
        {tags.matches.length === 0 && !tags.canCreate && (
          <p className="m-0 px-2 py-2 text-caption text-m-muted">{t('placeTags.none')}</p>
        )}
      </div>
      {tags.canCreate && (
        <>
          {tags.matches.length > 0 && <div className="mx-1 my-1 h-px bg-m-rowbr" />}
          <button type="button" onClick={() => void tags.createAndAdd()} disabled={tags.busy} className={row}>
            <span className="flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full bg-m-act text-m-actfg">
              <Plus size={12} strokeWidth={2.6} />
            </span>
            <span className="min-w-0 flex-1 truncate text-m-muted">
              {t('placeTags.createPrefix')} <strong className="font-bold text-m-ink">{name}</strong>
            </span>
          </button>
        </>
      )}
    </div>
  );
}

/**
 * The tags of a place on the phone, the desktop card's twin: per list and trip the
 * chips in their colours and a dashed "+ Tag" chip in the same row; the picker
 * opens below the row. The source is named only when there is more than one.
 */
export default function MPlaceTagsCard({ tags, t }: { tags: PlaceTagsState; t: TranslationFn }) {
  if (tags.groups.length === 0) return null;
  const named = tags.groups.length > 1;
  return (
    <MPlaceCard icon={<Tag size={14} />} title={t('placeTags.title')} count={tags.total}>
      {tags.groups.map((group, i) => {
        const open = tags.openKey === group.key;
        return (
          <div
            key={group.key}
            className={i ? 'flex flex-col gap-2 border-t border-m-rowbr pt-[10px]' : 'flex flex-col gap-2'}
          >
            {named && (
              <span className="inline-flex min-w-0 items-center gap-[6px] text-caption font-semibold text-m-faint">
                {group.kind === 'trip' ? <Luggage size={12} /> : <Bookmark size={12} />}
                <span className="truncate">{group.source}</span>
              </span>
            )}
            <div className="flex flex-wrap items-center gap-[6px]">
              {group.assigned.map((tag) => (
                <span
                  key={tag.id}
                  className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-m-rowbr bg-m-ic pe-1 ps-[11px] text-caption font-semibold text-m-ink"
                >
                  <Dot color={tag.color} />
                  {tag.name}
                  {group.canEdit ? (
                    <button
                      type="button"
                      onClick={() => void tags.toggle(group, tag.id)}
                      disabled={tags.busy}
                      aria-label={t('placeTags.removeFrom', { name: tag.name })}
                      className="flex h-[22px] w-[22px] items-center justify-center rounded-full text-m-faint"
                    >
                      <X size={12} strokeWidth={2.6} />
                    </button>
                  ) : (
                    <span className="w-[6px]" />
                  )}
                </span>
              ))}
              {group.canEdit && (
                <button
                  type="button"
                  onClick={() => tags.openPicker(open ? null : group.key)}
                  aria-expanded={open}
                  className={
                    open
                      ? 'inline-flex h-[30px] items-center gap-[5px] rounded-full border border-m-act bg-m-ic px-[11px] text-caption font-semibold text-m-ink'
                      : 'inline-flex h-[30px] items-center gap-[5px] rounded-full border border-dashed border-m-rowbr px-[11px] text-caption font-semibold text-m-muted'
                  }
                >
                  <Plus size={12} strokeWidth={2.6} /> {t('placeTags.add')}
                </button>
              )}
              {!group.canEdit && group.assigned.length === 0 && (
                <span className="text-caption text-m-muted">{t('placeTags.noneHere')}</span>
              )}
            </div>
            {open && <MTagPicker tags={tags} group={group} t={t} />}
          </div>
        );
      })}
    </MPlaceCard>
  );
}
