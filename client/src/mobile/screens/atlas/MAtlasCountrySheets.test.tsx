import { useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { buildAtlasData } from '../../../../tests/helpers/atlas';
import { buildGlobeState } from '../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen, within } from '../../../../tests/helpers/render';
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe';
import MAtlasCountrySheets from './MAtlasCountrySheets';

type PopupAtlas = Record<string, unknown> & { setConfirmAction: (v: unknown) => void };

// The popup has its own test; here what matters is what it is handed.
const popup = vi.hoisted(() => ({ atlas: null as PopupAtlas | null }));
vi.mock('./MAtlasCountryPopup', () => ({
  default: ({ atlas }: { atlas: PopupAtlas }) => {
    popup.atlas = atlas;
    return null;
  },
}));
vi.mock('../../../components/Atlas/AtlasCountryPlaces', () => ({
  default: ({ variant, onOpenTrip }: { variant: string; onOpenTrip: (id: number) => void }) => (
    <button type="button" onClick={() => onOpenTrip(5)}>
      places:{variant}
    </button>
  ),
}));

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

function show(s: AtlasGlobeState) {
  return render(
    <>
      <MAtlasCountrySheets s={s} />
      <Where />
    </>
  );
}

const DETAIL = {
  a2: 'FR',
  data: {
    places: [{ trip_id: 1 }],
    trips: [
      { id: 1, title: 'With places' },
      { id: 2, title: 'Without places' },
    ],
    manually_marked: true,
  },
};

describe('MAtlasCountrySheets', () => {
  it('FE-ATLAS2-MOBILE-180: the popup gets the globe state under the names it reads', () => {
    const s = buildGlobeState({ regions: { FR: [] }, bucket: [{ id: 1 }] });
    show(s);
    const atlas = popup.atlas as PopupAtlas;
    expect(atlas.t).toBe(s.t);
    expect(atlas.confirmAction).toBe(s.confirmAction);
    expect(atlas.visitedRegions).toBe(s.regions);
    expect(atlas.setVisitedRegions).toBe(s.setRegions);
    expect(atlas.bucketList).toBe(s.bucket);
    expect(atlas.setBucketList).toBe(s.setBucket);
    expect(atlas.handleDeleteBucketItem).toBe(s.handleDeleteBucketItem);
    expect(atlas.executeConfirmAction).toBe(s.executeConfirmAction);
    expect(atlas.setData).toBe(s.setData);
  });

  it('FE-ATLAS2-MOBILE-181: closing the popup also closes the dialogs, a new action or an updater does not', () => {
    const s = buildGlobeState();
    show(s);
    const atlas = popup.atlas as PopupAtlas;
    const next = { code: 'FR', name: 'France', type: 'choose' };
    atlas.setConfirmAction(next);
    expect(s.setConfirmAction).toHaveBeenLastCalledWith(next);
    const updater = () => null;
    atlas.setConfirmAction(updater);
    expect(s.setConfirmAction).toHaveBeenLastCalledWith(updater);
    expect(s.closeDialogs).not.toHaveBeenCalled();
    atlas.setConfirmAction(null);
    expect(s.setConfirmAction).toHaveBeenLastCalledWith(null);
    expect(s.closeDialogs).toHaveBeenCalledOnce();
  });

  it('FE-ATLAS2-MOBILE-182: no country open, no country sheet', () => {
    show(buildGlobeState());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-183: while the country loads it shows its name, its counts and a spinner', () => {
    const s = buildGlobeState({ detail: { a2: 'FR', data: null } });
    show(s);
    const sheet = screen.getByRole('dialog', { name: 'name-FR' });
    expect(within(sheet).getByText('name-FR')).toBeInTheDocument();
    expect(within(sheet).getByText('2 atlas.trips:2, 5 atlas.places:5')).toBeInTheDocument();
    expect(sheet.querySelector('.animate-spin')).not.toBeNull();
    // Visited, so not marked as planned; nothing marked by hand to take off.
    expect(within(sheet).queryByText('atlas.planned')).toBeNull();
    expect(within(sheet).queryByText('atlas.unmark')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-184: a planned country carries the planned mark', () => {
    const data = buildAtlasData({
      countries: [{ code: 'FR', tripCount: 1, placeCount: 0, firstVisit: null, lastVisit: null, status: 'planned' }],
    });
    show(buildGlobeState({ data, detail: { a2: 'FR', data: null } }));
    expect(screen.getByText('atlas.planned')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-185: a country the data does not list shows no counts', () => {
    show(buildGlobeState({ detail: { a2: 'JP', data: null } }));
    const sheet = screen.getByRole('dialog', { name: 'name-JP' });
    expect(within(sheet).queryByText(/atlas\.trips/)).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-186: the regions visited show as a share, none at all hide it', () => {
    const { unmount } = show(
      buildGlobeState({ detail: { a2: 'FR', data: null }, progress: { visited: 3, total: 12 } })
    );
    expect(screen.getByText('3 / 12')).toBeInTheDocument();
    expect(screen.getByText('atlas.regions')).toBeInTheDocument();
    unmount();
    show(buildGlobeState({ detail: { a2: 'FR', data: null }, progress: { visited: 0, total: 0 } }));
    expect(screen.queryByText('atlas.regions')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-187: trips without places sit as chips that open the trip, the places list opens its own', () => {
    show(buildGlobeState({ detail: DETAIL }));
    expect(screen.queryByText('With places')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Without places' }));
    expect(screen.getByTestId('where').textContent).toBe('/trips/2');
    fireEvent.click(screen.getByRole('button', { name: 'places:mobile' }));
    expect(screen.getByTestId('where').textContent).toBe('/trips/5');
  });

  it('FE-ATLAS2-MOBILE-188: a country marked by hand can have the mark taken off, the close button closes', () => {
    const s = buildGlobeState({ detail: DETAIL });
    show(s);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.unmark' }));
    expect(s.askUnmarkDetail).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(s.closeDialogs).toHaveBeenCalledOnce();
  });

  it('FE-ATLAS2-MOBILE-189: every trip with places leaves no chip row', () => {
    const detail = { a2: 'FR', data: { places: [{ trip_id: 1 }], trips: [{ id: 1, title: 'With places' }] } };
    show(buildGlobeState({ detail }));
    const sheet = screen.getByRole('dialog', { name: 'name-FR' });
    expect(within(sheet).queryByRole('button', { name: 'With places' })).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'places:mobile' })).toBeInTheDocument();
  });
});
