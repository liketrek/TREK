import { CalendarClock, ChevronRight, Clock3, Layers, MapPinned, Plane, Puzzle } from 'lucide-react';
import React from 'react';
import type { GlobeColorMode } from '../../../pages/atlas/atlasGlobePaint';
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe';
import MSegmented from '../../components/MSegmented';
import MSheet from '../../components/MSheet';
import MToggle from '../../components/MToggle';
import { FormSheetBody, FormSheetHeader, FormSheetSection } from '../trip/sheets/PlSheetChrome';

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
  const title = s.t('atlas.globe.layers');
  const openTimeline = () => {
    s.setTimelineOpen(true);
    onClose();
  };
  return (
    <MSheet open={open} onClose={onClose} variant="bottom" ariaLabel={title} form>
      <FormSheetHeader icon={Layers} title={title} onClose={onClose} closeLabel={s.t('common.close')} />
      <FormSheetBody className="space-y-4">
        <div className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] bg-m-ic px-3">
          {rows.map(({ key, Icon, label, on, toggle }) => (
            <div key={key} className="flex min-h-12 items-center gap-3 py-2">
              <span
                className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted"
                aria-hidden
              >
                <Icon size={16} />
              </span>
              <span className="min-w-0 flex-1 break-words text-control font-medium text-m-ink">{label}</span>
              <MToggle checked={on} onChange={toggle} ariaLabel={label} />
            </div>
          ))}
          {s.totals.firstYear && (
            <button
              type="button"
              onClick={openTimeline}
              className="flex min-h-12 w-full items-center gap-3 py-2 text-start"
            >
              <span
                className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted"
                aria-hidden
              >
                <Clock3 size={16} />
              </span>
              <span className="min-w-0 flex-1 text-control font-medium">{s.t('atlas.years')}</span>
              <ChevronRight size={16} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
            </button>
          )}
        </div>
        <FormSheetSection title={s.t('atlas.globe.colorBy')}>
          <MSegmented<GlobeColorMode>
            value={s.colorMode}
            onChange={s.setColorMode}
            options={modes}
            className="!bg-m-sheetop [&>button]:min-h-10"
          />
        </FormSheetSection>
      </FormSheetBody>
    </MSheet>
  );
}
