import { MAX_TOUR_STAGES } from '@trek/shared';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../i18n';
import { LABEL } from '../../shared/dialogParts';
import { fs } from '../../shared/DialogShell';
import type { TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import { useWaypointPlaceNames } from '../planner/useWaypointPlaceNames';
import { RouteChangeNotice } from '../RouteChangeNotice';
import { stopNameOf } from './stageNames';
import { StageSummary } from './StageParts';
import type { StageSuggestionOutcome } from './useStageSuggestionApply';
import type { StagePreview } from './useTourStages';

/**
 * MDT-03: a suggestion before it changes anything: every stage it would make,
 * from stop to stop with what it measures on the route as planned now, a stop
 * it would add named as new, and whether the route is planned again for it.
 * `children` are its actions.
 */
export function StageSuggestionPreview({
  preview,
  points,
  children,
}: {
  preview: StagePreview;
  /** The tour's points as they are: a stop not among them is a new one. */
  points: TourPlannerWaypoint[];
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const placeNames = useWaypointPlaceNames(points);
  const known = new Set(points.map((point) => point.id));
  const nameOf = (id: string) =>
    known.has(id) ? stopNameOf(points, placeNames, id, t) : t('tours.stages.suggest.newStop');
  return (
    <div
      data-testid="tour-stage-suggest-preview"
      className="flex min-w-0 flex-col gap-2 rounded-xl bg-surface-secondary p-2 ring-1 ring-inset ring-edge-faint"
    >
      <span className={LABEL}>{t('tours.stages.suggest.preview')}</span>
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {preview.measured.map((stage) => (
          <li
            key={stage.number}
            data-testid="tour-stage-suggest-row"
            data-new-end={!known.has(stage.toId) || undefined}
            className="flex min-w-0 items-center gap-2.5 px-0.5"
          >
            <StageSummary
              stage={stage}
              night={stage.number < preview.measured.length}
              from={nameOf(stage.fromId)}
              to={nameOf(stage.toId)}
            />
          </li>
        ))}
      </ol>
      <p className="m-0 text-content-faint" style={fs(11.5, 'body')}>
        {t(preview.added > 0 ? 'tours.stages.suggest.newStopsNote' : 'tours.stages.suggest.atStops')}
      </p>
      {preview.over && (
        <p className="m-0 text-content-secondary" style={fs(11.5, 'body')}>
          {t('tours.stages.suggest.over', { max: MAX_TOUR_STAGES })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/**
 * MDT-03: what applying a suggestion did. Where it added stops the route was
 * planned again: once it is, it says by how much the route changed when that
 * is enough to notice, as taking a place in as a stop (PLN-03) says it.
 */
export function StageSuggestionOutcomeNotice({
  outcome,
  onDismiss,
  onUndo,
}: {
  outcome: StageSuggestionOutcome;
  onDismiss: () => void;
  onUndo: (() => void) | null;
}) {
  const { t } = useTranslation();
  const noticeable = outcome.kind === 'measured' && outcome.noticeable;
  const key = outcome.kind === 'measured' ? (noticeable ? 'measured' : 'unchanged') : outcome.kind;
  return (
    <RouteChangeNotice
      message={t(`tours.stages.suggest.outcome.${key}`)}
      measuring={outcome.kind === 'measuring'}
      extraM={noticeable ? outcome.extraM : null}
      onDismiss={onDismiss}
      onUndo={onUndo}
      testId="tour-stage-suggest-outcome"
      undoTestId="tour-stage-suggest-undo"
    />
  );
}
