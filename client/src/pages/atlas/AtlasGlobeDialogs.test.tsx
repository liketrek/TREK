// FE-ATLAS2-VIEWB-090 to FE-ATLAS2-VIEWB-104: the globe's country dialogs and its layers dialog.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAtlasData } from '../../../tests/helpers/atlas';
import { viewState } from '../../../tests/helpers/atlasGlobeViews';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import { GlobeCountryDialogs, GlobeLayersDialog } from './AtlasGlobeDialogs';

interface ActionProps {
  setConfirmAction: (v: unknown) => void;
  bucketList: unknown;
  visitedRegions: unknown;
}

const actionProps: { last: ActionProps | null } = { last: null };
const placesProps: { last: { detail: unknown; onOpenTrip: (id: number) => void } | null } = { last: null };

vi.mock('./AtlasCountryActionDialog', () => ({
  default: (props: ActionProps) => {
    actionProps.last = props;
    return <div>action-dialog</div>;
  },
}));

vi.mock('../../components/Atlas/AtlasCountryPlaces', () => ({
  default: (props: { detail: unknown; onOpenTrip: (id: number) => void }) => {
    placesProps.last = props;
    return <div>country-places</div>;
  },
}));

beforeEach(() => {
  actionProps.last = null;
  placesProps.last = null;
});

function detailOf(data: Record<string, unknown> | null) {
  return { a2: 'FR', data };
}

describe('GlobeCountryDialogs', () => {
  it('FE-ATLAS2-VIEWB-090: without a detail only the action dialog is there, wired to the globe state', () => {
    const bucket = [{ id: 1 }];
    const regions = { FR: [] };
    render(<GlobeCountryDialogs s={viewState({ bucket, regions })} onOpenTrip={vi.fn()} />);
    expect(screen.getByText('action-dialog')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(actionProps.last?.bucketList).toBe(bucket);
    expect(actionProps.last?.visitedRegions).toBe(regions);
  });

  it('FE-ATLAS2-VIEWB-091: clearing the confirm step closes the dialogs, a new step or an updater does not', () => {
    const setConfirmAction = vi.fn();
    const closeDialogs = vi.fn();
    render(<GlobeCountryDialogs s={viewState({ setConfirmAction, closeDialogs })} onOpenTrip={vi.fn()} />);
    const set = actionProps.last?.setConfirmAction;
    if (!set) throw new Error('no setter');
    set({ type: 'mark', code: 'FR' });
    expect(setConfirmAction).toHaveBeenLastCalledWith({ type: 'mark', code: 'FR' });
    expect(closeDialogs).not.toHaveBeenCalled();
    const updater = () => null;
    set(updater);
    expect(setConfirmAction).toHaveBeenLastCalledWith(updater);
    expect(closeDialogs).not.toHaveBeenCalled();
    set(null);
    expect(setConfirmAction).toHaveBeenLastCalledWith(null);
    expect(closeDialogs).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWB-092: the detail names the country with its trip and place counts', () => {
    const data = buildAtlasData();
    render(
      <GlobeCountryDialogs
        s={viewState({ data, detail: detailOf({ places: [], trips: [], manually_marked: false }) })}
        onOpenTrip={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { name: 'name-FR' })).toBeInTheDocument();
    expect(screen.getByText('2 atlas.trips[count=2], 5 atlas.places[count=5]')).toBeInTheDocument();
    expect(screen.getByText('country-places')).toBeInTheDocument();
    // A visited country is not marked as planned, and a country from trips cannot be unmarked.
    expect(screen.queryByText('atlas.planned')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'atlas.unmark' })).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-093: a country not in the data has no counts in its header', () => {
    render(
      <GlobeCountryDialogs
        s={viewState({ data: null, detail: { a2: 'JP', data: { places: [], trips: [] } } })}
        onOpenTrip={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { name: 'name-JP' })).toBeInTheDocument();
    expect(screen.queryByText(/atlas\.trips/)).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-094: a planned country carries the planned pill', () => {
    const data = buildAtlasData({
      countries: [{ code: 'FR', tripCount: 1, placeCount: 0, firstVisit: null, lastVisit: null, status: 'planned' }],
    });
    render(
      <GlobeCountryDialogs s={viewState({ data, detail: detailOf({ places: [], trips: [] }) })} onOpenTrip={vi.fn()} />
    );
    expect(screen.getByText('atlas.planned')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-095: trips without a place in the country get a chip that opens the trip', () => {
    const onOpenTrip = vi.fn();
    const detail = detailOf({
      places: [{ id: 1, trip_id: 10 }],
      trips: [
        { id: 10, title: 'Placed trip' },
        { id: 11, title: 'Flight only' },
      ],
    });
    render(<GlobeCountryDialogs s={viewState({ detail })} onOpenTrip={onOpenTrip} />);
    expect(screen.queryByRole('button', { name: /Placed trip/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Flight only/ }));
    expect(onOpenTrip).toHaveBeenCalledWith(11);
    expect(placesProps.last?.onOpenTrip).toBe(onOpenTrip);
  });

  it('FE-ATLAS2-VIEWB-096: the region progress shows the share visited', () => {
    render(
      <GlobeCountryDialogs
        s={viewState({ detail: detailOf({ places: [], trips: [] }), progress: { visited: 3, total: 12 } })}
        onOpenTrip={vi.fn()}
      />
    );
    expect(screen.getByText('atlas.regions')).toBeInTheDocument();
    expect(screen.getByText('3 / 12')).toBeInTheDocument();
    const fill = document.querySelector<HTMLElement>('.duration-700');
    expect(fill?.style.width).toBe('25%');
  });

  it('FE-ATLAS2-VIEWB-097: a country without regions shows no progress', () => {
    render(
      <GlobeCountryDialogs
        s={viewState({ detail: detailOf({ places: [], trips: [] }), progress: { visited: 0, total: 0 } })}
        onOpenTrip={vi.fn()}
      />
    );
    expect(screen.queryByText('atlas.regions')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-098: while the detail loads it spins instead of listing places', () => {
    render(<GlobeCountryDialogs s={viewState({ detail: detailOf(null) })} onOpenTrip={vi.fn()} />);
    expect(screen.queryByText('country-places')).not.toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).not.toBeNull();
  });

  it('FE-ATLAS2-VIEWB-099: a hand-marked country can be unmarked, and close closes', () => {
    const askUnmarkDetail = vi.fn();
    const closeDialogs = vi.fn();
    render(
      <GlobeCountryDialogs
        s={viewState({
          detail: detailOf({ places: [], trips: [], manually_marked: true }),
          askUnmarkDetail,
          closeDialogs,
        })}
        onOpenTrip={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'atlas.unmark' }));
    expect(askUnmarkDetail).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(closeDialogs).toHaveBeenCalledTimes(1);
  });
});

