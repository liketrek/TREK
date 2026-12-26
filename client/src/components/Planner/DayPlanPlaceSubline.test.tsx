import { cleanup } from '@testing-library/react';
import type { TourListItem } from '@trek/shared';
import { describe, expect, it } from 'vitest';
import { buildPlace } from '../../../tests/helpers/factories';
import { render, screen } from '../../../tests/helpers/render';
import { useTripStore } from '../../store/tripStore';
import { tourPlannedTimes } from '../Tours/tourPresentation';
import { DayPlanPlaceSubline, DayPlanStopNote } from './DayPlanPlaceSubline';

describe('DayPlanPlaceSubline', () => {
  it('a regular stop keeps its description faint and fades its end', () => {
    const place = buildPlace({ description: 'Old town walk', place_time: null });
    render(
      <DayPlanPlaceSubline place={place} cat={undefined} tourTimes={undefined} isTourPlace={false} timeFormat="24h" />
    );
    const description = screen.getByText('Old town walk').closest('.collab-note-md');
    expect(description?.className.split(' ')).toEqual(expect.arrayContaining(['text-content-faint', 'trek-fade-end']));
  });

  describe('which way a tour of the day runs', () => {
    const out = Array.from({ length: 30 }, (_, i) => [47 + i / 1000, 11]);
    const around = [...out, ...out.map(([lat]) => [lat, 11.01]).reverse(), [47, 11]];
    const row = (line: number[][], extra: Partial<TourListItem> = {}) => {
      const place = buildPlace({ id: 7, route_geometry: JSON.stringify(line) } as never);
      useTripStore.setState({ places: [place] });
      const tour = { place_id: 7, tour_type: 'hike', name: 'Ridge', distance: 6000, ...extra } as TourListItem;
      render(
        <DayPlanPlaceSubline
          place={place}
          cat={undefined}
          tourTimes={{ ...tourPlannedTimes(tour), tour }}
          isTourPlace
          timeFormat="24h"
        />
      );
      return screen.queryByTestId('plan-tour-shape')?.textContent;
    };

    it('says out and back, or loop', () => {
      expect(row([...out, ...[...out].reverse().slice(1)])).toBe('Out and back');
      cleanup();
      expect(row(around)).toBe('Loop');
    });

    it('says nothing for a tour ending elsewhere or one walked in stages', () => {
      expect(row(out)).toBeUndefined();
      cleanup();
      expect(row(around, { stage_count: 3 })).toBeUndefined();
    });
  });
});

describe('DayPlanStopNote', () => {
  it('reads markdown as text on one line, past a line break (#3521)', () => {
    render(<DayPlanStopNote text={'Gate B\nUse the **side entrance**'} />);
    const words = screen.getByText('side entrance');
    expect(words.tagName).toBe('STRONG');
    expect(words.closest('.truncate')?.querySelector('br')).toBeNull();
  });
});
