import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { buildAtlasData } from '../../../../../tests/helpers/atlas';
import { buildGlobeState } from '../../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen } from '../../../../../tests/helpers/render';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MHubOverview from './MHubOverview';

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

function show(s: AtlasGlobeState) {
  return render(
    <>
      <MHubOverview s={s} />
      <Where />
    </>
  );
}

const barOf = (key: string) =>
  (screen.getByText(key).parentElement as HTMLElement).querySelector('.h-full') as HTMLElement;

describe('MHubOverview', () => {
  it('FE-ATLAS2-MOBILE-020: the headline is the country count with the share of the world and the planned ones', () => {
    const s = buildGlobeState({
      totals: { countries: 39, continents: 2, regions: 5 },
      data: buildAtlasData({
        stats: {
          totalTrips: 3,
          totalPlaces: 10,
          totalCountries: 39,
          totalDays: 14,
          totalCities: 3,
          totalCountriesPlanned: 2,
          totalCountriesIdea: 1,
        },
      }),
    });
    show(s);
    expect(screen.getByText('39')).toBeInTheDocument();
    expect(screen.getByText('atlas.countries:39')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.worldShare:20')).toBeInTheDocument();
    expect(screen.getByText('+3 atlas.planned')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-021: nothing planned leaves the planned figure out', () => {
    show(buildGlobeState());
    expect(screen.queryByText(/atlas\.planned/)).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-022: the next trip shows its countdown and opens the trip', () => {
    // The server sends the countdown beside the trip; the shared type does not name it.
    const nextTrip = { id: 9, title: 'Lisbon', daysUntil: 12 };
    const s = buildGlobeState({ data: buildAtlasData({ nextTrip }) });
    show(s);
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('atlas.daysLeft')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Lisbon/ }));
    expect(screen.getByTestId('where').textContent).toBe('/trips/9');
  });

  it('FE-ATLAS2-MOBILE-023: a next trip without a countdown shows only its title', () => {
    show(buildGlobeState({ data: buildAtlasData({ nextTrip: { id: 9, title: 'Lisbon' } }) }));
    expect(screen.getByText('Lisbon')).toBeInTheDocument();
    expect(screen.queryByText('atlas.daysLeft')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-024: continents are bars scaled to the largest, the empty ones at zero, Antarctica hidden', () => {
    const s = buildGlobeState({
      totals: { countries: 6, continents: 2, regions: 0 },
      data: buildAtlasData({ continents: { Europe: 4, Asia: 2 } }),
    });
    show(s);
    expect(screen.getByText('2 / 6')).toBeInTheDocument();
    expect(barOf('atlas.europe').style.width).toBe('100%');
    expect(barOf('atlas.asia').style.width).toBe('50%');
    expect(barOf('atlas.africa').style.width).toBe('0%');
    expect(screen.queryByText('atlas.antarctica')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-025: a country in Antarctica adds its row, and a small share keeps a visible bar', () => {
    const s = buildGlobeState({
      totals: { countries: 6, continents: 2, regions: 0 },
      data: buildAtlasData({ continents: { Europe: 50, Antarctica: 1 } }),
    });
    show(s);
    expect(screen.getByText('2 / 7')).toBeInTheDocument();
    expect(barOf('atlas.antarctica').style.width).toBe('6%');
  });

  it('FE-ATLAS2-MOBILE-026: with Dawarich on, its entry opens the countries question', () => {
    const s = buildGlobeState({ dawarichEnabled: true });
    show(s);
    fireEvent.click(screen.getByRole('button', { name: /atlas\.globe\.dawarichCountries/ }));
    expect(s.openDawarich).toHaveBeenCalledWith('countries');
  });

  it('FE-ATLAS2-MOBILE-027: without Dawarich there is no entry, and the rows pair the labels and figures', () => {
    show(buildGlobeState({ totals: { countries: 1, continents: 1, regions: 5 } }));
    expect(screen.queryByText('atlas.globe.dawarichCountries')).toBeNull();
    const regions = screen.getByText('atlas.regions:5');
    expect(regions.tagName).toBe('DT');
    expect(regions.nextElementSibling?.tagName).toBe('DD');
    expect(regions.nextElementSibling).toHaveTextContent('5');
    expect(screen.getByText('atlas.trips:3')).toBeInTheDocument();
    expect(screen.getByText('atlas.days:14')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-028: without data every continent is empty and nothing breaks', () => {
    show(buildGlobeState({ data: null, totals: { countries: 0, continents: 0, regions: 0 } }));
    expect(screen.getByText('0 / 6')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.worldShare:0')).toBeInTheDocument();
    expect(barOf('atlas.europe').style.width).toBe('0%');
  });
});
