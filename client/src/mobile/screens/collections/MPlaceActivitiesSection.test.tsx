// FE-M-PLACEACTSECTION-001 to FE-M-PLACEACTSECTION-005: the tours and bookings of a place
// on the phone (PLC-18), against a mocked hook.
import {
  activitiesState,
  activityCandidate,
  listSource,
  placeActivity,
  tripSource,
} from '../../../../tests/helpers/placeExtras';
import { libraryEntry } from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import { usePlaceActivities } from '../../../components/Collections/usePlaceActivities';
import MPlaceActivitiesSection from './MPlaceActivitiesSection';

const mockNavigate = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../../../components/Collections/usePlaceActivities', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../components/Collections/usePlaceActivities')>();
  return { ...actual, usePlaceActivities: vi.fn() };
});

const hook = vi.mocked(usePlaceActivities);
const t = (k: string) => k;

function show(state = activitiesState()) {
  hook.mockReturnValue(state);
  render(<MPlaceActivitiesSection entry={libraryEntry()} language="en-GB" t={t} />);
  return state;
}

beforeEach(() => {
  mockNavigate.mockClear();
  hook.mockReset();
});

describe('MPlaceActivitiesSection', () => {
  it('FE-M-PLACEACTSECTION-001: is not there with nothing linked and nothing to link', () => {
    show();
    expect(screen.queryByText('placeActivities.title')).toBeNull();
  });

  it('FE-M-PLACEACTSECTION-002: an activity opens where it lives, a said link comes off again', () => {
    const linked = placeActivity();
    const implicit = placeActivity({ key: 'reservation:8', title: 'Dinner', can_unlink: false });
    const state = show(activitiesState({ activities: [linked, implicit] }));
    expect(screen.getByText('placeActivities.title')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Colosseum tickets/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/trips/5?booking=7');
    const unlink = screen.getAllByRole('button', { name: 'placeActivities.unlink' });
    expect(unlink).toHaveLength(1);
    fireEvent.click(unlink[0]);
    expect(state.unlink).toHaveBeenCalledWith(linked);
    expect(screen.queryByRole('button', { name: 'placeActivities.link' })).toBeNull();
  });

  it('FE-M-PLACEACTSECTION-003: with nothing linked yet the round button opens the picker', () => {
    const state = show(activitiesState({ canLink: true }));
    expect(screen.getByText('placeActivities.none')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'placeActivities.link' }));
    expect(state.openPicker).toHaveBeenCalledTimes(1);
    expect(state.closePicker).not.toHaveBeenCalled();
  });

  it('FE-M-PLACEACTSECTION-004: an open picker lists the candidates, links one, and the button closes it', () => {
    const tour = activityCandidate({ key: 'collection_tour:3', type: 'tour', title: 'Old town walk' });
    const state = show(
      activitiesState({
        canLink: true,
        picking: [
          { source: tripSource(), candidates: [activityCandidate()] },
          { source: listSource(), candidates: [tour] },
        ],
      })
    );
    expect(screen.queryByText('placeActivities.none')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Old town walk/ }));
    expect(state.link).toHaveBeenCalledWith(listSource(), tour);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(state.closePicker).toHaveBeenCalledTimes(1);
    expect(state.openPicker).not.toHaveBeenCalled();
  });

  it('FE-M-PLACEACTSECTION-005: a picker without candidates says so, and a running write disables the buttons', () => {
    show(activitiesState({ canLink: true, busy: true, picking: [{ source: tripSource(), candidates: [] }] }));
    expect(screen.getByText('placeActivities.nothingToLink')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'common.close' })).toBeDisabled();
  });
});
