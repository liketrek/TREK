import { voteTargetsOf } from '../../../../src/nest/places-library/place-votes.helpers';
import type { EntryRows } from '../../../../src/nest/places-library/places-library.helpers';

import { describe, expect, it } from 'vitest';

describe('voteTargetsOf', () => {
  it('names the trip and list places of the entry chosen for the vote', () => {
    const rows = {
      trips: [{ id: 1, trip_id: 2 }],
      saved: [{ id: 3 }],
    } as EntryRows;
    expect(voteTargetsOf(rows)).toEqual({ trips: [{ tripId: 2, placeId: 1 }], lists: [{ placeId: 3 }] });
  });
});
