// FE-ATLAS2-VIEWB-060 to FE-ATLAS2-VIEWB-065: the statistics tab of the Atlas hub.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { buildAtlasData } from '../../../tests/helpers/atlas';
import { viewState } from '../../../tests/helpers/atlasGlobeViews';
import AtlasGlobeOverview from './AtlasGlobeOverview';
import type { AtlasGlobeState } from './useAtlasGlobe';

function TripProbe() {
  const { id } = useParams();
  return <div>trip page {id}</div>;
}

function mount(s: AtlasGlobeState) {
  return render(
    <MemoryRouter initialEntries={['/atlas']}>
      <Routes>
        <Route path="/atlas" element={<AtlasGlobeOverview s={s} />} />
        <Route path="/trips/:id" element={<TripProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

const totals = { countries: 39, continents: 3, regions: 14, trips: 5, firstYear: 2020, perYear: new Map() };

describe('AtlasGlobeOverview', () => {
  it('FE-ATLAS2-VIEWB-060: the headline gives the countries and their share of the world, with the planned ones', () => {
    const data = buildAtlasData({
      stats: {
        totalTrips: 3,
        totalPlaces: 10,
        totalCountries: 39,
        totalDays: 14,
        totalCities: 3,
        totalCountriesPlanned: 2,
        totalCountriesIdea: 1,
      },
    });
    mount(viewState({ data, totals }));
    expect(screen.getByText('39')).toBeInTheDocument();
    expect(screen.getByText('atlas.countries[count=39]')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.worldShare[share=20]')).toBeInTheDocument();
    expect(screen.getByText(/\+3/)).toHaveTextContent('+3 atlas.planned');
  });

  it('FE-ATLAS2-VIEWB-061: with nothing planned and no data the headline leaves the planned count out', () => {
    mount(viewState({ data: null, totals: { ...totals, countries: 0 } }));
    expect(screen.getByText('atlas.globe.worldShare[share=0]')).toBeInTheDocument();
    expect(screen.queryByText(/atlas\.planned/)).not.toBeInTheDocument();
    // The figures still show, all zero.
    expect(screen.getByText('atlas.trips[count=0]')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-062: the continents chart scales bars to the largest and leaves Antarctica out until visited', () => {
    const data = buildAtlasData({ continents: { Europe: 4, Asia: 2 } });
    const { container } = mount(viewState({ data, totals }));
    expect(screen.getByText('3 / 6')).toBeInTheDocument();
    expect(screen.queryByText('atlas.antarctica')).not.toBeInTheDocument();
    const europe = screen.getByTitle('atlas.europe').parentElement as HTMLElement;
    expect(europe).toHaveTextContent('4');
    const bars = container.querySelectorAll<HTMLElement>('.rounded-t-\\[6px\\]');
    expect(bars).toHaveLength(6);
    expect(bars[0].style.height).toBe('100%');
    expect(bars[0].className).toContain('bg-accent');
    expect(bars[1].style.height).toBe('50%');
    expect(bars[2].style.height).toBe('8%');
    expect(bars[2].className).toContain('bg-surface-tertiary');
  });

  it('FE-ATLAS2-VIEWB-063: a visited Antarctica joins the chart', () => {
    const data = buildAtlasData({ continents: { Antarctica: 1 } });
    mount(viewState({ data, totals }));
    expect(screen.getByTitle('atlas.antarctica')).toBeInTheDocument();
    expect(screen.getByText('3 / 7')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-064: with Dawarich on, its entry opens the recorded countries', () => {
    const openDawarich = vi.fn();
    mount(viewState({ data: buildAtlasData(), totals, dawarichEnabled: true, openDawarich }));
    fireEvent.click(screen.getByRole('button', { name: /atlas.globe.dawarichCountries/ }));
    expect(openDawarich).toHaveBeenCalledWith('countries');
  });

  it('FE-ATLAS2-VIEWB-065: the next trip counts down and opens the trip', () => {
    // The server sends the days left beside the trip, which the shared type does not list.
    const nextTrip = { id: 42, title: 'Lisbon', daysUntil: 9 };
    const data = buildAtlasData({ nextTrip });
    mount(viewState({ data, totals }));
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('atlas.daysLeft')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Lisbon/ }));
    expect(screen.getByText('trip page 42')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-066: a next trip without a countdown shows only its title, and no Dawarich entry when off', () => {
    const data = buildAtlasData({ nextTrip: { id: 5, title: 'Rome', countryCode: 'IT' } });
    mount(viewState({ data, totals }));
    expect(screen.getByText('Rome')).toBeInTheDocument();
    expect(screen.queryByText('atlas.daysLeft')).not.toBeInTheDocument();
    expect(screen.queryByText('atlas.globe.dawarichCountries')).not.toBeInTheDocument();
  });
});
