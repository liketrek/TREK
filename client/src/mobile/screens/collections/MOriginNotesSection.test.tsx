// FE-MOB-ORIGINNOTES-001 to FE-MOB-ORIGINNOTES-004: the notes of a place on the phone sheet.
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import type { MockInstance } from 'vitest';

import {
  libraryDetail,
  libraryEntry,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen, waitFor } from '../../../../tests/helpers/render';
import { placesLibraryRepo } from '../../../repo/placesLibraryRepo';
import MOriginNotesSection from './MOriginNotesSection';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('../../../components/shared/Toast', () => {
  const toast = { error: toastError, success: vi.fn(), warning: vi.fn(), info: vi.fn() };
  return { useToast: () => toast };
});

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

function data(listNotes: string | null, canEdit = true): PlacesLibraryDetailResponse {
  const entry = libraryEntry({
    origins: [tripOrigin({ can_edit: canEdit }), listOrigin({ can_edit: canEdit })],
  });
  return libraryDetail(entry, [tripDetail(), listDetail({ notes: listNotes })]);
}

let saveNotes: MockInstance<typeof placesLibraryRepo.saveNotes>;

beforeEach(() => {
  toastError.mockReset();
  saveNotes = vi.spyOn(placesLibraryRepo, 'saveNotes').mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MOriginNotesSection', () => {
  it('FE-MOB-ORIGINNOTES-001: nothing to read and nowhere to write leaves the section out', () => {
    const { container } = render(<MOriginNotesSection data={data(null, false)} onSaved={vi.fn()} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-MOB-ORIGINNOTES-002: a read-only note shows its text and source, without pencil or composer', () => {
    render(<MOriginNotesSection data={data('Ask for Marco', false)} onSaved={vi.fn()} t={t} />);
    expect(screen.getByText('collections.notes')).toBeInTheDocument();
    expect(screen.getByText('Favourites')).toBeInTheDocument();
    expect(screen.getByText('Ask for Marco')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'placeNotes.edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: /placeNotes\.composer/ })).toBeNull();
  });

  it('FE-MOB-ORIGINNOTES-003: edits a note and saves the change, a failure toasts and keeps it open', async () => {
    const onSaved = vi.fn();
    saveNotes.mockRejectedValueOnce(new Error('offline'));
    render(<MOriginNotesSection data={data('Ask for Marco')} onSaved={onSaved} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'placeNotes.edit' }));
    const field = screen.getByRole('textbox', { name: 'placeNotes.fieldLabel:{"source":"Favourites"}' });
    expect(field).toHaveValue('Ask for Marco');
    fireEvent.change(field, { target: { value: 'Ask for Giulia' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('common.error'));
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(saveNotes).toHaveBeenLastCalledWith({ kind: 'list', collection_place_id: 900 }, 'Ask for Giulia');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('FE-MOB-ORIGINNOTES-004: the composer writes into the first empty place, the chips switch it, cancel closes it', () => {
    render(<MOriginNotesSection data={data(null)} onSaved={vi.fn()} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: /placeNotes\.composer/ }));
    expect(screen.getByText('placeNotes.for')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /placeMedia\.everywhere/ })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: /Rome 2026/ }));
    expect(screen.getByRole('textbox', { name: 'placeNotes.fieldLabel:{"source":"Rome 2026"}' })).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
