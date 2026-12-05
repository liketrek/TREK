/**
 * The account's settings kept for a start without a connection (FE-DB-ACCOUNTSETTINGS-*).
 *
 * The row belongs to the signed-in account's own database: another account on
 * the device never reads it, the anonymous database never holds it, and logout
 * takes it with the database.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { cacheAccountSettings, cacheAccountSettingsPatch, cachedAccountSettings } from './cacheAccountSettings';
import { deleteCurrentUserDb, offlineDb, reopenAnonymous, reopenForUser } from './offlineDb';

const LIBERTY = 'https://tiles.openfreemap.org/styles/liberty';
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

afterEach(async () => {
  vi.restoreAllMocks();
  for (const user of [701, 702]) {
    await reopenForUser(user);
    await deleteCurrentUserDb();
  }
  await reopenAnonymous();
});

describe('account settings kept offline', () => {
  it('FE-DB-ACCOUNTSETTINGS-001: keeps the last answer, the next one replacing it', async () => {
    await reopenForUser(701);
    expect(await cachedAccountSettings()).toBeNull();

    await cacheAccountSettings({ map_provider: 'mapbox-gl', distance_unit: 'imperial' });
    await cacheAccountSettings({ map_provider: 'maplibre-gl', maplibre_style: LIBERTY });

    expect(await cachedAccountSettings()).toEqual({ map_provider: 'maplibre-gl', maplibre_style: LIBERTY });
    expect(await offlineDb.accountSettings.count()).toBe(1);
  });

  it('FE-DB-ACCOUNTSETTINGS-002: a saved change is laid over the kept answer', async () => {
    await reopenForUser(701);
    await cacheAccountSettings({ map_provider: 'leaflet', map_tile_url: OSM });

    await cacheAccountSettingsPatch({ map_provider: 'maplibre-gl' });

    expect(await cachedAccountSettings()).toEqual({ map_provider: 'maplibre-gl', map_tile_url: OSM });
  });

  it('FE-DB-ACCOUNTSETTINGS-003: a change saved before any answer was kept is kept on its own', async () => {
    await reopenForUser(701);

    await cacheAccountSettingsPatch({ map_provider: 'maplibre-gl' });

    expect(await cachedAccountSettings()).toEqual({ map_provider: 'maplibre-gl' });
  });

  it('FE-DB-ACCOUNTSETTINGS-004: another account on the device reads nothing of the first', async () => {
    await reopenForUser(701);
    await cacheAccountSettings({ map_provider: 'maplibre-gl' });

    await reopenForUser(702);
    expect(await cachedAccountSettings()).toBeNull();

    await reopenForUser(701);
    expect(await cachedAccountSettings()).toEqual({ map_provider: 'maplibre-gl' });
  });

  it('FE-DB-ACCOUNTSETTINGS-005: logout takes the kept settings with the database', async () => {
    await reopenForUser(701);
    await cacheAccountSettings({ map_provider: 'maplibre-gl' });

    await deleteCurrentUserDb();
    await reopenForUser(701);

    expect(await cachedAccountSettings()).toBeNull();
  });

  it('FE-DB-ACCOUNTSETTINGS-006: the anonymous database never holds account settings', async () => {
    await reopenAnonymous();

    await cacheAccountSettings({ map_provider: 'maplibre-gl' });
    await cacheAccountSettingsPatch({ map_provider: 'mapbox-gl' });

    expect(await offlineDb.accountSettings.count()).toBe(0);
    expect(await cachedAccountSettings()).toBeNull();
  });

  it('FE-DB-ACCOUNTSETTINGS-007: a database that refuses never fails the caller', async () => {
    await reopenForUser(701);
    vi.spyOn(offlineDb.accountSettings, 'get').mockRejectedValue(new Error('refused'));
    vi.spyOn(offlineDb.accountSettings, 'put').mockRejectedValue(new Error('refused'));

    await expect(cachedAccountSettings()).resolves.toBeNull();
    await expect(cacheAccountSettings({ map_provider: 'maplibre-gl' })).resolves.toBeUndefined();
    await expect(cacheAccountSettingsPatch({ map_provider: 'maplibre-gl' })).resolves.toBeUndefined();
  });
});
