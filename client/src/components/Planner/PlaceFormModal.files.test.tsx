// FE-PLANNER-PLACEFORM-FILES-001 and FE-PLANNER-PLACEFORM-FILES-002: the files a place already
// has, in the desktop dialog (#3480). What a removal does is usePlaceFileRemoval's, tested there.
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildPlace, buildTrip, buildTripFile, buildUser } from '../../../tests/helpers/factories';
import { placeFormProps, seedPlaceFormStores } from '../../../tests/helpers/placeFormSetup';
import { render, screen, waitFor, within } from '../../../tests/helpers/render';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { useAuthStore } from '../../store/authStore';
import { useTripStore } from '../../store/tripStore';
import PlaceFormModal from './PlaceFormModal';

const place = buildPlace({ id: 4, trip_id: 1, name: 'Belem Tower' });

beforeEach(() => {
  resetAllStores();
  seedPlaceFormStores();
  seedStore(useAuthStore, { user: buildUser({ id: 1 }), isAuthenticated: true });
  seedStore(useTripStore, {
    trip: buildTrip({ id: 1, user_id: 1 }),
    files: [
      buildTripFile({ id: 7, trip_id: 1, place_id: 4, original_name: 'map.pdf' }),
      buildTripFile({ id: 8, trip_id: 1, place_id: 5, original_name: 'elsewhere.pdf' }),
    ],
  });
});

describe('PlaceFormModal, the files of the place', () => {
  it('FE-PLANNER-PLACEFORM-FILES-001: lists the files of the edited place and removes one', async () => {
    const user = userEvent.setup();
    const deleteFile = vi.fn().mockResolvedValue(undefined);
    seedStore(useTripStore, { deleteFile });
    render(<PlaceFormModal {...placeFormProps} place={place} />);
    const attached = within(screen.getByTestId('attached-files'));
    expect(attached.getByText('map.pdf')).toBeInTheDocument();
    expect(screen.queryByText('elsewhere.pdf')).not.toBeInTheDocument();

    await user.click(attached.getByRole('button', { name: 'Delete: map.pdf' }));
    await waitFor(() => expect(deleteFile).toHaveBeenCalledWith(1, 7));
  });

  it('FE-PLANNER-PLACEFORM-FILES-002: a new place has none to list', () => {
    render(<PlaceFormModal {...placeFormProps} />);
    expect(screen.queryByTestId('attached-files')).not.toBeInTheDocument();
    expect(screen.getByText('Attach')).toBeInTheDocument();
  });
});
