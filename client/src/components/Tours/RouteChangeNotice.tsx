import { Loader2, Route, Undo2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../i18n';
import { useSettingsStore } from '../../store/settingsStore';
import { formatDistance } from '../../utils/units';
import { WhiteBadge } from '../Planner/planParts';
import { fs } from '../shared/DialogShell';
import { TourNotice } from './tourParts';
import { formatPlannedTourDuration } from './tourPresentation';

const signed = (value: string, negative: boolean) => `${negative ? '−' : '+'}${value}`;

/**
 * What an edit that plans the route again did to it: being planned, or the
 * change in length and time as badges after the words; with the way back
 * while that edit is still the last step made. The stop insertion of PLN-03
 * and the stage suggestion of MDT-03 tell it alike.
 */
export function RouteChangeNotice({
  message,
  measuring = false,
  extraM = null,
  extraMinutes = null,
  onDismiss,
  onUndo,
  testId,
  undoTestId,
}: {
  message: ReactNode;
  /** The route is still being planned: a spinner, and no figures yet. */
  measuring?: boolean;
  /** Metres more (negative: fewer) the route came out; null to show no badge. */
  extraM?: number | null;
  extraMinutes?: number | null;
  onDismiss: () => void;
  onUndo: (() => void) | null;
  testId: string;
  undoTestId: string;
}) {
  const { t } = useTranslation();
  const unit = useSettingsStore((state) => state.settings.distance_unit) ?? 'metric';
  return (
    <div role="status" data-testid={testId}>
      <TourNotice
        icon={measuring ? <Loader2 size={13} className="animate-spin" /> : <Route size={13} strokeWidth={2} />}
      >
        <span className="flex items-start gap-2">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <span>{message}</span>
            {extraM !== null && (
              <WhiteBadge>{signed(formatDistance(Math.abs(extraM) / 1000, unit), extraM < 0)}</WhiteBadge>
            )}
            {extraMinutes !== null && (
              <WhiteBadge>{signed(formatPlannedTourDuration(Math.abs(extraMinutes)), extraMinutes < 0)}</WhiteBadge>
            )}
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                data-testid={undoTestId}
                className="inline-flex flex-none items-center gap-1 rounded-full px-1.5 font-semibold text-content hover:bg-surface-hover"
                style={fs(11.5, 'body')}
              >
                <Undo2 size={12} strokeWidth={2.2} aria-hidden="true" />
                {t('undo.button')}
              </button>
            )}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('common.close')}
            className="flex-none rounded p-0.5 text-content-faint hover:text-content"
          >
            <X size={12} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </span>
      </TourNotice>
    </div>
  );
}
