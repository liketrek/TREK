import { describe, expect, it, vi } from 'vitest';
import { buildDay, buildDayNote } from '../../../../../tests/helpers/factories';
import { fireEvent, render, screen, waitFor } from '../../../../../tests/helpers/render';
import type { DayNote } from '../../../../types';
import type { TripPlanner } from '../MTripShell';
import MNoteSheet from './MNoteSheet';

function renderNote(note?: DayNote) {
  const day = buildDay({ id: 14, title: 'Mountain day' });
  const addDayNote = vi.fn().mockResolvedValue(undefined);
  const updateDayNote = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  const planner = {
    t: (key: string) => key,
    tripId: 7,
    days: [day],
    tripActions: { addDayNote, updateDayNote },
  } as unknown as TripPlanner;
  render(<MNoteSheet planner={planner} open payload={{ dayId: day.id, note }} onClose={onClose} />);
  return { addDayNote, updateDayNote, onClose };
}

describe('mobile day-note fields', () => {
  it('saves an optional time and a Markdown note through the same day-note write', async () => {
    const { addDayNote, onClose } = renderNote();
    fireEvent.change(screen.getByLabelText('common.title'), { target: { value: 'Lunch' } });
    fireEvent.change(screen.getByLabelText('dayplan.noteSubtitle'), { target: { value: '- Bring water' } });
    fireEvent.change(screen.getByLabelText('planner.noteTimePlaceholder'), { target: { value: '12:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.add' }));

    expect(addDayNote).toHaveBeenCalledWith(
      7,
      14,
      expect.objectContaining({ text: 'Lunch', time: '12:30\n- Bring water' })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it('keeps the existing detail format when only the title is edited', async () => {
    const original = '9:15 - Bring **water**';
    const { updateDayNote, onClose } = renderNote(buildDayNote({ id: 42, text: 'Lunch', time: original }));
    expect(screen.getByLabelText('planner.noteTimePlaceholder')).toHaveValue('09:15');
    expect(screen.getByLabelText('dayplan.noteSubtitle')).toHaveValue('Bring **water**');
    fireEvent.change(screen.getByLabelText('common.title'), { target: { value: 'Morning stop' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));

    expect(updateDayNote).toHaveBeenCalledWith(
      7,
      14,
      42,
      expect.objectContaining({ text: 'Morning stop', time: original })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });
});
