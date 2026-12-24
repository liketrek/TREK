import type { TourListItem } from '@trek/shared';
import { useTranslation } from '../../i18n';
import { Tooltip } from '../shared/Tooltip';
import { TourDayRowAvatar } from './TourDayRowFacts';

/** The tour's tile in the head of its card, with the dot that picks its track colour; folded, the tile alone. */
export default function TourHeadAvatar({
  tour,
  trackColor,
  collapsed,
  colorOpen,
  onToggleColor,
}: {
  tour: TourListItem;
  trackColor: string;
  collapsed: boolean;
  colorOpen: boolean;
  /** Absent for a tour whose colour may not be changed. */
  onToggleColor?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="relative flex-none">
      <div className="rounded-full bg-surface-card p-[2.5px] shadow-sm">
        <TourDayRowAvatar tour={tour} size={collapsed ? 32 : 52} />
      </div>
      {/* The track colour, picked where it shows: a dot on the tile, the picker below the head. */}
      {!collapsed && (
        <Tooltip label={t('tours.detail.trackColor')}>
          <button
            type="button"
            onClick={onToggleColor}
            disabled={!onToggleColor}
            aria-label={t('tours.detail.trackColor')}
            aria-expanded={colorOpen}
            className="absolute -bottom-0.5 -end-0.5 grid h-[20px] w-[20px] place-items-center rounded-full bg-surface-card shadow-sm ring-1 ring-edge-faint transition-transform enabled:hover:scale-110 disabled:cursor-default"
          >
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: trackColor }} />
          </button>
        </Tooltip>
      )}
    </div>
  );
}
