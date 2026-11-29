import { CalendarClock, MapPinned, Plane, Puzzle, X } from 'lucide-react';
import React from 'react';
import type { GlobeColorMode } from '../../../pages/atlas/atlasGlobePaint';
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe';
import MIconBtn from '../../components/MIconBtn';
import MSegmented from '../../components/MSegmented';
import MSheet from '../../components/MSheet';
import MToggle from '../../components/MToggle';
import { M_CARD } from './hub/mHubKit';

/**
 * What the globe shows, on the phone: the switches as rows of one card and
 * the colouring as a segmented control, in a sheet from the bottom.
 */
export default function MAtlasLayersSheet({
  s,
  open,
  onClose,
}: {
  s: AtlasGlobeState;
  open: boolean;
  onClose: () => void;
}): React.ReactElement {
  const rows: Array<{
    key: string;
    Icon: React.ComponentType<{ size?: number }>;
    label: string;
    on: boolean;
    toggle: () => void;
  }> = [
    {
      key: 'planned',
      Icon: CalendarClock,
      label: s.t('atlas.showPlanned'),
      on: s.showPlanned,
      toggle: () => s.setShowPlanned(!s.showPlanned),
    },
    {
      key: 'regions',
      Icon: MapPinned,
      label: s.t('atlas.regionView'),
      on: s.regionView,
      toggle: () => s.setRegionView(!s.regionView),
    },
    ...(s.flights?.routes.length
      ? [
          {
            key: 'flights',
            Icon: Plane,
            label: s.t('atlas.globe.flights'),
            on: s.showFlights,
            toggle: () => s.setShowFlights(!s.showFlights),
          },
        ]
      : []),
    ...s.pluginLayers.map((l) => {
      const key = `${l.pluginId}:${l.id}`;
      return {
        key,
        Icon: Puzzle,
        label: l.name || l.id,
        on: !s.hiddenPluginLayers.has(key),
        toggle: () => s.togglePluginLayer(key),
      };
    }),
  ];
  const modes: Array<{ value: GlobeColorMode; label: string }> = [
    { value: 'country', label: s.t('atlas.globe.colorCountry') },
    { value: 'status', label: s.t('atlas.globe.colorStatus') },
    { value: 'year', label: s.t('atlas.globe.colorYear') },
  ];
  return (
    <MSheet open={open} onClose={onClose} variant="bottom" ariaLabel={s.t('atlas.globe.layers')}>
      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-5 pb-6 pt-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 text-title font-bold text-m-ink">{s.t('atlas.globe.layers')}</div>
          <MIconBtn variant="neutral" size={34} ariaLabel={s.t('common.close')} onClick={onClose}>
            <X size={17} />
          </MIconBtn>
        </div>
        <div className={`${M_CARD} flex flex-col p-1.5`}>
          {rows.map(({ key, Icon, label, on, toggle }, i) => (
            <div
              key={key}
              className={`flex items-center gap-3 px-3 py-3 ${i > 0 ? 'border-t border-[color:var(--m-rowbr)]' : ''}`}
            >
              <span className="grid size-9 flex-none place-items-center rounded-full bg-[color:var(--m-ic)] text-m-muted">
                <Icon size={16} />
              </span>
              <span className="min-w-0 flex-1 truncate text-body font-semibold text-m-ink">{label}</span>
              <MToggle checked={on} onChange={toggle} ariaLabel={label} />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <div className="px-1 text-caption font-bold uppercase tracking-wide text-m-muted">
            {s.t('atlas.globe.colorBy')}
          </div>
          <MSegmented<GlobeColorMode> value={s.colorMode} onChange={s.setColorMode} options={modes} />
        </div>
      </div>
    </MSheet>
  );
}
