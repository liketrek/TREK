import { Check, NotebookPen, Tag } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import ToggleSwitch from '../Settings/ToggleSwitch';
import type { CopyCarryOptions } from './useTripCopyPicker';

interface CopyCarryPanelProps {
  options: CopyCarryOptions;
  includeNotes: boolean;
  onIncludeNotes: (on: boolean) => void;
  /** The picked tags, by their carry keys. */
  tagIds: string[];
  onToggleTag: (key: string) => void;
  /** The phone sheet wears the mobile tokens, the desktop dialog the app's. */
  variant: 'dialog' | 'sheet';
  t: TranslationFn;
}

const LOOK = {
  dialog: {
    box: 'rounded-[16px] border border-edge-faint bg-surface-secondary',
    tile: 'bg-surface-card text-content-muted',
    title: 'text-content',
    hint: 'text-content-faint',
    eyebrow: 'text-content-faint',
    chip: 'border-edge-faint bg-surface-card text-content-muted',
    link: 'text-content-muted hover:text-content',
  },
  sheet: {
    box: 'rounded-[18px] border border-m-rowbr bg-m-sheetop',
    tile: 'bg-m-ic text-m-muted',
    title: 'text-m-ink',
    hint: 'text-m-faint',
    eyebrow: 'text-m-faint',
    chip: 'border-m-rowbr bg-m-ic text-m-muted',
    link: 'text-m-muted',
  },
} as const;

type Look = (typeof LOOK)[keyof typeof LOOK];

/** One thing that can come along: a tile, what it is, a line on it, and its control. */
function Option({
  icon,
  title,
  hint,
  control,
  look,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
  control?: React.ReactNode;
  look: Look;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5 px-3.5 py-3">
      <div className="flex items-center gap-3">
        <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] ${look.tile}`} aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className={`text-body font-semibold ${look.title}`}>{title}</div>
          <div className={`text-caption ${look.hint}`}>{hint}</div>
        </div>
        {control}
      </div>
      {children}
    </div>
  );
}

/**
 * What goes along when saved places are copied into a trip (#3168): the list's
 * notes and the list's tags. Nothing comes along unless it is picked here; a tag
 * taken along becomes a tag of the trip, which everyone in the trip sees.
 */
export default function CopyCarryPanel({
  options,
  includeNotes,
  onIncludeNotes,
  tagIds,
  onToggleTag,
  variant,
  t,
}: CopyCarryPanelProps): React.ReactElement {
  const look = LOOK[variant];
  const allOn = options.tags.length > 0 && options.tags.every((tag) => tagIds.includes(tag.key));
  const toggleAll = () => {
    for (const tag of options.tags) if (tagIds.includes(tag.key) === allOn) onToggleTag(tag.key);
  };
  return (
    <section className="flex flex-col gap-2" aria-label={t('collections.copyCarry.title')}>
      <div className={`px-1 text-caption font-semibold ${look.eyebrow}`}>{t('collections.copyCarry.title')}</div>
      <div
        className={`flex flex-col divide-y ${look.box} ${variant === 'dialog' ? 'divide-edge-faint' : 'divide-m-rowbr'}`}
      >
        {options.hasNotes && (
          <Option
            icon={<NotebookPen size={16} />}
            title={t('collections.copyCarry.notes')}
            hint={t('collections.copyCarry.notesHint')}
            look={look}
            control={
              <ToggleSwitch
                on={includeNotes}
                onToggle={() => onIncludeNotes(!includeNotes)}
                label={t('collections.copyCarry.notes')}
              />
            }
          />
        )}
        {options.tags.length > 0 && (
          <Option
            icon={<Tag size={16} />}
            title={t('collections.copyCarry.tags')}
            hint={t('collections.copyCarry.tagsHint')}
            look={look}
            control={
              <button type="button" onClick={toggleAll} className={`flex-none text-caption font-semibold ${look.link}`}>
                {allOn ? t('collections.copyCarry.none') : t('collections.copyCarry.all')}
              </button>
            }
          >
            <div className="flex flex-wrap gap-1.5 ps-12" role="group" aria-label={t('collections.copyCarry.tags')}>
              {options.tags.map((tag) => {
                const on = tagIds.includes(tag.key);
                const color = tag.color || 'var(--accent)';
                return (
                  <button
                    key={tag.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onToggleTag(tag.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption font-semibold ${on ? '' : look.chip}`}
                    // The tag's own colour carries the picked chip; an unpicked one stays quiet.
                    style={
                      on
                        ? {
                            color,
                            background: `color-mix(in srgb, ${color} 14%, transparent)`,
                            borderColor: `color-mix(in srgb, ${color} 40%, transparent)`,
                          }
                        : undefined
                    }
                  >
                    {on ? (
                      <Check size={12} strokeWidth={2.6} />
                    ) : (
                      <span className="h-2 w-2 flex-none rounded-full" style={{ background: color }} />
                    )}
                    {tag.name}
                  </button>
                );
              })}
            </div>
          </Option>
        )}
      </div>
    </section>
  );
}
