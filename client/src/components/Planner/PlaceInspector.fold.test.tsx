import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPlace, buildTrip, buildUser } from '../../../tests/helpers/factories';
import { render, screen } from '../../../tests/helpers/render';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { useAuthStore } from '../../store/authStore';
import { useTripStore } from '../../store/tripStore';
import PlaceInspector from './PlaceInspector';

const defaultProps: ComponentProps<typeof PlaceInspector> = {
  place: buildPlace({ id: 1, name: 'Eiffel Tower', address: 'Champ de Mars, Paris', lat: 48.8584, lng: 2.2945 }),
  categories: [],
  days: [],
  selectedDayId: null,
  selectedAssignmentId: null,
  assignments: {},
  reservations: [],
  onClose: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onAssignToDay: vi.fn(),
  onRemoveAssignment: vi.fn(),
  files: [],
};

beforeEach(() => {
  resetAllStores();
  seedStore(useAuthStore, { user: buildUser(), isAuthenticated: true });
  seedStore(useTripStore, { trip: buildTrip({ id: 1 }) });
});

describe('PlaceInspector folded to its head (#3039)', () => {
  it('FE-PLANNER-INSPECTOR-112: Collapse folds the card to its name and keeps the place open; Expand unfolds it', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { container } = render(<PlaceInspector {...defaultProps} onClose={onClose} collapsible />);

    await user.click(screen.getByRole('button', { name: 'Collapse' }));

    expect(screen.getByText('Eiffel Tower')).toBeInTheDocument();
    expect(screen.queryByText('Champ de Mars, Paris')).toBeNull();
    // Hidden, not unmounted: the body and its plugin frames keep their state.
    expect(screen.getByTestId('inspector-scroll')).toHaveClass('hidden');
    expect(container.querySelector('footer')).toHaveClass('hidden');
    expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute('aria-expanded', 'false');
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Expand' }));

    expect(screen.getByText('Champ de Mars, Paris')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-scroll')).toHaveClass('flex');
    expect(container.querySelector('footer')).toHaveClass('flex');
  });

  it('FE-PLANNER-INSPECTOR-113: the next place opens as the last was left, and a card that may not fold is open', async () => {
    const user = userEvent.setup();
    const { rerender, unmount } = render(<PlaceInspector {...defaultProps} collapsible />);
    await user.click(screen.getByRole('button', { name: 'Collapse' }));

    const louvre = buildPlace({ id: 2, name: 'Louvre', address: 'Rue de Rivoli, Paris', lat: 48.86, lng: 2.34 });
    rerender(<PlaceInspector {...defaultProps} place={louvre} collapsible />);
    expect(screen.getByText('Louvre')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute('aria-expanded', 'false');

    // A sheet could not unfold it again, so it never opens folded.
    rerender(<PlaceInspector {...defaultProps} place={louvre} />);
    expect(screen.getByText('Rue de Rivoli, Paris')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Collapse' })).toBeNull();

    // Closed and opened again it is still folded, until it is unfolded.
    unmount();
    const again = render(<PlaceInspector {...defaultProps} collapsible />);
    await user.click(screen.getByRole('button', { name: 'Expand' }));
    again.unmount();
    render(<PlaceInspector {...defaultProps} place={louvre} collapsible />);
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute('aria-expanded', 'true');
  });
});
