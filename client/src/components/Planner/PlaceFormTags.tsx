import { TRIP_TAG_NAME_MAX } from '@trek/shared';
import { Check, Plus, Tag } from 'lucide-react';
import { useState } from 'react';

import { fs } from '../shared/DialogShell';
import { CardHead, PANEL } from '../shared/dialogParts';
import { TagColorPopover } from './TagColorPopover';
import type { PlaceTagsField } from './usePlaceTags';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const ROW = 'flex flex-wrap items-center gap-2';
/** One tag: the colour dot and the name, two buttons in one pill. */
const PILL =
  'trek-form-chip relative inline-flex min-h-[34px] min-w-0 max-w-full items-center rounded-full border transition-colors';
const PILL_OFF = 'border-edge bg-surface-input hover:border-content-faint';
const DOT_BUTTON =
  'ms-1 grid h-6 w-6 flex-none place-items-center rounded-full transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--text-primary)]';
const DOT = 'h-3.5 w-3.5 rounded-full ring-1 ring-inset ring-edge';
const NAME_BUTTON = 'inline-flex h-full min-w-0 items-center gap-1.5 rounded-e-full ps-1.5 font-medium';
/** The tick of a picked tag, in a round white badge. */
const TICK = 'me-2 grid h-5 w-5 flex-none place-items-center rounded-full';
const NEW_TAG =
  'trek-form-control relative inline-flex min-w-0 flex-1 items-center rounded-[10px] border border-edge bg-surface-input px-1.5 focus-within:ring-2 focus-within:ring-accent';
const NEW_TAG_INPUT = 'w-full min-w-0 bg-transparent px-1.5 text-content outline-none placeholder:text-content-faint';
const ADD_BUTTON =
  'trek-form-control trek-form-square grid size-10 flex-none place-items-center rounded-[10px] border bg-accent text-accent-text transition-colors enabled:border-transparent enabled:hover:bg-accent-hover disabled:cursor-default disabled:border-edge disabled:bg-transparent disabled:text-content-muted disabled:opacity-50';

const FALLBACK_COLOR = 'var(--text-muted)';

/**
 * The tags of the place form on the desktop, as a card like the search and the
 * address. Every tag on offer is a pill in its own colour: the name ticks it for
 * the place, the dot opens a palette that recolours it for the whole trip.
 */
export function PlaceFormTags({ tags, t, manage = true }: { tags: PlaceTagsField; t: Translate; manage?: boolean }) {
  // Which palette is open: a tag's id, 'new' for the new tag's colour, or none.
  const [palette, setPalette] = useState<number | 'new' | null>(null);
  // The colour a tag shows while its custom colour is being dragged, before it is kept.
  const [preview, setPreview] = useState<{ id: number; color: string } | null>(null);
  const closePalette = () => {
    setPalette(null);
    setPreview(null);
  };
  if (!manage && tags.options.length === 0) return null;

  return (
    <div className={PANEL}>
      <CardHead icon={<Tag size={16} strokeWidth={2} />} title={t('places.tags')} />
      <div role="group" aria-label={t('places.tags')} className="space-y-2">
        {tags.options.length > 0 && (
          <div className={ROW}>
            {tags.options.map((tag) => {
              const color = (preview?.id === tag.id ? preview.color : tag.color) ?? FALLBACK_COLOR;
              return (
                <span
                  key={tag.id}
                  className={`${PILL} ${tag.on ? 'border-transparent bg-inverse text-inverse-text' : PILL_OFF}`}
                >
                  {manage ? (
                    <button
                      type="button"
                      aria-label={t('places.tagColor', { name: tag.name })}
                      aria-expanded={palette === tag.id}
                      onClick={() => (palette === tag.id ? closePalette() : setPalette(tag.id))}
                      className={DOT_BUTTON}
                    >
                      <span aria-hidden="true" className={DOT} style={{ background: color }} />
                    </button>
                  ) : (
                    <span aria-hidden="true" className={`${DOT} ms-2`} style={{ background: color }} />
                  )}
                  <button
                    type="button"
                    aria-pressed={tag.on}
                    onClick={() => tags.toggle(tag.id)}
                    className={`${NAME_BUTTON} ${tag.on ? 'pe-0' : 'pe-3 text-content-secondary hover:text-content'}`}
                    style={fs(12, 'body')}
                  >
                    <span className="truncate">{tag.name}</span>
                    {tag.on && (
                      <span aria-hidden="true" className={TICK}>
                        <Check size={13} strokeWidth={2.2} />
                      </span>
                    )}
                  </button>
                  {palette === tag.id && (
                    <TagColorPopover
                      label={t('places.tagColor', { name: tag.name })}
                      value={tag.color ?? null}
                      onPick={(next) => void tags.recolor(tag.id, next)}
                      onPreview={(next) => setPreview({ id: tag.id, color: next })}
                      onClose={closePalette}
                      t={t}
                    />
                  )}
                </span>
              );
            })}
          </div>
        )}
        {manage && (
          <div className="flex items-center gap-2">
            <div className={NEW_TAG}>
              <button
                type="button"
                aria-label={t('places.newTagColor')}
                aria-expanded={palette === 'new'}
                onClick={() => (palette === 'new' ? closePalette() : setPalette('new'))}
                className={DOT_BUTTON}
              >
                <span aria-hidden="true" className={DOT} style={{ background: tags.newColor }} />
              </button>
              <input
                type="text"
                value={tags.name}
                onChange={(e) => tags.setName(e.target.value)}
                onKeyDown={tags.handleNameKey}
                maxLength={TRIP_TAG_NAME_MAX}
                aria-label={t('places.newTag')}
                placeholder={t('places.newTag')}
                className={NEW_TAG_INPUT}
                style={fs(13, 'body')}
              />
              {palette === 'new' && (
                <TagColorPopover
                  label={t('places.newTagColor')}
                  value={tags.newColor}
                  onPick={tags.setNewColor}
                  onPreview={tags.setNewColor}
                  onClose={closePalette}
                  t={t}
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => void tags.addNew()}
              disabled={!tags.canAdd}
              aria-label={t('places.addTag')}
              className={ADD_BUTTON}
            >
              <Plus size={19} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
