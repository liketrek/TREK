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
const PRIVATE_SETTINGS = {
  llm_api_key: 'test-llm-key',
  webhook_url: 'https://example.test/test-webhook',
  ntfy_token: 'test-ntfy-token',
  assistant_memory: { '1': 'test-assistant-memory' },
  future_server_preference: 'test-unknown-value',
};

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

  it('FE-DB-ACCOUNTSETTINGS-008: writes only the offline preferences from a server answer', async () => {
    await reopenForUser(701);
    const preferences = {
      language: 'de',
      start_page: 'active_trip',
      temperature_unit: 'celsius',
      mapbox_access_token: 'pk.test-public-map-token',
      carto_api_key: 'test-public-tile-key',
    } as const;

    await cacheAccountSettings({ ...PRIVATE_SETTINGS, ...preferences });

    expect(await offlineDb.accountSettings.get('account')).toEqual({ key: 'account', settings: preferences });
  });

  it('FE-DB-ACCOUNTSETTINGS-009: filters old cached values and the new patch before writing', async () => {
    await reopenForUser(701);
    await offlineDb.accountSettings.put({
      key: 'account',
      settings: { ...PRIVATE_SETTINGS, map_provider: 'leaflet', mapbox_access_token: 'pk.test-old-map-token' },
    });

    await cacheAccountSettingsPatch({
      ...PRIVATE_SETTINGS,
      mapbox_access_token: 'sk.test-private-map-token',
      distance_unit: 'imperial',
    });

    expect(await offlineDb.accountSettings.get('account')).toEqual({
      key: 'account',
      settings: { map_provider: 'leaflet', distance_unit: 'imperial' },
    });
  });

  it('FE-DB-ACCOUNTSETTINGS-010: reads and replaces a legacy row with just the offline preferences', async () => {
    await reopenForUser(701);
    await offlineDb.accountSettings.put({
      key: 'account',
      settings: { ...PRIVATE_SETTINGS, map_tile_url: OSM, mapbox_access_token: 'sk.test-private-map-token' },
    });

    expect(await cachedAccountSettings()).toEqual({ map_tile_url: OSM });
    expect(await offlineDb.accountSettings.get('account')).toEqual({
      key: 'account',
      settings: { map_tile_url: OSM },
    });
  });

  it('FE-DB-ACCOUNTSETTINGS-011: returns only offline preferences even when the scrub cannot write', async () => {
    await reopenForUser(701);
    await offlineDb.accountSettings.put({
      key: 'account',
      settings: { ...PRIVATE_SETTINGS, map_tile_url: OSM },
    });
    vi.spyOn(offlineDb.accountSettings, 'put').mockRejectedValue(new Error('refused'));

    expect(await cachedAccountSettings()).toEqual({ map_tile_url: OSM });
  });
});
