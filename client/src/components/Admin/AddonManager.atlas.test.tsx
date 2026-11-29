import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../tests/helpers/msw/server';
import { render, screen, waitFor } from '../../../tests/helpers/render';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { useAddonStore } from '../../store/addonStore';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { ToastContainer } from '../shared/Toast';
import AddonManager from './AddonManager';

// FE-ATLAS2-REST-040 to 042: the Atlas ranking row under the Atlas addon on the desktop admin page.

const RANKING = 'Ranking and profiles';

function atlasAddon(enabled: boolean) {
  return { id: 'atlas', name: 'Atlas', description: 'World map', icon: 'Globe', type: 'global', enabled };
}

function isOn(toggle: HTMLElement): boolean {
  return toggle.getAttribute('aria-pressed') === 'true';
}

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  });
});

beforeEach(() => {
  resetAllStores();
  seedStore(useSettingsStore, { settings: { dark_mode: false } });
  useAuthStore.setState({ atlasCompareEnabled: true });
  vi.spyOn(useAddonStore.getState(), 'loadAddons').mockResolvedValue(undefined);
  server.use(
    http.get('/api/admin/tours-wanderer', () => HttpResponse.json({ enabled: false })),
    http.get('/api/admin/tours-hiking-map', () => HttpResponse.json({ enabled: false })),
    http.get('/api/admin/tours-cycle-map', () => HttpResponse.json({ enabled: false })),
    http.get('/api/admin/tours-ski-routing', () => HttpResponse.json({ enabled: false }))
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AddonManager: Atlas ranking', () => {
  it('FE-ATLAS2-REST-040: an enabled Atlas shows the ranking row, on as the app config says', async () => {
    server.use(http.get('/api/admin/addons', () => HttpResponse.json({ addons: [atlasAddon(true)] })));
    render(<AddonManager />);
    const toggle = await screen.findByRole('button', { name: RANKING });
    expect(isOn(toggle)).toBe(true);
    expect(screen.getByText(RANKING)).toHaveAttribute('title', expect.stringContaining('Atlas ranking'));
  });

  it('FE-ATLAS2-REST-041: the row stays away while Atlas itself is off', async () => {
    server.use(http.get('/api/admin/addons', () => HttpResponse.json({ addons: [atlasAddon(false)] })));
    render(<AddonManager />);
    await screen.findByRole('button', { name: 'Atlas' });
    expect(screen.queryByRole('button', { name: RANKING })).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-REST-042: flipping the row saves atlas_compare_enabled and shows it off', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      http.get('/api/admin/addons', () => HttpResponse.json({ addons: [atlasAddon(true)] })),
      http.put('/api/auth/app-settings', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ success: true });
      })
    );
    render(
      <>
        <ToastContainer />
        <AddonManager />
      </>
    );
    await user.click(await screen.findByRole('button', { name: RANKING }));
    await screen.findByText('Addon updated');
    expect(bodies).toEqual([{ atlas_compare_enabled: false }]);
    await waitFor(() => expect(isOn(screen.getByRole('button', { name: RANKING }))).toBe(false));
    expect(useAuthStore.getState().atlasCompareEnabled).toBe(false);
  });
});
