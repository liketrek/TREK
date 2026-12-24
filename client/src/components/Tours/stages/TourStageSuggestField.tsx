import { AlertTriangle, Check, Mountain, Ruler, WandSparkles, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from '../../../i18n';
import { getDistanceUnitLabel, getElevationUnitLabel } from '../../../utils/units';
import { INPUT, LABEL, Segmented } from '../../shared/dialogParts';
import { fs } from '../../shared/DialogShell';
import type { TourPlannerController } from '../planner/useTourPlanner';
import { CardAction, FoldButton, TourNotice } from '../tourParts';
import type { StageMeasure } from './autoStages';
import { StageSuggestionOutcomeNotice, StageSuggestionPreview } from './StageSuggestionParts';
import { useStageSuggestion } from './useStageSuggestion';

/**
 * MDT-03: stages suggested along the route, under the choice of a multi-day
 * tour: evenly by distance or by climb, each at most what is typed. The
 * suggestion is shown first and changes nothing until it is applied; then the
 * stage ends set before are replaced as one step undo takes back. It starts
 * folded, so the tour's general fields stay short until it is asked for.
 */
export function TourStageSuggestField({
  planner,
  locked,
}: {
  planner: Pick<TourPlannerController, 'stages' | 'tourType' | 'undo' | 'waypoints'>;
  locked: boolean;
}) {
  const { t } = useTranslation();
  const field = useStageSuggestion(planner, locked);
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const valueId = useId();
  const { route, gain } = field.suggestable;
  const options = [
    {
      value: 'distance' as StageMeasure,
      label: t('tours.stages.suggest.byDistance'),
      icon: <Ruler size={13} aria-hidden="true" />,
    },
    ...(gain
      ? [
          {
            value: 'gain' as StageMeasure,
            label: t('tours.stages.suggest.byGain'),
            icon: <Mountain size={13} aria-hidden="true" />,
          },
        ]
      : []),
  ];
  const unitLabel = field.measure === 'gain' ? getElevationUnitLabel(field.unit) : getDistanceUnitLabel(field.unit);
  return (
    <div data-testid="tour-stage-suggest" className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className={LABEL}>{t('tours.stages.suggest.title')}</span>
        <FoldButton
          expanded={expanded}
          onToggle={() => setExpanded((open) => !open)}
          controls={bodyId}
          label={t('tours.stages.suggest.title')}
        />
      </div>
      <div id={bodyId} hidden={!expanded} className={expanded ? 'flex min-w-0 flex-col gap-1.5' : undefined}>
        <fieldset disabled={locked || !route} className="m-0 flex min-w-0 flex-col items-center gap-1.5 border-0 p-0">
          {options.length > 1 && (
            <Segmented<StageMeasure>
              value={field.measure}
              onChange={field.setMeasure}
              label={t('tours.stages.suggest.by')}
              options={options}
            />
          )}
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-1.5">
            <label htmlFor={valueId} className="text-content-muted" style={fs(11.5, 'body')}>
              {t('tours.stages.suggest.perStage')}
            </label>
            <span className="relative w-24 flex-none">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                id={valueId}
                value={field.text}
                onChange={(event) => field.setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') field.run();
                }}
                aria-invalid={!field.valid || undefined}
                className={`${INPUT} h-8 pe-9 tabular-nums`}
              />
              <span
                className="pointer-events-none absolute inset-y-0 end-3 flex items-center font-geist text-content-faint"
                style={fs(11.5)}
              >
                {unitLabel}
              </span>
            </span>
            <CardAction
              icon={<WandSparkles size={13} aria-hidden="true" />}
              onClick={field.run}
              disabled={!field.valid}
            >
              {t('tours.stages.suggest.action')}
            </CardAction>
          </div>
        </fieldset>
        <p className="m-0 text-content-faint" style={fs(11.5, 'body')}>
          {t(route ? 'tours.stages.suggest.hint' : 'tours.stages.suggest.noRoute')}
        </p>
        {(field.preview?.kind === 'too-short' || field.preview?.kind === 'no-place') && (
          <TourNotice tone="warning" role="status" icon={<AlertTriangle size={13} strokeWidth={2} />}>
            {t(field.preview.kind === 'no-place' ? 'tours.stages.suggest.noPlace' : 'tours.stages.suggest.tooShort')}
          </TourNotice>
        )}
        {field.preview?.kind === 'staged' && (
          <StageSuggestionPreview preview={field.preview} points={planner.waypoints}>
            <CardAction icon={<Check size={13} aria-hidden="true" />} onClick={field.apply} disabled={locked}>
              {t('tours.stages.suggest.apply')}
            </CardAction>
            <CardAction icon={<X size={13} aria-hidden="true" />} onClick={field.cancel}>
              {t('common.cancel')}
            </CardAction>
          </StageSuggestionPreview>
        )}
        {field.outcome && (
          <StageSuggestionOutcomeNotice outcome={field.outcome} onDismiss={field.dismiss} onUndo={field.undo} />
        )}
      </div>
    </div>
  );
}
