import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { Bookmark, Luggage, NotebookPen, Pencil, Plus } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import { TEXTAREA } from '../shared/dialogParts';
import { Tooltip } from '../shared/Tooltip';
import { useOriginNotes } from './useOriginNotes';

/**
 * The notes of a place of All places in the desktop sheet (PLC-17): each trip's
 * and each list's own, with where it comes from, apart from the description.
 * The reader edits a note in place where that trip or list lets them.
 */
export default function OriginNotesSection({
  data,
  onSaved,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onSaved: () => void;
  t: TranslationFn;
}): React.ReactElement | null {
  const n = useOriginNotes({ data, onSaved, t });
  if (n.notes.length === 0 && n.targets.length === 0) return null;
  return (
    <section className="col-detail-field">
      <div className="flex items-center gap-2">
        <span className="col-detail-label">
          <NotebookPen size={12} /> {t('collections.notes')}
        </span>
        {n.targets.length > 0 && (
          <button type="button" onClick={n.add} className="col-detail-action ms-auto">
            <Plus size={13} /> {t('placeNotes.add')}
          </button>
        )}
      </div>
      {n.choosing && (
        <div className="flex flex-wrap gap-1.5">
          {n.targets.map((target) => (
            <button key={target.key} type="button" onClick={() => n.edit(target)} className="col-origin-chip">
              {target.kind === 'trip' ? <Luggage size={11} /> : <Bookmark size={11} />} {target.source}
            </button>
          ))}
        </div>
      )}
      {n.notes.map((note) => (
        <div key={note.key} className="col-origin-notes">
          <span className="flex items-center gap-1.5 text-caption font-semibold text-content-faint">
            {note.kind === 'trip' ? <Luggage size={11} /> : <Bookmark size={11} />}
            <span className="min-w-0 flex-1 truncate">{note.source}</span>
            {note.canEdit && n.editing !== note.key && (
              <Tooltip label={t('placeNotes.edit')}>
                <button
                  type="button"
                  onClick={() => n.edit(note)}
                  aria-label={t('placeNotes.edit')}
                  className="grid h-6 w-6 place-items-center rounded-md text-content-muted hover:bg-surface-secondary hover:text-content"
                >
                  <Pencil size={12} />
                </button>
              </Tooltip>
            )}
          </span>
          {n.editing === note.key ? (
            <>
              <textarea
                rows={4}
                autoFocus
                className={TEXTAREA}
                value={n.draft}
                onChange={(e) => n.setDraft(e.target.value)}
                aria-label={t('placeNotes.fieldLabel', { source: note.source })}
              />
              <span className="flex justify-end gap-2">
                <button type="button" onClick={n.cancel} className="col-detail-action">
                  {t('common.cancel')}
                </button>
                <button type="button" onClick={() => void n.save()} disabled={n.busy} className="col-detail-btn">
                  {t('common.save')}
                </button>
              </span>
            </>
          ) : (
            <span dir="auto" className="txt">
              {note.text}
            </span>
          )}
        </div>
      ))}
    </section>
  );
}
