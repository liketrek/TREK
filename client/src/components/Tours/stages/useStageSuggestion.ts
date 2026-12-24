import type { PlannableTourType } from '@trek/shared';
import { useMemo, useState } from 'react';
import { useSettingsStore } from '../../../store/settingsStore';
import type { DistanceUnit } from '../../../types';
import { metersTyped, typedLength } from '../planner/roundHikes';
import type { TourPlannerController } from '../planner/useTourPlanner';
import type { StageMeasure } from './autoStages';

const FEET_PER_METRE = 3.28084;

/** A day's distance to start from, by the kind of tour, in metres. */
const DAY_DISTANCE_M: Record<PlannableTourType, number> = {
  bike: 60_000,
  hike: 20_000,
  walk: 15_000,
  run: 20_000,
  kayak: 25_000,
  horse: 30_000,
  ski: 15_000,
};

/** A day's climb to start from, in metres. */
const DAY_GAIN_M = 1_000;

/** A climb in metres as the field shows it: whole metres, or whole feet for imperial. */
export function typedClimb(metres: number, unit: DistanceUnit): string {
  return String(Math.round(unit === 'imperial' ? metres * FEET_PER_METRE : metres));
}

/** The climb typed, in metres; null for anything not a number. */
export function climbTyped(text: string, unit: DistanceUnit): number | null {
  const trimmed = text.trim();
  const value = Number(trimmed.replace(',', '.'));
  if (!trimmed || !Number.isFinite(value)) return null;
  return unit === 'imperial' ? value / FEET_PER_METRE : value;
}

function startText(measure: StageMeasure, tourType: PlannableTourType, unit: DistanceUnit): string {
  return measure === 'gain' ? typedClimb(DAY_GAIN_M, unit) : typedLength(DAY_DISTANCE_M[tourType], unit);
}

type SuggestPlanner = Pick<TourPlannerController, 'stages' | 'tourType' | 'undo'>;

/**
 * MDT-03: what the field that suggests stages holds: split by distance or by
 * climb, how much one stage takes, typed in the traveller's unit; the
 * suggestion previewed on the route as planned now, before anything changes;
 * and what applying it did.
 */
export function useStageSuggestion(planner: SuggestPlanner, locked: boolean) {
  const unit = useSettingsStore((state) => state.settings.distance_unit) ?? 'metric';
  const { suggestable, preview: previewOf, suggest, suggestion } = planner.stages;
  const [chosen, setChosen] = useState<StageMeasure>('distance');
  // Climb only where the line has heights; a choice made before falls back to distance.
  const measure: StageMeasure = chosen === 'gain' && suggestable.gain ? 'gain' : 'distance';
  const [texts, setTexts] = useState<Partial<Record<StageMeasure, string>>>({});
  const text = texts[measure] ?? startText(measure, planner.tourType, unit);
  // Open once asked; it follows the field and the route while it is.
  const [open, setOpen] = useState(false);

  const perStage = measure === 'gain' ? climbTyped(text, unit) : metersTyped(text, unit);
  const valid = perStage !== null && perStage > 0;
  const preview = useMemo(
    () => (open && perStage !== null && perStage > 0 && suggestable.route ? previewOf({ measure, perStage }) : null),
    [measure, open, perStage, previewOf, suggestable.route]
  );

  const setText = (next: string) => setTexts((current) => ({ ...current, [measure]: next }));
  const run = () => {
    if (!valid || !suggestable.route) return;
    suggestion.dismiss();
    setOpen(true);
  };
  const cancel = () => setOpen(false);
  const apply = () => {
    if (preview?.kind !== 'staged') return;
    if (suggest(preview)) setOpen(false);
  };
  const { undo } = planner;

  return {
    unit,
    measure,
    setMeasure: setChosen,
    text,
    setText,
    valid,
    run,
    preview,
    cancel,
    apply,
    outcome: suggestion.outcome,
    dismiss: suggestion.dismiss,
    undo: suggestion.undoable && !locked ? undo : null,
    suggestable,
  };
}
