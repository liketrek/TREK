import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminApi, authApi } from '../../../api/client';
import { cycleMapAdminApi, hikingMapAdminApi, skiRoutingAdminApi } from '../../../api/tourBaseMaps';
import { wandererAdminApi } from '../../../api/wanderer';
import { useAddonStore } from '../../../store/addonStore';
import { useAuthStore } from '../../../store/authStore';
import { useAddonManager } from './useAddonManager';

// FE-ATLAS2-REST-030 to 032: the Atlas ranking switch the admin flips under the Atlas addon.

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('../../shared/Toast', () => ({ useToast: () => toast }));
vi.mock('../../../i18n', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

let loadAddons: ReturnType<typeof vi.fn<() => Promise<void>>>;

beforeEach(() => {
  toast.success.mockReset();
  toast.error.mockReset();
  loadAddons = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  useAddonStore.setState({ loadAddons });
  useAuthStore.setState({ atlasCompareEnabled: true });
  vi.spyOn(adminApi, 'addons').mockResolvedValue({ addons: [] });
  vi.spyOn(wandererAdminApi, 'get').mockResolvedValue({ enabled: false });
  vi.spyOn(hikingMapAdminApi, 'get').mockResolvedValue({ enabled: false });
  vi.spyOn(cycleMapAdminApi, 'get').mockResolvedValue({ enabled: false });
  vi.spyOn(skiRoutingAdminApi, 'get').mockResolvedValue({ enabled: false });
});
afterEach(() => vi.restoreAllMocks());

async function loaded() {
  const hook = renderHook(() => useAddonManager());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('useAddonManager: Atlas ranking switch', () => {
  it('FE-ATLAS2-REST-030: reads the switch from the app config the auth store holds', async () => {
    useAuthStore.setState({ atlasCompareEnabled: false });
    const { result } = await loaded();
    expect(result.current.atlasCompare).toBe(false);
    act(() => {
      useAuthStore.setState({ atlasCompareEnabled: true });
    });
    expect(result.current.atlasCompare).toBe(true);
  });

  it('FE-ATLAS2-REST-031: a flip turns it off at once, saves the app setting, refreshes the addons and toasts', async () => {
    const save = vi.spyOn(authApi, 'updateAppSettings').mockResolvedValue({});
    const { result } = await loaded();
    await act(() => result.current.toggleAtlasCompare());
    expect(save).toHaveBeenCalledWith({ atlas_compare_enabled: false });
    expect(useAuthStore.getState().atlasCompareEnabled).toBe(false);
    expect(result.current.atlasCompare).toBe(false);
    expect(loadAddons).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('admin.addons.toast.updated');

    // And on again from off.
    await act(() => result.current.toggleAtlasCompare());
    expect(save).toHaveBeenLastCalledWith({ atlas_compare_enabled: true });
    expect(useAuthStore.getState().atlasCompareEnabled).toBe(true);
  });

  it('FE-ATLAS2-REST-032: a failed save puts the switch back and says so, without refreshing', async () => {
    vi.spyOn(authApi, 'updateAppSettings').mockRejectedValue(new Error('down'));
    const { result } = await loaded();
    await act(() => result.current.toggleAtlasCompare());
    expect(useAuthStore.getState().atlasCompareEnabled).toBe(true);
    expect(result.current.atlasCompare).toBe(true);
    expect(toast.error).toHaveBeenCalledWith('admin.addons.toast.error');
    expect(toast.success).not.toHaveBeenCalled();
    expect(loadAddons).not.toHaveBeenCalled();
  });
});
