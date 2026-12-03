import { Coffee, MapPin } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPlace } from '../../../../../tests/helpers/factories';
import { act, fireEvent, render, screen, within } from '../../../../../tests/helpers/render';
import { useTripStore } from '../../../../store/tripStore';
import MMapExplore from './MMapExplore';
import MMapPlaceFilters from './MMapPlaceFilters';

const { setNames } = vi.hoisted(() => ({ setNames: vi.fn() }));
vi.mock('../../../../components/Map/usePlaceNameLayout', () => ({
  usePlaceNamesToggle: () => ({ on: false, setOn: setNames }),
}));
vi.mock('../../../../hooks/useTripVisitedIds', () => ({ useTripVisitedIds: () => new Set() }));

afterEach(() => {
  act(() => useTripStore.getState().resetPlacesFilters());
  vi.clearAllMocks();
});

describe('mobile trip map controls', () => {
  it('offers named built-in and plugin categories in one search picker', () => {
    const toggle = vi.fn();
    const poi = {
      categories: {
        core: [{ key: 'cafe', label: 'Cafés', Icon: Coffee, color: '#b45309' }],
        plugin: [{ key: 'plugin:parks/bench', label: 'Park benches', Icon: MapPin, color: '#15803d' }],
      },
      active: new Set<string>(),
      pois: [],
      loadingKeys: new Set<string>(),
      errorKeys: new Set<string>(),
      moved: false,
      searchArea: vi.fn(),
      onViewportChange: vi.fn(),
      toggle,
    };
    render(<MMapExplore poi={poi} />);

    fireEvent.click(screen.getByRole('button', { name: 'Search this area' }));
    const choices = within(screen.getByRole('dialog', { name: 'Search this area' }));
    expect(choices.getByRole('button', { name: 'Cafés' })).toBeVisible();
    fireEvent.click(choices.getByRole('button', { name: 'Park benches' }));
    expect(toggle).toHaveBeenCalledWith('plugin:parks/bench');
  });

  it('resets the trip filter shared with the places list from the map', () => {
    const store = useTripStore.getState();
    store.setPlacesFilter('unplanned');
    store.setPlacesCategoryFilter(new Set(['23']));
    store.setPlacesRatingFilter(4);
    render(<MMapPlaceFilters tripId={3} categories={[]} places={[buildPlace()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Filters' }));
    fireEvent.click(sheet.getByRole('switch', { name: 'Show place names' }));
    expect(setNames).toHaveBeenCalledWith(true);
    fireEvent.click(sheet.getByRole('button', { name: 'Clear filters' }));

    const current = useTripStore.getState();
    expect(current.placesFilter).toBe('all');
    expect(current.placesCategoryFilter.size).toBe(0);
    expect(current.placesRatingFilter).toBe('all');
  });
});
