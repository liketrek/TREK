import { useCallback, useEffect } from 'react';

import { useTranslation } from '../../i18n';
import { useSettingsStore } from '../../store/settingsStore';
import { useToast } from '../shared/Toast';
import { controlBoxes, layoutPlaceNames, PLACE_NAMES_CONTROLS } from './placeNameLabels';

/** Whether the trip map shows its place names, the reader's own setting (#2796). */
export function usePlaceNamesSetting(): boolean {
  return useSettingsStore((s) => s.settings.map_place_labels) === true;
}

/** Flips the reader's label setting at once and restores it if saving fails. */
export function usePlaceNamesToggle() {
  const { t } = useTranslation();
  const on = usePlaceNamesSetting();
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const toast = useToast();
  const setOn = async (value: boolean) => {
    try {
      await updateSetting('map_place_labels', value);
    } catch (err) {
      useSettingsStore.setState((s) => ({ settings: { ...s.settings, map_place_labels: on } }));
      toast.error(err instanceof Error ? err.message : t('common.error'));
    }
  };
  return { on, setOn };
}

/**
 * Keeps the place names of one map laid out: once after every change of the markers
 * (a cluster opening, a day picked) and after every move or zoom the renderer reports
 * through `listen`. Both renderers share it; only how they report a move differs.
 */
export function usePlaceNameLayout(
  enabled: boolean,
  /** The element the markers live in, or null while the map is not up yet. Keep it stable (useCallback). */
  getContainer: () => HTMLElement | null,
  /** Subscribes `run` to the renderer's move and zoom ends and returns the unsubscribe. Keep it stable too. */
  listen: (run: () => void) => () => void
): void {
  useEffect(() => {
    const container = getContainer();
    if (!container) return;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const scope = container.parentElement ?? container;
        const controls = enabled ? controlBoxes(scope, PLACE_NAMES_CONTROLS).filter((b) => b.x1 > b.x0) : [];
        layoutPlaceNames(container, enabled, controls);
      });
    };
    run();
    if (!enabled) return () => cancelAnimationFrame(frame);
    const stop = listen(run);
    // A marker added or taken away (a cluster splitting, a selection rebuilding the pins).
    const observer = new MutationObserver(run);
    observer.observe(container, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      stop();
      observer.disconnect();
    };
  }, [enabled, getContainer, listen]);
}

/** The part of either GL map the names need. */
interface NamesGlMap {
  getContainer: () => HTMLElement;
  on: (type: 'moveend', listener: () => void) => unknown;
  off: (type: 'moveend', listener: () => void) => unknown;
}

/** The GL map's wiring: its container, and a layout after every move or zoom ends. */
export function useGlPlaceNames(map: NamesGlMap | null): void {
  const enabled = usePlaceNamesSetting();
  const getContainer = useCallback(() => map?.getContainer() ?? null, [map]);
  const listen = useCallback(
    (run: () => void) => {
      if (!map) return () => {};
      map.on('moveend', run);
      return () => {
        map.off('moveend', run);
      };
    },
    [map]
  );
  usePlaceNameLayout(enabled, getContainer, listen);
}
