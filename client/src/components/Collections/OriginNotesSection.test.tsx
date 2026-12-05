// FE-COMP-ORIGINNOTESSEC-001 to FE-COMP-ORIGINNOTESSEC-005: the notes section of the desktop place sheet.
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import type { MockInstance } from 'vitest';

import {
  libraryDetail,
  libraryEntry,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen, waitFor } from '../../../tests/helpers/render';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import OriginNotesSection from './OriginNotesSection';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('../shared/Toast', () => {
  const toast = { error: toastError, success: vi.fn(), warning: vi.fn(), info: vi.fn() };
  return { useToast: () => toast };
});

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

function data(tripNotes: string | null, canEdit = true): PlacesLibraryDetailResponse {
  const entry = libraryEntry({
    origins: [tripOrigin({ can_edit: canEdit }), listOrigin({ can_edit: canEdit })],
  });
  return libraryDetail(entry, [tripDetail({ notes: tripNotes }), listDetail()]);
}

let saveNotes: MockInstance<typeof placesLibraryRepo.saveNotes>;

beforeEach(() => {
  toastError.mockReset();
  saveNotes = vi.spyOn(placesLibraryRepo, 'saveNotes').mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OriginNotesSection', () => {
  it('FE-COMP-ORIGINNOTESSEC-001: nothing to read and nowhere to write leaves the section out', () => {
    const { container } = render(<OriginNotesSection data={data(null, false)} onSaved={vi.fn()} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-ORIGINNOTESSEC-002: a read-only note shows with its source and no pencil or composer', () => {
    render(<OriginNotesSection data={data('Buy tickets online', false)} onSaved={vi.fn()} t={t} />);
    expect(screen.getByText('collections.notes')).toBeInTheDocument();
    expect(screen.getByText('Rome 2026')).toBeInTheDocument();
    expect(screen.getByText('Buy tickets online')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'placeNotes.edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: /placeNotes\.composer/ })).toBeNull();
  });

  it('FE-COMP-ORIGINNOTESSEC-003: edits a note in place and saves it', async () => {
    const onSaved = vi.fn();
    render(<OriginNotesSection data={data('Buy tickets online')} onSaved={onSaved} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'placeNotes.edit' }));
    const field = screen.getByRole('textbox', { name: 'placeNotes.fieldLabel:{"source":"Rome 2026"}' });
    expect(field).toHaveValue('Buy tickets online');
    // The pencil hides while its note is open.
    expect(screen.queryByRole('button', { name: 'placeNotes.edit' })).toBeNull();
    fireEvent.change(field, { target: { value: 'Tickets at the gate' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(saveNotes).toHaveBeenCalledWith({ kind: 'trip', trip_id: 5, place_id: 42 }, 'Tickets at the gate');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('FE-COMP-ORIGINNOTESSEC-004: the composer goes straight to the one empty place, and cancel closes it', () => {
    render(<OriginNotesSection data={data('Buy tickets online')} onSaved={vi.fn()} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: /placeNotes\.composer/ }));
    // One place to write in: nothing to choose.
    expect(screen.queryByText('placeNotes.for')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'placeNotes.fieldLabel:{"source":"Favourites"}' })).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(saveNotes).not.toHaveBeenCalled();
  });

  it('FE-COMP-ORIGINNOTESSEC-005: with several empty places the composer offers each and everywhere, a pick moves the note', () => {
    render(<OriginNotesSection data={data(null)} onSaved={vi.fn()} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: /placeNotes\.composer/ }));
    expect(screen.getByText('placeNotes.for')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /placeMedia\.everywhere/ })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: /Favourites/ }));
    expect(screen.getByRole('textbox', { name: 'placeNotes.fieldLabel:{"source":"Favourites"}' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Favourites/ })).toHaveAttribute('aria-pressed', 'true');
  });
});
