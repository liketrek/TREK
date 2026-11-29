import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { Bookmark, Luggage, Pencil, Plus } from 'lucide-react';
import { useOriginNotes } from '../../../components/Collections/useOriginNotes';
import type { TranslationFn } from '../../../types';
import { CancelPill, Eyebrow, PrimaryPill, TEXTAREA_CLS } from './MCollSheetKit';

/** The notes of a place on the phone (PLC-17), each with where it comes from; the logic is the desktop sheet's. */
export default function MOriginNotesSection({
  data,
  onSaved,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onSaved: () => void;
  t: TranslationFn;
}) {
  const n = useOriginNotes({ data, onSaved, t });
  if (n.notes.length === 0 && n.targets.length === 0) return null;
  return (
    <>
      <div className="mb-[6px] mt-4 flex items-center gap-2">
        <Eyebrow>{t('collections.notes').toUpperCase()}</Eyebrow>
        {n.targets.length > 0 && (
          <button
            type="button"
            onClick={n.add}
            aria-label={t('placeNotes.add')}
            className="ms-auto flex h-7 w-7 items-center justify-center rounded-full bg-m-ic text-m-ink"
          >
            <Plus size={14} />
          </button>
        )}
      </div>
      {n.choosing && (
        <div className="mb-2 flex flex-wrap gap-[6px]">
          {n.targets.map((target) => (
            <button
              key={target.key}
              type="button"
              onClick={() => n.edit(target)}
              className="inline-flex items-center gap-1 rounded-full border border-m-rowbr bg-m-ic px-3 py-[6px] text-caption font-semibold text-m-ink"
            >
              {target.kind === 'trip' ? <Luggage size={11} /> : <Bookmark size={11} />} {target.source}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2">
        {n.notes.map((note) => (
          <div key={note.key} className="rounded-2xl border border-m-rowbr bg-m-sheet p-3">
            <div className="flex items-center gap-[6px] text-caption font-semibold text-m-faint">
              {note.kind === 'trip' ? <Luggage size={11} /> : <Bookmark size={11} />}
              <span className="min-w-0 flex-1 truncate">{note.source}</span>
              {note.canEdit && n.editing !== note.key && (
                <button
                  type="button"
                  onClick={() => n.edit(note)}
                  aria-label={t('placeNotes.edit')}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-m-ic text-m-ink"
                >
                  <Pencil size={13} />
                </button>
              )}
            </div>
            {n.editing === note.key ? (
              <>
                <textarea
                  rows={4}
                  autoFocus
                  className={`${TEXTAREA_CLS} mt-2`}
                  value={n.draft}
                  onChange={(e) => n.setDraft(e.target.value)}
                  aria-label={t('placeNotes.fieldLabel', { source: note.source })}
                />
                <div className="mt-2 flex gap-2">
                  <CancelPill onClick={n.cancel} className="flex-1">
                    {t('common.cancel')}
                  </CancelPill>
                  <PrimaryPill onClick={() => void n.save()} disabled={n.busy} className="flex-1">
                    {t('common.save')}
                  </PrimaryPill>
                </div>
              </>
            ) : (
              <p dir="auto" className="m-0 mt-1 whitespace-pre-wrap text-body text-m-ink">
                {note.text}
              </p>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
