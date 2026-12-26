import type { TourListItem } from '@trek/shared';
import { StickyNote } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslation } from '../../i18n';
import '../../styles/fadeEnd.css';
import type { Category, Place } from '../../types';
import { formatTime } from '../../utils/formatters';
import { fs } from '../shared/DialogShell';
import MarkdownText from '../shared/MarkdownText';
import { Tooltip } from '../shared/Tooltip';
import { stageNumberOf } from '../Tours/stages/stageNames';
import { TourStageDayPills } from '../Tours/stages/TourStageDayPills';
import { TourDayRowPill, TourDayRowPills } from '../Tours/TourDayRowFacts';
import { TourDayTimeText } from '../Tours/TourDayTimeParts';
import { movingTimeLabel } from '../Tours/tourFacts';
import { formatPlannedTourDuration, plannedTotalText, type TourPlannedTimes } from '../Tours/tourPresentation';
import { useTourShape } from '../Tours/useTourShape';
import { WalkProgressPill } from '../Tours/walk/WalkStations';
import { TimePill } from './planParts';

type DayRowTourTimes = TourPlannedTimes & { tour?: TourListItem };

interface DayPlanPlaceSublineProps {
  place: Place;
  cat: Category | undefined;
  tourTimes: DayRowTourTimes | undefined;
  isTourPlace: boolean;
  timeFormat: string;
  /** CW-03: the row's day assignment, which a city walk's progress belongs to. */
  assignmentId?: number;
  /** MDT-02: the stage of a multi-day tour the day holds, by its starting stop's key; absent for the whole tour. */
  tourStageKey?: string | null;
}

function hasPlannedTimes(tourTimes: DayRowTourTimes | undefined): boolean {
  if (!tourTimes) return false;
  return tourTimes.walkingMinutes != null || tourTimes.breakMinutes != null || tourTimes.plannedTotalMinutes != null;
}

// Walking, break and planned-total pills of a tour stop that has no tour row of its own.
function PlannedTourPills({ tourTimes }: { tourTimes: DayRowTourTimes }) {
  const { t } = useTranslation();
  const manual = tourTimes.manuallyOverridden;
  return (
    <>
      {tourTimes.walkingMinutes != null && (
        <TimePill>
          <span
            data-testid="trip-plan-tour-walking-time"
            aria-label={`${movingTimeLabel(tourTimes.tour, t('tours.planner.inspector.duration'), t)}: ${formatPlannedTourDuration(tourTimes.walkingMinutes)}`}
          >
            {movingTimeLabel(tourTimes.tour, t('tours.planner.walkingShort'), t)}:{' '}
            {formatPlannedTourDuration(tourTimes.walkingMinutes)}
          </span>
        </TimePill>
      )}
      {tourTimes.breakMinutes != null && (
        <TimePill>
          <span
            data-testid="trip-plan-tour-breaks"
            aria-label={`${t('tours.planner.breaksAdditional')}: ${formatPlannedTourDuration(tourTimes.breakMinutes)}`}
          >
            {t('tours.planner.breaksShort')}: {formatPlannedTourDuration(tourTimes.breakMinutes)}
          </span>
        </TimePill>
      )}
      {tourTimes.plannedTotalMinutes != null && (
        <TimePill>
          <span
            data-testid="trip-plan-tour-planned-duration"
            aria-label={`${t('tours.planner.plannedTotalDuration')}: ${plannedTotalText(tourTimes, t)}${manual ? `, ${t('tours.planner.plannedTotalManual')}` : ''}`}
          >
            {t('tours.planner.plannedShort')}: {plannedTotalText(tourTimes, t, true)}
            {manual ? ` · ${t('tours.planner.plannedTotalManual')}` : ''}
          </span>
        </TimePill>
      )}
    </>
  );
}

// The tour's own pills, or a stage's where the day holds one stage of a multi-day tour (MDT-02).
function DayRowTourPills({ tour, stageKey }: { tour: TourListItem; stageKey?: string | null }) {
  const shape = useTourShape(tour);
  if (stageKey && stageNumberOf(tour, stageKey) !== null) return <TourStageDayPills tour={tour} stageKey={stageKey} />;
  return (
    <>
      <TourDayRowPills tour={tour} />
      {shape && <TourDayRowPill {...shape} label={shape.value} testId="plan-tour-shape" />}
    </>
  );
}

// Description line, one line like every stop's.
function SublineDescription({ text, isTourPlace, fade }: { text: string; isTourPlace: boolean; fade: boolean }) {
  return (
    <div
      data-testid={isTourPlace ? 'trip-plan-tour-description' : undefined}
      className={`collab-note-md min-w-0 flex-1 text-content-faint ${fade ? 'trek-fade-end' : ''}`}
      style={{
        ...fs(10.5),
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        lineHeight: 1.3,
        maxHeight: '1.3em',
      }}
    >
      <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
    </div>
  );
}

// The day's own note on a stop (#2163), one muted line that shows it exists without swallowing the row.
export function DayPlanStopNote({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <Tooltip label={t('places.assignmentNotes')}>
      <div className="mt-0.5 flex min-w-0 items-center gap-1 text-content-muted" style={fs(10.5)}>
        <StickyNote size={10} strokeWidth={2} className="flex-none" />
        <MarkdownText clamp className="min-w-0">
          {text}
        </MarkdownText>
      </div>
    </Tooltip>
  );
}

// Second line of a place row in the day plan: time, tour facts or planned
// tour durations, then the clamped description.
export function DayPlanPlaceSubline({
  place,
  cat,
  tourTimes,
  isTourPlace,
  timeFormat,
  assignmentId,
  tourStageKey,
}: DayPlanPlaceSublineProps) {
  const { locale } = useTranslation();
  const dayRowTour = tourTimes?.tour;
  const wrapTourFacts = !!dayRowTour || hasPlannedTimes(tourTimes);
  const description = place.description || place.address || cat?.name;
  if (!(wrapTourFacts || place.place_time || description)) return null;
  return (
    // At a regular stop, the time stays readable and only the description gives way.
    // A tour can wrap its time, duration and distance in the narrow day column.
    <div
      className={`mt-0.5 flex min-w-0 items-center gap-x-1.5 overflow-hidden ${wrapTourFacts ? 'trek-fade-end flex-wrap gap-y-1' : 'flex-nowrap'}`}
    >
      {place.place_time && dayRowTour && (
        // TIME-02: a tour's end, typed or worked out from its start and its time.
        <TimePill quiet>
          <TourDayTimeText
            entry={{ start: place.place_time, end: place.end_time, stageKey: tourStageKey }}
            tour={dayRowTour}
          />
        </TimePill>
      )}
      {place.place_time && !dayRowTour && (
        <TimePill quiet>
          {formatTime(place.place_time, locale, timeFormat)}
          {place.end_time ? ` – ${formatTime(place.end_time, locale, timeFormat)}` : ''}
        </TimePill>
      )}
      {dayRowTour ? (
        <DayRowTourPills tour={dayRowTour} stageKey={tourStageKey} />
      ) : (
        tourTimes && <PlannedTourPills tourTimes={tourTimes} />
      )}
      {dayRowTour && <WalkProgressPill tour={dayRowTour} assignmentId={assignmentId} />}
      {description && <SublineDescription text={description} isTourPlace={isTourPlace} fade={!wrapTourFacts} />}
    </div>
  );
}
