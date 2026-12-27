import type { Settings } from '../types';
import { isAccountDb, offlineDb } from './offlineDb';

/*
 * The account's settings as the server last answered them, so an app started
 * without a connection draws the map the user chose (provider, style, template)
 * and keeps their units, rather than falling back to the built-in defaults until
 * the first answer arrives. The server stays the source of truth: its next
 * answer replaces the row, and a kept row is never sent back.
 *
 * The row lives in the signed-in user's own database (offlineDb.ts), so another
 * account on the device never reads it, and logout deletes it with the database.
 * Only the preferences needed by the offline UI go into this row.
 *
 * Every function here is best effort and never rejects. A device that cannot
 * keep the row (IndexedDB refused in a private window) behaves as before: it
 * starts on the defaults until the server answers.
 */

const OFFLINE_SETTINGS = new Set<string>([
  'appearance',
  'dark_mode',
  'language',
  'place_language',
  'start_page',
  'start_trip_tab',
  'default_currency',
  'temperature_unit',
  'distance_unit',
  'time_format',
  'week_start',
  'date_format',
  'dashboard_fx_from',
  'dashboard_fx_to',
  'dashboard_timezones',
  'map_provider',
  'map_tile_url',
  'map_base_layer',
  'maplibre_style',
  'mapbox_style',
  'mapbox_3d_enabled',
  'mapbox_quality_mode',
  'map_hide_basemap_pois',
  'map_compact_unplanned',
  'map_booking_labels',
  'map_place_labels',
  'map_poi_pill_enabled',
  'map_always_show_routes',
  'map_leg_colors',
  'show_place_description',
  'blur_booking_codes',
  'day_date_first',
  'preferred_nav_app',
  'optimize_from_accommodation',
  'planner_trip_views',
  'roadtrip_vehicle',
  'roadtrip_leg_minutes',
  'roadtrip_day_minutes',
  'roadtrip_day_start',
  'roadtrip_day_end',
  'roadtrip_day_end_mode',
  'roadtrip_range_km',
  'roadtrip_avoid',
  'roadtrip_connect_days',
  'roadtrip_day_colors',
  'roadtrip_fill_percent',
  'roadtrip_tank_litres',
  'roadtrip_litres_per_100',
  'roadtrip_battery_kwh',
  'roadtrip_kwh_per_100',
  'roadtrip_battery_degradation',
  // The browser needs this tile key to resolve the same CARTO URL when offline.
  'carto_api_key',
] satisfies (keyof Settings)[]);

function offlineSettingsOf(settings: Partial<Settings>): Partial<Settings> {
  const entries = Object.entries(settings).filter(([key]) => OFFLINE_SETTINGS.has(key));
  const kept: Partial<Settings> = Object.fromEntries(entries);
  const token = settings.mapbox_access_token;
  // A Mapbox browser token keeps the user's selected engine available offline.
  if (typeof token === 'string' && (token === '' || token.startsWith('pk.'))) kept.mapbox_access_token = token;
  return kept;
}

/** The settings the server last answered, or null when this device kept none. */
export async function cachedAccountSettings(): Promise<Partial<Settings> | null> {
  let settings: Partial<Settings> | null = null;
  try {
    if (!isAccountDb()) return null;
    const table = offlineDb.accountSettings;
    await offlineDb.transaction('rw', table, async () => {
      const row = await table.get('account');
      if (!row) return;
      settings = offlineSettingsOf(row.settings);
      if (Object.keys(settings).length !== Object.keys(row.settings).length) {
        await table.put({ key: 'account', settings });
      }
    });
  } catch {
    /* If the disk update fails, still use the filtered settings from memory. */
  }
  return settings;
}

/** Keeps the server's answer, replacing the one kept before. */
export async function cacheAccountSettings(settings: Partial<Settings>): Promise<void> {
  try {
    if (!isAccountDb()) return;
    await offlineDb.accountSettings.put({ key: 'account', settings: offlineSettingsOf(settings) });
  } catch {
    /* Nothing kept: the next start without a connection shows the defaults, as it always did. */
  }
}

/** Refresh a partial write's result without changing the live settings. */
export async function refreshCachedAccountSettings(
  load: () => Promise<Partial<Settings>>,
  isCurrent: () => boolean
): Promise<void> {
  if (!isAccountDb()) return;
  const account = offlineDb.name;
  try {
    const settings = await load();
    if (isCurrent() && account === offlineDb.name) await cacheAccountSettings(settings);
  } catch {
    // Keep the last confirmed settings until the next successful read.
  }
}

/**
 * Lays settings the server just accepted over the kept answer, so a change made
 * online is what the next start without a connection shows.
 */
export async function cacheAccountSettingsPatch(patch: Partial<Settings>): Promise<void> {
  try {
    if (!isAccountDb()) return;
    const table = offlineDb.accountSettings;
    await offlineDb.transaction('rw', table, async () => {
      const kept = (await table.get('account'))?.settings;
      await table.put({ key: 'account', settings: offlineSettingsOf({ ...kept, ...patch }) });
    });
  } catch {
    /* The kept answer stays as it was; the next server answer replaces it anyway. */
  }
}
