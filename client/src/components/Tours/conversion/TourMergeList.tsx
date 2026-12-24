import { AlertTriangle, ArrowDown, ArrowLeftRight, ArrowUp, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../i18n';
import { useSettingsStore } from '../../../store/settingsStore';
import { formatDistance } from '../../../utils/units';
import { fs } from '../../shared/DialogShell';
import { WaypointAction } from '../planner/TourWaypointList';
import { CardAction } from '../tourParts';
import { LARGE_GAP_M } from './mergeTracks';
import type { MergePieces } from './useMergePieces';

/** Under a piece: how far its start lies from where the piece before ends, flagged where that is long. */
function GapNote({ metres }: { metres: number }) {
  const { t } = useTranslation();
  const unit = useSettingsStore((state) => state.settings.distance_unit) ?? 'metric';
  const large = metres > LARGE_GAP_M;
  return (
    <span
      className={`flex items-center gap-1 ps-5 ${large ? 'text-warning' : 'text-content-faint'}`}
      style={fs(11, 'body')}
      data-testid="merge-gap"
      data-large={large || undefined}
    >
      {large && <AlertTriangle size={11} strokeWidth={2.2} aria-hidden="true" />}
      {t('tours.conversion.mergeGap', { distance: formatDistance(metres / 1000, unit) })}
    </span>
  );
}

/**
 * In an import's editable-version card: the other imports of the trip that can
 * be planned together with it, and those chosen so far, in the order the tour
 * runs through them. The import shown can move but not leave. Until asked for,
 * the card holds one button, as a trip can have many imports.
 */
export default function TourMergeList({ merge }: { merge: MergePieces }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!merge.merging && merge.candidates.length === 0) return null;
  if (!merge.merging && !open) {
    return (
      <CardAction onClick={() => setOpen(true)} icon={<Plus size={12} strokeWidth={2.2} />}>
        {t('tours.conversion.mergeTitle')}
      </CardAction>
    );
  }
  const last = merge.pieces.length - 1;
  return (
    <section
      aria-label={t('tours.conversion.mergeTitle')}
      className="flex w-full flex-col gap-2 border-t border-edge-faint pt-2.5"
    >
      <p className="m-0 font-semibold text-content" style={fs(12, 'body')}>
        {t('tours.conversion.mergeTitle')}
      </p>
      <p className="m-0 leading-snug text-content-muted" style={fs(11, 'body')}>
        {t('tours.conversion.mergeHint')}
      </p>
      {merge.merging && (
        <ol className="m-0 flex list-none flex-col gap-1 p-0" data-testid="merge-pieces">
          {merge.pieces.map((piece, index) => (
            <li key={piece.placeId} className="flex flex-col gap-0.5">
              {index > 0 && merge.gapsM[index - 1] !== undefined && <GapNote metres={merge.gapsM[index - 1]} />}
              <div
                className="flex items-center gap-1.5 rounded-md bg-surface-secondary px-2 py-1"
                style={fs(12, 'body')}
              >
                <span className="w-4 flex-none text-content-faint">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-content">{piece.name}</span>
                <WaypointAction
                  label={t('tours.conversion.mergeUp')}
                  disabled={index === 0}
                  onAct={() => merge.move(piece.placeId, -1)}
                >
                  <ArrowUp size={13} strokeWidth={2} />
                </WaypointAction>
                <WaypointAction
                  label={t('tours.conversion.mergeDown')}
                  disabled={index === last}
                  onAct={() => merge.move(piece.placeId, 1)}
                >
                  <ArrowDown size={13} strokeWidth={2} />
                </WaypointAction>
                <WaypointAction
                  label={t('tours.planner.reverse')}
                  disabled={false}
                  active={piece.reversed}
                  onAct={() => merge.flip(piece.placeId)}
                >
                  <ArrowLeftRight size={13} strokeWidth={2} />
                </WaypointAction>
                <WaypointAction
                  label={t('tours.conversion.mergeRemove')}
                  disabled={piece.placeId === merge.ownerPlaceId}
                  danger
                  onAct={() => merge.remove(piece.placeId)}
                >
                  <X size={13} strokeWidth={2} />
                </WaypointAction>
              </div>
            </li>
          ))}
        </ol>
      )}
      {merge.budgetSpent && (
        <p className="m-0 leading-snug text-content-muted" style={fs(11, 'body')} data-testid="merge-full">
          {t('tours.conversion.mergeFull')}
        </p>
      )}
      {merge.candidates.length > 0 && (
        <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto p-px" data-testid="merge-candidates">
          {merge.candidates.map((tour) => (
            <CardAction
              key={tour.place_id}
              onClick={() => merge.add(tour.place_id)}
              icon={<Plus size={12} strokeWidth={2.2} />}
            >
              {t('tours.conversion.mergeAddTrack', { name: tour.name })}
            </CardAction>
          ))}
        </div>
      )}
    </section>
  );
}
