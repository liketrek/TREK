import { MAPLIBRE_FROM_TEMPLATE, MAPLIBRE_OFM_AUTO } from '@trek/shared';

import { AMAP_ROAD, AMAP_SATELLITE } from '../../constants/mapDefaults';
import type { Place } from '../../types';
import {
  MAPBOX_DEFAULT_STYLE,
  getStylePresets,
  isMapLibreKeyword,
  isOpenFreeMapStyle,
  normalizeMapLibreSelection,
  normalizeStyleForProvider,
  type GlMapProvider,
  type GlStylePreset,
} from '../Map/glProviders';

/**
 * The map settings both shells share: the tile presets, the provider and style rules,
 * and the preview place. The user's map settings and the admin's defaults for users
 * read the same presets, so the two can never offer a different list by accident.
 */

export interface MapPreset {
  name: string;
  url: string;
}

/**
 * The tile presets a user picks from in their own map settings, and the same list
 * an admin picks the default for every user from.
 */
export const MAP_PRESETS: MapPreset[] = [
  { name: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' },
  { name: 'OpenStreetMap DE', url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png' },
  // The app default, and a vector style rather than a {z}/{x}/{y} template: no
  // key, no registration, no request limits.
  { name: 'OpenFreeMap Positron', url: 'https://tiles.openfreemap.org/styles/positron' },
  { name: 'OpenFreeMap Bright', url: 'https://tiles.openfreemap.org/styles/bright' },
  // CARTO watermarks keyless tiles since 26.08.2026 and issues keys by mail, so
  // these two need one; without it the map falls back to the default (#2054).
  { name: 'CartoDB Light', url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png' },
  { name: 'CartoDB Dark', url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png' },
  { name: 'Stadia Smooth', url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png' },
  // Amap (高德). GCJ-02 tiles: the map switches to a shifted projection for
  // these so markers still land on the right street (see gcj02Crs.ts). The only
  // basemap here that is genuinely good inside mainland China.
  { name: '高德地图 (Amap)', url: AMAP_ROAD },
  { name: '高德卫星 (Amap Satellite)', url: AMAP_SATELLITE },
];

/**
 * The presets this install offers. On a managed install Amap is the operator's
 * service like every other keyed one: its tiles are offered only where the
 * operator set Amap up (has_amap_key), so a hosted user is never pointed at a
 * provider the instance does not use.
 */
export function mapPresetsFor(managed: boolean, hasAmapKey: boolean): MapPreset[] {
  if (!managed || hasAmapKey) return MAP_PRESETS;
  return MAP_PRESETS.filter((p) => p.url !== AMAP_ROAD && p.url !== AMAP_SATELLITE);
}

/**
 * Whether Mapbox GL can be picked. A managed install brings the token with the
 * instance and offers no field for one, so without an operator token the
 * choice would only lead to a map that never loads.
 */
export function mapboxOffered(managed: boolean, token: string | null | undefined): boolean {
  return !managed || !!token;
}

export type MapProvider = 'leaflet' | GlMapProvider;

export function normalizeProvider(value: unknown): MapProvider {
  return value === 'mapbox-gl' || value === 'maplibre-gl' ? value : 'leaflet';
}

/**
 * The style a form shows for a provider. MapLibre keeps an OpenFreeMap style or
 * a keyword (trek:template, trek:ofm-auto); Mapbox draws neither, so either
 * shows its default; Leaflet keeps whatever the field holds.
 */
export function styleForProvider(provider: MapProvider, style?: string | null): string {
  if (provider === 'leaflet') return style || MAPBOX_DEFAULT_STYLE;
  if (provider === 'maplibre-gl') return normalizeMapLibreSelection(style);
  if (isOpenFreeMapStyle(style) || isMapLibreKeyword(style)) return MAPBOX_DEFAULT_STYLE;
  return normalizeStyleForProvider(provider, style);
}

/**
 * A typed or picked style as it is saved: MapLibre keeps its OpenFreeMap styles
 * and keywords, Mapbox keeps what was typed, an empty field becomes the default.
 */
export function normalizeGlSelection(provider: GlMapProvider, style?: string | null): string {
  return provider === 'maplibre-gl' ? normalizeMapLibreSelection(style) : normalizeStyleForProvider(provider, style);
}

/**
 * The MapLibre style a form shows once the user switches to MapLibre, given the
 * style the field held (`carried`), the one MapLibre's slot holds (`stored`) and
 * the map template. A MapLibre choice in the field stays; a keyword in the slot
 * comes back, so the template survives a switch away and back. Coming from
 * Leaflet with a template and nothing in the slot, the template is preselected:
 * MapLibre then draws the map the user had. Nothing is saved before "Save".
 */
export function mapLibreStyleOnSwitch(
  carried: string,
  stored: string | null | undefined,
  template: string,
  fromLeaflet: boolean
): string {
  if (isOpenFreeMapStyle(carried) || isMapLibreKeyword(carried)) return carried.trim();
  if (isMapLibreKeyword(stored)) return normalizeMapLibreSelection(stored);
  if (fromLeaflet && !stored?.trim() && template.trim()) return MAPLIBRE_FROM_TEMPLATE;
  return normalizeMapLibreSelection(carried);
}

/**
 * The MapLibre style to save. The template keyword with no template behind it
 * would draw the app default, so Liberty is saved instead, what MapLibre draws
 * for a user who chose nothing.
 */
export function mapLibreStyleToSave(style: string, template: string): string {
  const selection = normalizeMapLibreSelection(style);
  return selection === MAPLIBRE_FROM_TEMPLATE && !template.trim() ? normalizeMapLibreSelection('') : selection;
}

/**
 * The style the field shows once the user picks another provider. MapLibre
 * follows mapLibreStyleOnSwitch, with the MapLibre slot as saved and the
 * template as the form holds it; Mapbox drops what only MapLibre draws; Leaflet
 * leaves the field as it is (it has no style of its own).
 */
export function styleOnProviderChange(
  from: MapProvider,
  to: MapProvider,
  style: string,
  context: { savedMaplibreStyle: string | undefined; template: string }
): string {
  if (to === 'maplibre-gl') {
    return mapLibreStyleOnSwitch(style, context.savedMaplibreStyle, context.template, from === 'leaflet');
  }
  return to === 'leaflet' ? style : styleForProvider(to, style);
}

/**
 * What a save writes for the style, and what the field shows afterwards. Each
 * GL provider writes its own slot; Leaflet writes the Mapbox slot as it always
 * did, except that a MapLibre keyword still in the field after a switch never
 * lands there: that slot keeps the style it holds (`storedMapboxStyle`).
 */
export function styleToSave(
  provider: MapProvider,
  style: string,
  template: string,
  storedMapboxStyle: string | undefined
): { shown: string; patch: { maplibre_style: string } | { mapbox_style: string } } {
  if (provider === 'maplibre-gl') {
    const saved = mapLibreStyleToSave(style, template);
    return { shown: saved, patch: { maplibre_style: saved } };
  }
  if (provider === 'mapbox-gl') {
    const saved = normalizeGlSelection(provider, style);
    return { shown: saved, patch: { mapbox_style: saved } };
  }
  const kept = isMapLibreKeyword(style) ? styleForProvider('leaflet', storedMapboxStyle) : style;
  return { shown: style, patch: { mapbox_style: kept } };
}

interface MapFormInput {
  provider: MapProvider;
  style: string;
  template: string;
  cartoKey: string;
  managed: boolean;
  /** MapLibre cannot draw the template here (glBasemap.ts), so the trip map draws it with Leaflet. */
  needsLeaflet: boolean;
}

/** Which parts of the map form show, from what it holds. Both shells render from this. */
export function mapFormView({ provider, style, template, cartoKey, managed, needsLeaflet }: MapFormInput) {
  const templateMode = provider === 'maplibre-gl' && style.trim() === MAPLIBRE_FROM_TEMPLATE;
  // Only CARTO burns a watermark into keyless tiles, so the key and its nudge are scoped to its hosts.
  const cartoTemplate = template.includes('basemaps.cartocdn.com');
  return {
    /** MapLibre draws the template: the template field (always there on Leaflet) shows under the style picker. */
    templateMode,
    /** The trip map draws the template with the classic 2D map (GCJ-02, a host outside the policy). */
    templateNeedsClassic: templateMode && needsLeaflet,
    /** A managed install brings its own key; MapLibre asks for one only for a CARTO template. */
    showCartoKey: !managed && (provider === 'leaflet' || (templateMode && cartoTemplate)),
    cartoNeedsKey: cartoTemplate && !cartoKey.trim(),
    /** A keyword is chosen from the picker; there is no URL to show or type. */
    showStyleUrl: !isMapLibreKeyword(style),
  };
}

/**
 * The style presets a picker offers for a provider. MapLibre adds the two
 * keywords after the OpenFreeMap styles: the style that follows the colour
 * scheme and the user's own map template. Both are named through `t`, the
 * OpenFreeMap and Mapbox names are their own.
 */
export function glStylePresetsFor(provider: GlMapProvider, t: (key: string) => string): GlStylePreset[] {
  if (provider !== 'maplibre-gl') return getStylePresets(provider);
  return [
    ...getStylePresets(provider),
    { name: t('settings.mapStyleFollowTheme'), url: MAPLIBRE_OFM_AUTO, tags: ['OpenFreeMap'] },
    { name: t('settings.mapStyleTemplate'), url: MAPLIBRE_FROM_TEMPLATE },
  ];
}

// Each GL provider has its own style slot, so toggling providers never clobbers the
// other one's style. Leaflet/Mapbox use mapbox_style; MapLibre uses maplibre_style.
export function slotStyle(
  provider: MapProvider,
  s: { mapbox_style?: string; maplibre_style?: string }
): string | undefined {
  return provider === 'maplibre-gl' ? s.maplibre_style : s.mapbox_style;
}

/**
 * Somewhere recognisable for the style preview to render. A city shows off label density,
 * 3D buildings and satellite texture in a way open ocean cannot. It is not a user setting,
 * and no map opens here: each map frames itself on its own places.
 */
export const PREVIEW_CENTER: [number, number] = [48.8566, 2.3522];
export const PREVIEW_ZOOM = 16;

/** The one place the user's map preview shows. */
export function previewPlace(): Place {
  return {
    id: 1,
    trip_id: 1,
    name: 'Preview',
    description: '',
    lat: PREVIEW_CENTER[0],
    lng: PREVIEW_CENTER[1],
    address: '',
    category_id: 0,
    price: null,
    image_url: null,
    google_place_id: null,
    osm_id: null,
    route_geometry: null,
    place_time: null,
    end_time: null,
    created_at: String(new Date()),
  };
}
