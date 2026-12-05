import { ArrowUpRight, Compass, Map, MapPinned, Navigation, Route } from 'lucide-react';
import type { DayRouteTarget } from '../../../../components/Planner/dayRouteApps';
import GoogleMapsIcon from '../../../../components/shared/GoogleMapsIcon';
import type { TranslationFn } from '../../../../types';
import MSheet from '../../../components/MSheet';
import { FormSheetBody, FormSheetHeader } from '../sheets/PlSheetChrome';
import { openRouteTarget } from './openRouteTarget';

const APP_ICONS = {
  google: GoogleMapsIcon,
  apple: Map,
  comaps: Compass,
  waze: Navigation,
  geo: Route,
  osm: Map,
  amap: Map,
};

/**
 * The plan's one Maps button, asked: which app should get the day. A docked
 * sheet of the apps this device can open, each a full-width row; the ones that
 * take a single place say they only get the first stop.
 */
export default function MRouteAppsSheet({
  open,
  onClose,
  targets,
  t,
  title = t('mobileTrip.openRouteIn'),
  openTarget = openRouteTarget,
}: {
  open: boolean;
  onClose: () => void;
  targets: DayRouteTarget[];
  t: TranslationFn;
  title?: string;
  openTarget?: (target: DayRouteTarget) => void;
}) {
  return (
    <MSheet open={open} onClose={onClose} variant="bottom" form ariaLabel={title}>
      <FormSheetHeader icon={MapPinned} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody>
        <div className="divide-y divide-m-rowbr overflow-hidden rounded-2xl bg-m-ic">
          {targets.map((target) => {
            const Icon = APP_ICONS[target.id];
            return (
              <button
                key={target.id}
                type="button"
                onClick={() => {
                  openTarget(target);
                  onClose();
                }}
                className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-start active:bg-m-rowbr"
              >
                <span
                  className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted"
                  aria-hidden
                >
                  <Icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-control font-semibold text-m-ink">
                    {target.labelKey ? t(target.labelKey) : target.label}
                  </span>
                  {target.firstStopOnly && (
                    <span className="mt-0.5 block text-caption text-m-muted">{t('mobileTrip.firstStopOnly')}</span>
                  )}
                </span>
                <ArrowUpRight size={16} className="flex-none text-m-muted rtl:-scale-x-100" aria-hidden />
              </button>
            );
          })}
        </div>
      </FormSheetBody>
    </MSheet>
  );
}
