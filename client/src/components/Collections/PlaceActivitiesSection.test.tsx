// FE-COMP-PLACEACTSECTION-001 to FE-COMP-PLACEACTSECTION-006: the tours and bookings of a
// place in the desktop sheet of All places (PLC-18), against a mocked hook.
import {
  activitiesState,
  activityCandidate,
  listSource,
  placeActivity,
  tripSource,
} from '../../../tests/helpers/placeExtras';
import { libraryEntry } from '../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import PlaceActivitiesSection from './PlaceActivitiesSection';
import { usePlaceActivities } from './usePlaceActivities';

const mockNavigate = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('./usePlaceActivities', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./usePlaceActivities')>();
  return { ...actual, usePlaceActivities: vi.fn() };
});

const hook = vi.mocked(usePlaceActivities);
const t = (k: string) => k;

function show(state = activitiesState()) {
  hook.mockReturnValue(state);
  render(<PlaceActivitiesSection entry={libraryEntry()} language="en-GB" t={t} />);
  return state;
}

beforeEach(() => {
  mockNavigate.mockClear();
  hook.mockReset();
});

describe('PlaceActivitiesSection', () => {
  it('FE-COMP-PLACEACTSECTION-001: is not there with nothing linked and nothing to link', () => {
    show();
    expect(screen.queryByText('placeActivities.title')).toBeNull();
  });

  it('FE-COMP-PLACEACTSECTION-002: an activity opens where it lives, a said link comes off again', () => {
    const linked = placeActivity();
    const implicit = placeActivity({
      key: 'tour:8',
      type: 'tour',
      title: 'Forum walk',
      target: { kind: 'tour', trip_id: 5, tour_id: 8 },
      can_unlink: false,
    });
    const state = show(activitiesState({ activities: [linked, implicit] }));
    fireEvent.click(screen.getByRole('button', { name: /Colosseum tickets/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/trips/5?booking=7');
    fireEvent.click(screen.getByRole('button', { name: /Forum walk/ }));
    expect(mockNavigate).toHaveBeenLastCalledWith('/trips/5?tour=8');
    const unlink = screen.getAllByRole('button', { name: 'placeActivities.unlink' });
    expect(unlink).toHaveLength(1);
    fireEvent.click(unlink[0]);
    expect(state.unlink).toHaveBeenCalledWith(linked);
    expect(screen.getByText('placeActivities.atThisPlace')).toBeInTheDocument();
    // Nothing more to link: no "+ Link".
    expect(screen.queryByRole('button', { name: /placeActivities\.link/ })).toBeNull();
  });

  it('FE-COMP-PLACEACTSECTION-003: with nothing linked yet but rights to link, it says so and offers the picker', () => {
    const state = show(activitiesState({ canLink: true }));
    expect(screen.getByText('placeActivities.none')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /placeActivities\.link/ }));
    expect(state.openPicker).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-PLACEACTSECTION-004: the picker lists the candidates of every source and links the picked one', () => {
    const booking = activityCandidate();
    const tour = activityCandidate({ key: 'collection_tour:3', type: 'tour', title: 'Old town walk' });
    const state = show(
      activitiesState({
        canLink: true,
        picking: [
          { source: tripSource(), candidates: [booking] },
          { source: listSource(), candidates: [tour] },
        ],
      })
    );
    expect(screen.getByText('placeActivities.pickTitle')).toBeInTheDocument();
    expect(screen.queryByText('placeActivities.none')).toBeNull();
    expect(screen.queryByText('placeActivities.nothingToLink')).toBeNull();
    // The "+ Link" button gives way to the open picker.
    expect(screen.queryByRole('button', { name: /placeActivities\.link/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Old town walk/ }));
    expect(state.link).toHaveBeenCalledWith(listSource(), tour);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(state.closePicker).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-PLACEACTSECTION-005: a picker without candidates says there is nothing to link', () => {
    show(activitiesState({ canLink: true, picking: [{ source: tripSource(), candidates: [] }] }));
    expect(screen.getByText('placeActivities.nothingToLink')).toBeInTheDocument();
  });

  it('FE-COMP-PLACEACTSECTION-006: while a write runs the buttons wait', () => {
    show(
      activitiesState({
        activities: [placeActivity()],
        canLink: true,
        busy: true,
      })
    );
    expect(screen.getByRole('button', { name: /placeActivities\.link/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'placeActivities.unlink' })).toBeDisabled();
  });
});
