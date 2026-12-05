import { CloudOff, Layers } from 'lucide-react';

import { useTranslation } from '../../i18n/TranslationContext';
import type { BasemapPillState } from './useEffectiveMapEngine';

const PILL =
  'absolute inset-x-0 z-[5] mx-auto flex w-fit items-center gap-1.5 rounded-full border border-edge bg-surface-card px-3 py-1 text-caption font-semibold text-content-secondary shadow-sm backdrop-blur-md bottom-[calc(var(--bottom-nav-h,0px)+12px)]';

/**
 * Says the basemap on screen is not the one the user picked: the stored offline
 * basemap, or the classic 2D map drawing a template MapLibre could not load.
 * The toggle kind is a switch between the user's map (as far as it was viewed
 * and stored) and the stored trip region. The trip and journey maps share it,
 * since useEffectiveMapEngine decides for both.
 */
export function BasemapPill({ state }: { state: BasemapPillState | null }) {
  const { t } = useTranslation();
  if (!state) return null;
  if (state.kind === 'toggle') {
    return (
      <button
        type="button"
        onClick={state.onToggle}
        aria-pressed={state.pressed}
        className={`${PILL} pointer-events-auto`}
      >
        <CloudOff size={13} strokeWidth={2.2} aria-hidden="true" />
        {state.pressed ? t('map.offlineBasemap') : t('map.offlineShowStored')}
      </button>
    );
  }
  const Icon = state.kind === 'classic' ? Layers : CloudOff;
  return (
    <div role="status" className={`${PILL} pointer-events-none`}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      {state.kind === 'classic' ? t('map.templateClassic') : t('map.offlineBasemap')}
    </div>
  );
}
