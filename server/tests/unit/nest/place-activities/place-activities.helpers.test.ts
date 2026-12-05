/**
 * The pure half of the place activities (PLC-18): rows into the wire shape,
 * each activity once per place with why it belongs, the candidates left and
 * the one target a trip link names.
 */
import type {
  ActivityBookingRow,
  ActivityKeptTourRow,
  ActivityTourRow,
} from '../../../../src/db/repositories/PlaceActivityLinks.repository';
import {
  keptTourCandidate,
  oncePerTarget,
  remainingCandidates,
  savedPlaceActivities,
  tripActivityTargetOf,
  tripPlaceActivities,
} from '../../../../src/nest/place-activities/place-activities.helpers';
import { placeActivitySchema } from '@trek/shared';

import { describe, expect, it } from 'vitest';

const booking = (over: Partial<ActivityBookingRow>): ActivityBookingRow => ({
  source_id: 7,
  trip_id: 1,
  trip_title: 'Alps',
  reservation_id: 10,
  title: 'Guided tour',
  type: 'tour',
  status: 'confirmed',
  reservation_time: null,
  reservation_end_time: null,
  date: null,
  day_number: null,
  ...over,
});
const tour = (over: Partial<ActivityTourRow>): ActivityTourRow => ({
  source_id: 7,
  trip_id: 1,
  trip_title: 'Alps',
  tour_id: 20,
  title: 'Ridge walk',
  tour_type: 'hike',
  date: '2026-07-02',
  day_number: 2,
  ...over,
});
const kept: ActivityKeptTourRow = {
  source_id: 8,
  collection_id: 3,
  collection_name: 'Food',
  collection_tour_id: 30,
  title: 'Kept ridge',
  tour_type: 'hike',
};
const source = { kind: 'trip', trip_id: 1, place_id: 7 } as const;

describe('place activities helpers', () => {
  it('PAH-001: a booking linked and belonging by itself is one activity with both flags; only the link can go', () => {
    const activities = tripPlaceActivities(
      source,
      {
        linkedBookings: [booking({ reservation_id: 10 }), booking({ reservation_id: 11, source_id: 99 })],
        implicitBookings: [
          { ...booking({ reservation_id: 10 }), via: 'plan' },
          { ...booking({ reservation_id: 10 }), via: 'place' },
          { ...booking({ reservation_id: 12, title: 'Dinner', reservation_time: '2026-07-01T19:00' }), via: 'stay' },
        ],
        linkedTours: [tour({ tour_id: 20 })],
        stationTours: [tour({ tour_id: 20 }), tour({ tour_id: 21, title: 'Old town walk' })],
      },
      true,
    );
    expect(activities.map((a) => [a.key, a.explicit, a.implicit_via, a.can_unlink])).toEqual([
      ['reservation:12', false, 'stay', false],
      ['reservation:10', true, 'place', true],
      ['tour:21', false, 'station', false],
      ['tour:20', true, 'station', true],
    ]);
    for (const activity of activities) expect(placeActivitySchema.parse(activity)).toEqual(activity);
    expect(activities[1]).toMatchObject({
      type: 'booking',
      origin: { kind: 'trip', trip_id: 1, trip_title: 'Alps' },
      target: { kind: 'reservation', trip_id: 1, reservation_id: 10 },
      source,
      booking_type: 'tour',
      tour_type: null,
    });
    expect(activities[3]).toMatchObject({
      type: 'tour',
      target: { kind: 'tour', trip_id: 1, tour_id: 20 },
      date: '2026-07-02',
    });
  });

  it('PAH-002: without the right to change links nothing can be unlinked; bookings without a time come last', () => {
    const activities = tripPlaceActivities(
      source,
      {
        linkedBookings: [
          booking({ reservation_id: 3 }),
          booking({ reservation_id: 2, reservation_time: '2026-07-01' }),
        ],
        implicitBookings: [],
        linkedTours: [],
        stationTours: [],
      },
      false,
    );
    expect(activities.map((a) => [a.key, a.can_unlink])).toEqual([
      ['reservation:2', false],
      ['reservation:3', false],
    ]);
  });

  it('PAH-003: the kept tours of a saved place, the candidates left and each target once', () => {
    const listSource = { kind: 'list', collection_id: 3, collection_place_id: 8 } as const;
    const activities = savedPlaceActivities(
      listSource,
      [kept, { ...kept, source_id: 9, collection_tour_id: 31 }],
      true,
    );
    expect(activities).toEqual([
      expect.objectContaining({
        key: 'collection_tour:30',
        origin: { kind: 'list', collection_id: 3, collection_name: 'Food' },
        target: { kind: 'collection_tour', collection_id: 3, collection_tour_id: 30 },
        source: listSource,
        explicit: true,
        can_unlink: true,
      }),
    ]);
    const other = keptTourCandidate({ ...kept, collection_tour_id: 31, title: 'Kept lake' });
    expect(remainingCandidates([keptTourCandidate(kept), other], activities)).toEqual([other]);
    const twice = [...activities, { ...activities[0], source: { ...listSource, collection_place_id: 9 } }];
    expect(oncePerTarget(twice)).toEqual(activities);
  });

  it('PAH-004: a trip link names exactly one booking or tour', () => {
    expect(tripActivityTargetOf(4, undefined)).toEqual({ reservation_id: 4 });
    expect(tripActivityTargetOf(undefined, 5)).toEqual({ tour_id: 5 });
    expect(() => tripActivityTargetOf(4, 5)).toThrow('Give either reservation_id or tour_id');
    expect(() => tripActivityTargetOf(undefined, undefined)).toThrow('Give either reservation_id or tour_id');
  });
});
