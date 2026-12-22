// FE-ATLAS2-REST-060 to 065: the map tabs kept alive once opened, and the other tabs' code loaded ahead.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import { buildTrip, buildUser } from '../../../tests/helpers/factories';
import { makeActions } from '../../../tests/helpers/plannerActions';
import { resetAllStores, seedInstanceAddons, seedStore } from '../../../tests/helpers/store';
import { airtrailApi, authApi, healthApi, tripsApi } from '../../api/client';
import { warmPackingBags } from '../../components/Packing/usePackingBags';
import { TranslationProvider } from '../../i18n/TranslationContext';
import { useAddonStore } from '../../store/addonStore';
import { useAuthStore } from '../../store/authStore';
import { useBackgroundTasksStore } from '../../store/backgroundTasksStore';
import { usePluginStore } from '../../store/pluginStore';
import { type TripStoreState, useTripStore } from '../../store/tripStore';
import { TAB_PANEL_LOADS } from './tabPanelPreload';
import { useTripPlanner } from './useTripPlanner';

const searchParams = new URLSearchParams();

vi.mock('react-router', () => ({
  useParams: () => ({ id: '42' }),
  useNavigate: () => vi.fn(),
  useSearchParams: () => [searchParams, vi.fn()],
}));

vi.mock('./tabPanelPreload', () => ({
  TAB_PANEL_LOADS: [vi.fn(async () => ({})), vi.fn(async () => Promise.reject(new Error('chunk gone')))],
}));

vi.mock('../../components/Packing/usePackingBags', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../components/Packing/usePackingBags')>();
  return { ...real, warmPackingBags: vi.fn(async () => {}) };
});

vi.mock('../../hooks/useTripWebSocket', () => ({ useTripWebSocket: vi.fn() }));

vi.mock('../../hooks/useRouteCalculation', () => ({
  useRouteCalculation: () => ({
    route: null,
    routeSegments: [],
    routeLegs: [],
    routeVias: [],
    routeInfo: null,
    setRoute: vi.fn(),
    setRouteInfo: vi.fn(),
    updateRouteForDay: vi.fn(async () => {}),
  }),
}));

vi.mock('../../hooks/useAirtrailConnection', () => ({
  useAirtrailConnection: () => ({ airtrailEnabled: false, connected: false, available: false, loading: false }),
}));

vi.mock('../../repo/accommodationRepo', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../repo/accommodationRepo')>();
  return { accommodationRepo: { ...real.accommodationRepo, list: vi.fn(async () => ({ accommodations: [] })) } };
});

vi.mock('../../services/photoService', () => ({
  getCached: vi.fn(() => undefined),
  fetchPhoto: vi.fn(),
}));

function wrapper({ children }: { children: ReactNode }) {
  return <TranslationProvider>{children}</TranslationProvider>;
}

const loads = () => TAB_PANEL_LOADS as unknown as Array<ReturnType<typeof vi.fn>>;

async function mounted() {
  const view = renderHook(() => useTripPlanner(), { wrapper });
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetAllStores();
  usePluginStore.setState({ plugins: [], loaded: true });
  useBackgroundTasksStore.setState({ tasks: [] });
  seedStore(useAuthStore, { user: buildUser({ id: 1 }), isAuthenticated: true, placesPhotosEnabled: false });
  useTripStore.setState({
    trip: buildTrip({ id: 42, title: 'Kyoto' }),
    isLoading: false,
    days: [],
    places: [],
    assignments: {},
    reservations: [],
    ...(makeActions() as unknown as Partial<TripStoreState>),
  } as Partial<TripStoreState>);

  seedInstanceAddons(['collab']);
  vi.spyOn(authApi, 'getAppConfig').mockResolvedValue({});
  vi.spyOn(healthApi, 'features').mockResolvedValue({ bookingImport: false, aiParsing: false });
  vi.spyOn(tripsApi, 'getMembers').mockResolvedValue({ owner: null, members: [] });
  vi.spyOn(airtrailApi, 'sync').mockResolvedValue({ changed: 0 });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useTripPlanner: map tabs kept once opened', () => {
  it('FE-ATLAS2-REST-060: a trip opening on the plan keeps the plan map from the start', async () => {
    const { result } = await mounted();
    expect(result.current.planMapKept).toBe(true);
    expect(result.current.tourMapKept).toBe(false);
    expect(result.current.tourStageClass).toBe('invisible absolute inset-0');
  });

  it('FE-ATLAS2-REST-061: opening the tour planner keeps its map too; another tab keeps both and shows neither stage', async () => {
    const { result } = await mounted();
    act(() => result.current.handleTabChange('tour-planner'));
    expect(result.current.tourMapKept).toBe(true);
    expect(result.current.tourStageClass).toBe('absolute inset-0');
    act(() => result.current.handleTabChange('collab'));
    expect(result.current.planMapKept).toBe(true);
    expect(result.current.tourMapKept).toBe(true);
    expect(result.current.tourStageClass).toBe('invisible absolute inset-0');
  });

  it('FE-ATLAS2-REST-062: going back to a kept map tab keeps it kept', async () => {
    const { result } = await mounted();
    act(() => result.current.handleTabChange('plan'));
    expect(result.current.planMapKept).toBe(true);
  });

  it('FE-ATLAS2-REST-063: a trip reopened on a list tab keeps no map until a map tab is opened', async () => {
    sessionStorage.setItem('trip-tab-42', 'collab');
    const { result } = await mounted();
    expect(result.current.planMapKept).toBe(false);
    expect(result.current.tourMapKept).toBe(false);
    act(() => result.current.handleTabChange('plan'));
    expect(result.current.planMapKept).toBe(true);
  });
});

describe('useTripPlanner: the other tabs loaded ahead', () => {
  it('FE-ATLAS2-REST-064: after the trip sits open every tab panel loads, a failed load is no error, and the bags are read ahead', async () => {
    useAddonStore.setState({ bagTracking: true });
    await mounted();
    expect(loads()[0]).not.toHaveBeenCalled();
    await waitFor(() => expect(loads()[0]).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(loads()[1]).toHaveBeenCalledTimes(1);
    expect(warmPackingBags).toHaveBeenCalledWith(42);
  });

  it('FE-ATLAS2-REST-065: without bag tracking no bags are read ahead, and leaving the trip early cancels the loads', async () => {
    const first = await mounted();
    await waitFor(() => expect(loads()[0]).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(warmPackingBags).not.toHaveBeenCalled();
    first.unmount();

    // Left before the trip sat open long enough: the loads never start.
    const second = await mounted();
    second.unmount();
    await new Promise((r) => setTimeout(r, 2300));
    expect(loads()[0]).toHaveBeenCalledTimes(1);
  });
});
