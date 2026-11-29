import { NotebookPen, Tag } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import ToggleSwitch from '../Settings/ToggleSwitch';
import type { CopyCarryOptions } from './useTripCopyPicker';

interface CopyCarryPanelProps {
  options: CopyCarryOptions;
  includeNotes: boolean;
  onIncludeNotes: (on: boolean) => void;
  tagIds: number[];
  onToggleTag: (id: number) => void;
  personalTagIds?: number[];
  onTogglePersonalTag?: (id: number) => void;
  /** The phone sheet wears the mobile tokens, the desktop dialog the app's. */
  variant: 'dialog' | 'sheet';
  t: TranslationFn;
}

const LOOK = {
  dialog: {
    box: 'rounded-[14px] border border-edge-faint bg-surface-secondary px-3.5 py-3',
    title: 'text-content-muted',
    label: 'text-content',
    hint: 'text-content-faint',
    chipOff: 'border-edge-faint bg-surface-card text-content-muted',
    chipOn: 'border-accent bg-accent text-accent-text',
  },
  sheet: {
    box: 'rounded-2xl border border-m-rowbr bg-m-sheetop px-3.5 py-3',
    title: 'text-m-muted',
    label: 'text-m-ink',
    hint: 'text-m-faint',
    chipOff: 'border-m-rowbr bg-m-ic text-m-muted',
    chipOn: 'border-m-act bg-m-act text-m-actfg',
  },
} as const;

type Look = (typeof LOOK)[keyof typeof LOOK];

/** One group of tags to take along, each a chip in its own colour that turns on when picked. */
function TagChoice({
  title,
  hint,
  tags,
  picked,
  onToggle,
  look,
}: {
  title: string;
  hint: string;
  tags: { id: number; name: string; color?: string | null }[];
  picked: number[];
  onToggle: (id: number) => void;
  look: Look;
}) {
  return (
    <div className="flex items-start gap-3">
      <Tag size={15} className={`mt-0.5 flex-none ${look.hint}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className={`text-body font-semibold ${look.label}`}>{title}</div>
        <div className={`text-caption ${look.hint}`}>{hint}</div>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={title}>
          {tags.map((tag) => {
            const on = picked.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={on}
                onClick={() => onToggle(tag.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption font-semibold ${on ? look.chipOn : look.chipOff}`}
              >
                {/* The tag's own colour, the one data-driven value here. */}
                <span className="h-2 w-2 flex-none rounded-full" style={{ background: tag.color || 'var(--accent)' }} />
                {tag.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * What goes along when saved places are copied into a trip (#3168). Notes and tags
 * are the reader's own, so neither leaves the list unless it is switched on here; a
 * tag taken along becomes a tag of the trip, shared with its travellers.
 */
export default function CopyCarryPanel({
  options,
  includeNotes,
  onIncludeNotes,
  tagIds,
  onToggleTag,
  personalTagIds,
  onTogglePersonalTag,
  variant,
  t,
}: CopyCarryPanelProps): React.ReactElement {
  const look = LOOK[variant];
  return (
    <section className={`flex flex-col gap-3 ${look.box}`} aria-label={t('collections.copyCarry.title')}>
      <div className={`text-caption font-semibold ${look.title}`}>{t('collections.copyCarry.title')}</div>
      {options.hasNotes && (
        <div className="flex items-center gap-3">
          <NotebookPen size={15} className={`flex-none ${look.hint}`} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className={`text-body font-semibold ${look.label}`}>{t('collections.copyCarry.notes')}</div>
            <div className={`text-caption ${look.hint}`}>{t('collections.copyCarry.notesHint')}</div>
          </div>
          <ToggleSwitch
            on={includeNotes}
            onToggle={() => onIncludeNotes(!includeNotes)}
            label={t('collections.copyCarry.notes')}
          />
        </div>
      )}
      {options.tags.length > 0 && (
        <TagChoice
          title={t('collections.copyCarry.tags')}
          hint={t('collections.copyCarry.tagsHint')}
          tags={options.tags}
          picked={tagIds}
          onToggle={onToggleTag}
          look={look}
        />
      )}
      {!!options.personalTags?.length && onTogglePersonalTag && (
        <TagChoice
          title={t('collections.copyCarry.personalTags')}
          hint={t('collections.copyCarry.personalTagsHint')}
          tags={options.personalTags}
          picked={personalTagIds ?? []}
          onToggle={onTogglePersonalTag}
          look={look}
        />
      )}
    </section>
  );
}
