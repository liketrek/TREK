import { describe, expect, it, vi } from 'vitest';
import { buildGlobeState } from '../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import MAtlasLayersSheet from './MAtlasLayersSheet';

describe('MAtlasLayersSheet', () => {
  it('FE-ATLAS2-MOBILE-220: closed, the sheet renders nothing', () => {
    render(<MAtlasLayersSheet s={buildGlobeState()} open={false} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-221: without flights or plugins the planned and the regions switch stand there, and they flip', () => {
    const s = buildGlobeState({ showPlanned: true, regionView: false });
    render(<MAtlasLayersSheet s={s} open onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'atlas.globe.layers' })).toBeInTheDocument();
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(2);
    expect(switches[0]).toHaveAccessibleName('atlas.showPlanned');
    expect(switches[0]).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(switches[0] as HTMLElement);
    expect(s.setShowPlanned).toHaveBeenCalledWith(false);
    expect(switches[1]).toHaveAccessibleName('atlas.regionView');
    expect(switches[1]).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(switches[1] as HTMLElement);
    expect(s.setRegionView).toHaveBeenCalledWith(true);
  });

  it('FE-ATLAS2-MOBILE-222: flights with routes add their switch, an empty flight list does not', () => {
    const s = buildGlobeState({ flights: { routes: [{ id: 1 }] }, showFlights: false });
    const { unmount } = render(<MAtlasLayersSheet s={s} open onClose={vi.fn()} />);
    const flights = screen.getByRole('switch', { name: 'atlas.globe.flights' });
    expect(flights).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(flights);
    expect(s.setShowFlights).toHaveBeenCalledWith(true);
    unmount();
    render(<MAtlasLayersSheet s={buildGlobeState({ flights: { routes: [] } })} open onClose={vi.fn()} />);
    expect(screen.queryByRole('switch', { name: 'atlas.globe.flights' })).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-223: every plugin layer is a switch by its name or id, off when hidden', () => {
    const s = buildGlobeState({
      pluginLayers: [
        { pluginId: 'p', id: 'rain', name: 'Rain' },
        { pluginId: 'p', id: 'wind', name: '' },
      ],
      hiddenPluginLayers: new Set(['p:wind']),
    });
    render(<MAtlasLayersSheet s={s} open onClose={vi.fn()} />);
    expect(screen.getByRole('switch', { name: 'Rain' })).toHaveAttribute('aria-checked', 'true');
    const wind = screen.getByRole('switch', { name: 'wind' });
    expect(wind).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(wind);
    expect(s.togglePluginLayer).toHaveBeenCalledWith('p:wind');
  });

  it('FE-ATLAS2-MOBILE-224: the colouring is a segmented choice of country, status and year', () => {
    const s = buildGlobeState({ colorMode: 'status' });
    render(<MAtlasLayersSheet s={s} open onClose={vi.fn()} />);
    expect(screen.getByText('atlas.globe.colorBy')).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'atlas.globe.colorCountry',
      'atlas.globe.colorStatus',
      'atlas.globe.colorYear',
    ]);
    expect(screen.getByRole('tab', { name: 'atlas.globe.colorStatus' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'atlas.globe.colorYear' }));
    expect(s.setColorMode).toHaveBeenCalledWith('year');
  });

  it('FE-ATLAS2-MOBILE-225: the close button closes the sheet', () => {
    const onClose = vi.fn();
    render(<MAtlasLayersSheet s={buildGlobeState()} open onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows the years on the globe when there is a visit history', () => {
    const setTimelineOpen = vi.fn();
    const onClose = vi.fn();
    const s = buildGlobeState({ totals: { firstYear: 2020 }, timelineOpen: false, setTimelineOpen });
    render(<MAtlasLayersSheet s={s} open onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.years' }));
    expect(setTimelineOpen).toHaveBeenCalledWith(true);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
