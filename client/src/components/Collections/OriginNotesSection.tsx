import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { Bookmark, Eye, Layers, Luggage, NotebookPen, Pencil, PenLine } from 'lucide-react';
import React, { useCallback, useRef } from 'react';
import Markdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import type { TranslationFn } from '../../types';
import MarkdownToolbar from '../Journey/MarkdownToolbar';
import { focusRevealedEditor } from '../shared/dialogFocus';
import { markdownLinkComponents } from '../shared/markdownLink';
import { Tooltip } from '../shared/Tooltip';
import PlaceCard from './PlaceCard';
import { useOriginNotes, type OriginNote } from './useOriginNotes';

type Notes = ReturnType<typeof useOriginNotes>;

const SourceIcon = ({ kind }: { kind: 'trip' | 'list' }) =>
  kind === 'trip' ? <Luggage size={12} /> : <Bookmark size={12} />;

/** A note as written: markdown with links, under where it is kept. */
function NoteCard({ note, n, t }: { note: OriginNote; n: Notes; t: TranslationFn }) {
  return (
    <article className="place-note">
      <header className="place-note-head">
        <SourceIcon kind={note.kind} />
        <span className="min-w-0 flex-1 truncate">{note.source}</span>
        {note.canEdit && (
          <Tooltip label={t('placeNotes.edit')}>
            <button
              type="button"
              onClick={() => n.edit(note)}
              aria-label={t('placeNotes.edit')}
              className="place-note-edit"
            >
              <Pencil size={13} />
            </button>
          </Tooltip>
        )}
      </header>
      <div className="col-detail-md collab-note-md place-note-body">
        <Markdown remarkPlugins={[remarkGfm, remarkBreaks]} components={markdownLinkComponents}>
          {note.text}
        </Markdown>
      </div>
    </article>
  );
}

/**
 * Writing a note: where it goes (chips, while it is a new one), a markdown
 * toolbar, writing or a preview of how it reads, and save. Ctrl or Cmd + Enter saves.
 */
function NoteEditor({ n, t }: { n: Notes; t: TranslationFn }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const attachEditor = useCallback((element: HTMLTextAreaElement | null) => {
    ref.current = element;
    focusRevealedEditor(element);
  }, []);
  const current = n.composeTargets.find((x) => x.key === n.editing) ?? n.notes.find((x) => x.key === n.editing);
  const multi = n.isNew && n.composeTargets.length > 1;
  return (
    <>
      {multi && (
        <div className="place-editor-for">
          <span className="me-1">{t('placeNotes.for')}</span>
          <button
            type="button"
            aria-pressed={n.everywhere}
            onClick={() => n.retarget('all')}
            data-no-press
            className={n.everywhere ? 'place-for-chip on' : 'place-for-chip'}
          >
            <Layers size={12} /> {t('placeMedia.everywhere')}
          </button>
          {n.composeTargets.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={!n.everywhere && x.key === n.editing}
              onClick={() => n.retarget(x.key)}
              data-no-press
              className={!n.everywhere && x.key === n.editing ? 'place-for-chip on' : 'place-for-chip'}
            >
              <SourceIcon kind={x.kind} /> {x.source}
            </button>
          ))}
        </div>
      )}
      <div className="place-editor">
        {!multi && current && (
          <div className="place-note-head">
            <SourceIcon kind={current.kind} />
            <span className="min-w-0 flex-1 truncate">{current.source}</span>
          </div>
        )}
        <div className="place-editor-bar">
          {!n.preview && <MarkdownToolbar textareaRef={ref} onUpdate={n.setDraft} />}
          <div className="place-seg ms-auto" role="group">
            <button type="button" aria-pressed={!n.preview} onClick={() => n.setPreview(false)}>
              <PenLine size={12} /> {t('placeNotes.write')}
            </button>
            <button type="button" aria-pressed={n.preview} onClick={() => n.setPreview(true)}>
              <Eye size={12} /> {t('placeNotes.preview')}
            </button>
          </div>
        </div>
        {n.preview ? (
          <div className="col-detail-md collab-note-md place-editor-preview">
            {n.draft.trim() ? (
              <Markdown remarkPlugins={[remarkGfm, remarkBreaks]} components={markdownLinkComponents}>
                {n.draft}
              </Markdown>
            ) : (
              <span className="col-origin-sub">{t('placeNotes.nothingYet')}</span>
            )}
          </div>
        ) : (
          <textarea
            ref={attachEditor}
            rows={6}
            value={n.draft}
            onChange={(e) => n.setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void n.save();
              }
            }}
            placeholder={t('placeNotes.placeholder')}
            aria-label={current ? t('placeNotes.fieldLabel', { source: current.source }) : t('collections.notes')}
            className="place-editor-text"
          />
        )}
        <footer className="place-editor-foot">
          <span className="col-origin-sub">{t('placeNotes.markdownHint')}</span>
          <button type="button" onClick={n.cancel} className="col-detail-btn ms-auto">
            {t('common.cancel')}
          </button>
          <button type="button" onClick={() => void n.save()} disabled={n.busy} className="col-detail-btn primary">
            {t('common.save')}
          </button>
        </footer>
      </div>
    </>
  );
}

/**
 * The notes of a place in the desktop view (PLC-17): each trip's and each list's
 * own, rendered as markdown under where it is kept, then a "write a note" field
 * that opens the editor. A note is edited where it lives and only where allowed.
 */
export function OriginNotesView({ state: n, t }: { state: Notes; t: TranslationFn }): React.ReactElement | null {
  if (n.notes.length === 0 && n.targets.length === 0 && !n.editing) return null;
  return (
    <PlaceCard icon={NotebookPen} title={t('collections.notes')} count={n.notes.filter((x) => x.text.trim()).length}>
      {n.notes.map((note) =>
        n.editing === note.key && !n.isNew ? (
          <NoteEditor key={note.key} n={n} t={t} />
        ) : (
          note.text.trim() && <NoteCard key={note.key} note={note} n={n} t={t} />
        )
      )}
      {n.isNew && <NoteEditor n={n} t={t} />}
      {!n.editing && n.targets.length > 0 && (
        <button type="button" onClick={n.compose} className="place-composer">
          <PenLine size={15} />
          {t('placeNotes.composer')}
        </button>
      )}
    </PlaceCard>
  );
}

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
  return <OriginNotesView state={n} t={t} />;
}
