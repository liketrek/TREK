import { describe, expect, it } from 'vitest';
import { buildPlace } from '../../../tests/helpers/factories';
import { render, screen } from '../../../tests/helpers/render';
import { DayPlanPlaceSubline } from './DayPlanPlaceSubline';

describe('DayPlanPlaceSubline', () => {
  it('a regular stop keeps its description faint and fades its end', () => {
    const place = buildPlace({ description: 'Old town walk', place_time: null });
    render(
      <DayPlanPlaceSubline place={place} cat={undefined} tourTimes={undefined} isTourPlace={false} timeFormat="24h" />
    );
    const description = screen.getByText('Old town walk').closest('.collab-note-md');
    expect(description?.className.split(' ')).toEqual(expect.arrayContaining(['text-content-faint', 'trek-fade-end']));
  });
});