describe('GlobeLayersDialog', () => {
  it('FE-ATLAS2-VIEWB-100: the planned switch flips the planned countries', () => {
    const setShowPlanned = vi.fn();
    render(<GlobeLayersDialog s={viewState({ showPlanned: true, setShowPlanned })} onClose={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'atlas.globe.layers' })).toBeInTheDocument();
    const sw = screen.getByRole('button', { name: 'atlas.showPlanned' });
    expect(sw).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(sw);
    expect(setShowPlanned).toHaveBeenCalledWith(false);
    // No flights, no flights switch.
    expect(screen.queryByRole('button', { name: 'atlas.globe.flights' })).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-105: the regions switch turns the regions view on and off', () => {
    const setRegionView = vi.fn();
    render(<GlobeLayersDialog s={viewState({ regionView: true, setRegionView })} onClose={vi.fn()} />);
    const sw = screen.getByRole('button', { name: 'atlas.regionView' });
    expect(sw).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(sw);
    expect(setRegionView).toHaveBeenCalledWith(false);
  });

  it('FE-ATLAS2-VIEWB-101: with flights there is a flights switch', () => {
    const setShowFlights = vi.fn();
    render(
      <GlobeLayersDialog
        s={viewState({ flights: { routes: [{ id: 1 }] }, showFlights: false, setShowFlights })}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.flights' }));
    expect(setShowFlights).toHaveBeenCalledWith(true);
  });

  it('FE-ATLAS2-VIEWB-102: an empty flight list shows no flights switch', () => {
    render(<GlobeLayersDialog s={viewState({ flights: { routes: [] } })} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'atlas.globe.flights' })).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-103: each plugin layer gets a switch, on unless hidden, falling back to its id', () => {
    const togglePluginLayer = vi.fn();
    render(
      <GlobeLayersDialog
        s={viewState({
          pluginLayers: [
            { pluginId: 'p', id: 'rain', name: 'Rain radar' },
            { pluginId: 'p', id: 'snow', name: '' },
          ],
          hiddenPluginLayers: new Set(['p:snow']),
          togglePluginLayer,
        })}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'Rain radar' })).toHaveAttribute('aria-pressed', 'true');
    const snow = screen.getByRole('button', { name: 'snow' });
    expect(snow).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(snow);
    expect(togglePluginLayer).toHaveBeenCalledWith('p:snow');
  });

  it('FE-ATLAS2-VIEWB-104: the colour modes switch the globe paint, the current one is lit, close closes', () => {
    const setColorMode = vi.fn();
    const onClose = vi.fn();
    render(<GlobeLayersDialog s={viewState({ colorMode: 'status', setColorMode })} onClose={onClose} />);
    expect(screen.getByRole('button', { name: 'atlas.globe.colorStatus' }).className).toContain('bg-surface-card');
    expect(screen.getByRole('button', { name: 'atlas.globe.colorYear' }).className).not.toContain('bg-surface-card');
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.colorYear' }));
    expect(setColorMode).toHaveBeenCalledWith('year');
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.colorCountry' }));
    expect(setColorMode).toHaveBeenCalledWith('country');
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
