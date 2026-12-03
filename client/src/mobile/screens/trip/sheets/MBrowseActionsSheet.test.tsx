import { describe, expect, it, vi } from 'vitest';
import { buildDay, buildPlace } from '../../../../../tests/helpers/factories';
import { fireEvent, render, screen, waitFor } from '../../../../../tests/helpers/render';
import type { MTripShellApi, TripPlanner } from '../MTripShell';
import MBrowseActionsSheet from './MBrowseActionsSheet';

const place = buildPlace({ id: 42, name: 'Ridge walk' });
const day = buildDay({ id: 14, day_number: 2, title: 'Mountain day' });

function renderSheet(direct: boolean) {
  const assign = vi.fn().mockResolvedValue(true);
  const close = vi.fn();
  const planner = {
    places: [place],
    days: [day],
    tours: [],
    can: () => true,
    isTourPlace: () => false,
    handleAssignToDay: assign,
  } as unknown as TripPlanner;
  const shell = {
    sheet: { id: 'bract', payload: { placeId: place.id, dayPicker: direct } },
    closeSheet: close,
  } as unknown as MTripShellApi;
  render(<MBrowseActionsSheet planner={planner} shell={shell} />);
  return { assign, close };
}

describe('mobile place day picker', () => {
  it('picks a day directly from quick-add and closes after success', async () => {
    const { assign, close } = renderSheet(true);
    expect(screen.queryByRole('button', { name: 'View details' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Mountain day/ }));
    expect(assign).toHaveBeenCalledWith(place.id, day.id);
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
  });

  it('returns to the same place actions when opened from the action list', () => {
    renderSheet(false);
    fireEvent.click(screen.getByRole('button', { name: 'Add to which day?' }));
    expect(screen.getByRole('button', { name: /Mountain day/ })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'View details' })).toBeVisible();
  });
});
