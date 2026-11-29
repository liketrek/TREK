import type { PlacesLibraryDetailResponse, Tag as TagRow } from '@trek/shared';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useEntryTags } from '../../../components/Collections/useEntryTags';
import ConfirmDialog from '../../../components/shared/ConfirmDialog';
import type { TranslationFn } from '../../../types';
import { Eyebrow, INPUT_CLS } from './MCollSheetKit';

type EntryTags = ReturnType<typeof useEntryTags>;

function Dot({ color }: { color: string | null | undefined }) {
  // The tag's own colour, the one data-driven value of the chip.
  return <span className="h-2 w-2 flex-none rounded-full" style={{ background: color || 'var(--m-act)' }} />;
}

const ICON_BTN = 'flex h-8 w-8 flex-none items-center justify-center rounded-full bg-m-ic text-m-muted';

/** One tag in the phone's picker: ticked when the place carries it, renamed or deleted in place. */
function MTagRow({ tag, on, tags, t }: { tag: TagRow; on: boolean; tags: EntryTags; t: TranslationFn }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(String(tag.name));
  const [confirm, setConfirm] = useState(false);
  if (editing) {
    return (
      <form
        className="flex items-center gap-2 py-1"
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
          className={INPUT_CLS}
        />
        <button type="submit" aria-label={t('common.save')} className={ICON_BTN}>
          <Check size={14} />
        </button>
        <button type="button" onClick={() => setEditing(false)} aria-label={t('common.cancel')} className={ICON_BTN}>
          <X size={14} />
        </button>
      </form>
    );
  }
  return (
    <div className="flex items-center gap-2 py-1">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => void tags.toggle(tag.id)}
        className="flex min-w-0 flex-1 items-center gap-2 py-1 text-start text-body text-m-ink"
      >
        <Dot color={tag.color} />
        <span className="min-w-0 flex-1 truncate">{tag.name}</span>
        {on && <Check size={15} className="flex-none" />}
      </button>
      <button type="button" onClick={() => setEditing(true)} aria-label={t('placeTags.rename')} className={ICON_BTN}>
        <Pencil size={13} />
      </button>
      <button type="button" onClick={() => setConfirm(true)} aria-label={t('placeTags.delete')} className={ICON_BTN}>
        <Trash2 size={13} />
      </button>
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

/** The reader's own tags on a place on the phone (PLC-21); the logic is the desktop sheet's. */
export default function MEntryTagsSection({
  data,
  onChanged,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onChanged: () => void;
  t: TranslationFn;
}) {
  const tags = useEntryTags({ entry: data?.entry ?? null, onChanged, t });
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="mb-[6px] mt-4 flex items-center gap-2">
        <Eyebrow>{t('placeTags.title').toUpperCase()}</Eyebrow>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? t('common.close') : t('placeTags.add')}
          className="ms-auto flex h-7 w-7 items-center justify-center rounded-full bg-m-ic text-m-ink"
        >
          {open ? <X size={14} /> : <Plus size={14} />}
        </button>
      </div>
      {tags.assigned.length > 0 ? (
        <div className="flex flex-wrap gap-[6px]">
          {tags.assigned.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-m-rowbr bg-m-ic px-[10px] py-[5px] text-caption font-semibold text-m-ink"
            >
              <Dot color={tag.color} />
              {tag.name}
            </span>
          ))}
        </div>
      ) : (
        !open && <p className="m-0 text-caption text-m-muted">{t('placeTags.private')}</p>
      )}
      {open && (
        <div className="mt-2 rounded-2xl border border-m-rowbr bg-m-sheetop p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tags.canCreate) void tags.createAndAdd();
            }}
          >
            <input
              value={tags.query}
              onChange={(e) => tags.setQuery(e.target.value)}
              placeholder={t('placeTags.search')}
              aria-label={t('placeTags.search')}
              className={INPUT_CLS}
            />
          </form>
          <div className="mt-2 max-h-[260px] overflow-y-auto">
            {tags.matches.map((tag) => (
              <MTagRow key={tag.id} tag={tag} on={tags.assignedIds.includes(tag.id)} tags={tags} t={t} />
            ))}
            {tags.matches.length === 0 && !tags.canCreate && (
              <p className="m-0 py-2 text-caption text-m-muted">{t('placeTags.none')}</p>
            )}
          </div>
          {tags.canCreate && (
            <button
              type="button"
              onClick={() => void tags.createAndAdd()}
              disabled={tags.busy}
              className="mt-1 flex w-full items-center gap-2 py-2 text-start text-body font-semibold text-m-ink"
            >
              <Plus size={15} /> {t('placeTags.create', { name: tags.query.trim() })}
            </button>
          )}
        </div>
      )}
    </>
  );
}
