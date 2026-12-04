import type { CollectionTourItem, CollectionTourTarget } from '@trek/shared';
import { Check, Route } from 'lucide-react';
import { createElement } from 'react';
import { sourceText } from '../../../components/Tours/collection/keptTourText';
import {
  toursMatching,
  useActiveCollectionTourList,
  useCollectionTours,
} from '../../../components/Tours/collection/useCollectionTours';
import {
  useCollectionTourTakeOver,
  type CollectionTourTakeOver,
  type PointsChoice,
} from '../../../components/Tours/collection/useCollectionTourTakeOver';
import { measureBadges } from '../../../components/Tours/library/tourMeasureBadges';
import { tourDayRowIcon } from '../../../components/Tours/tourDayRowIcon';
import { useTranslation } from '../../../i18n';
import { useSettingsStore } from '../../../store/settingsStore';
import MSheet from '../../components/MSheet';
import MSkeleton from '../../components/MSkeleton';
import MConfirmSheet from '../settings/MConfirmSheet';
import { formOptionClass } from '../trip/sheets/formOptionClass';
import {
  FIELD_CLS,
  FORM_LABEL_CLS,
  FormSheetBody,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetSection,
} from '../trip/sheets/PlSheetChrome';

/** A kept tour's measures as the small pills of the phone's rows. */
function MeasurePills({ tour }: { tour: CollectionTourItem }) {
  const { t } = useTranslation();
  const unit = useSettingsStore((state) => state.settings.distance_unit) ?? 'metric';
  return (
    <>
      {measureBadges(tour, unit, t)
        .slice(0, 2)
        .map((badge) => (
          <span
            key={badge.key}
            aria-label={badge.label}
            className="inline-flex max-w-full items-center gap-1 rounded-full bg-m-ic px-2 py-0.5 text-caption font-medium tabular-nums text-m-ink"
          >
            {createElement(badge.icon, {
              size: 12,
              strokeWidth: 2,
              className: 'flex-none text-m-muted',
              'aria-hidden': true,
            })}
            <span className="truncate">{badge.value}</span>
          </span>
        ))}
    </>
  );
}

/**
 * A kept tour on the phone, shaped like a saved place: the type on a tinted
 * tile (a hike's grade where it has one), its name and the trip it was kept
 * from, and its time and length where a place has its status and category.
 * A tap opens the sheet that takes it into a trip.
 */
function MCollTourRow({ tour, onOpen }: { tour: CollectionTourItem; onOpen: () => void }) {
  const { t } = useTranslation();
  const grade = tour.max_hiking_difficulty;
  return (
    <button
      data-testid={`m-kept-tour-${tour.id}`}
      type="button"
      onClick={onOpen}
      className="mt-2 flex w-full items-center gap-2.5 rounded-2xl border border-m-rowbr bg-m-sheetop px-3 py-2.5 text-start active:bg-m-ic"
    >
      <span
        className="grid size-10 flex-none place-items-center rounded-xl bg-m-ic text-caption font-semibold text-m-ink"
        aria-hidden={grade == null}
      >
        {grade != null ? `T${grade}` : createElement(tourDayRowIcon(tour.tour_type), { size: 17, strokeWidth: 2 })}
      </span>
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-control font-semibold text-m-ink">
          {tour.name}
        </span>
        <span className="block truncate text-caption text-m-muted">{t(`tourTypes.${tour.tour_type}`)}</span>
      </span>
      <span className="flex max-w-[42%] flex-none flex-col items-end gap-1">
        <MeasurePills tour={tour} />
      </span>
    </button>
  );
}

/** One trip the tour can go into, chosen like a radio row; one the user may not add to stays, dimmed, with the reason. */
function TripRow({ trip, chosen, onChoose }: { trip: CollectionTourTarget; chosen: boolean; onChoose: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      disabled={!trip.can_add}
      onClick={onChoose}
      className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl border bg-m-sheetop px-3 py-2 text-start disabled:opacity-50 ${chosen ? 'border-m-act' : 'border-m-rowbr'}`}
    >
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-control font-medium text-m-ink">
          {trip.title}
        </span>
        {!trip.can_add && <span className="block text-caption text-m-muted">{t('tours.collection.noPermission')}</span>}
      </span>
      <span
        className={`flex h-5 w-5 flex-none items-center justify-center rounded-full ${chosen ? 'bg-m-act text-m-actfg' : 'border border-[color:var(--m-rowbr)]'}`}
      >
        {chosen && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}

/** With its points or the line alone; a tour without a line can only bring its points. */
function PointsChips({ takeOver }: { takeOver: CollectionTourTakeOver }) {
  const { t } = useTranslation();
  const tour = takeOver.tour;
  if (!tour) return null;
  const chips: Array<{ value: PointsChoice; label: string; disabled: boolean }> = [
    { value: 'with', label: t('tours.collection.withPoints', { count: tour.waypoint_count }), disabled: false },
    { value: 'without', label: t('tours.collection.lineOnly'), disabled: !tour.has_line },
  ];
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {chips.map((chip) => (
        <button
          key={chip.value}
          type="button"
          role="radio"
          aria-checked={takeOver.points === chip.value}
          disabled={chip.disabled}
          onClick={() => takeOver.choosePoints(chip.value)}
          className={`${formOptionClass(takeOver.points === chip.value)} disabled:opacity-40`}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

/** The sheet's body while it asks: the trips, the points and the name in the trip. */
function TakeOverForm({ takeOver }: { takeOver: CollectionTourTakeOver }) {
  const { t } = useTranslation();
  if (takeOver.detailStatus === 'loading') return <MSkeleton variant="rows" count={3} className="py-2" />;
  if (takeOver.detailStatus === 'offline' || takeOver.detailStatus === 'error')
    return (
      <div className="rounded-[14px] bg-m-ic p-4 text-control text-m-muted">
        {t(takeOver.detailStatus === 'offline' ? 'tours.collection.offline' : 'tours.library.previewFailed')}
        {takeOver.detailStatus === 'error' && (
          <button type="button" onClick={takeOver.retry} className="ms-2 font-semibold text-m-ink underline">
            {t('tours.planner.retry')}
          </button>
        )}
      </div>
    );
  return (
    <>
      <FormSheetSection title={t('tours.collection.intoTrip')}>
        {takeOver.trips.length === 0 ? (
          <p className="m-0 text-control text-m-muted">{t('tours.collection.noTrips')}</p>
        ) : (
          <div className="space-y-2" role="radiogroup" aria-label={t('tours.collection.intoTrip')}>
            {takeOver.trips.map((trip) => (
              <TripRow
                key={trip.id}
                trip={trip}
                chosen={takeOver.tripId === trip.id}
                onChoose={() => takeOver.chooseTrip(trip.id)}
              />
            ))}
          </div>
        )}
      </FormSheetSection>
      <FormSheetSection title={t('tours.library.controlPoints')}>
        <PointsChips takeOver={takeOver} />
        <label className="mt-3 block space-y-1.5">
          <span className={`block ${FORM_LABEL_CLS}`}>{t('tours.collection.nameInTrip')}</span>
          <input
            value={takeOver.name}
            onChange={(event) => takeOver.setName(event.target.value)}
            className={FIELD_CLS}
          />
        </label>
      </FormSheetSection>
    </>
  );
}

/**
 * Taking a kept tour into a trip on the phone: the same choices as the
 * desktop dialog, from the same hook, as a sheet. Removing it from the list
 * sits at its foot for the list's owner or an admin.
 */
function MCollTourSheet({
  takeOver,
  canRemove,
  onRemove,
}: {
  takeOver: CollectionTourTakeOver;
  canRemove: boolean;
  onRemove: (tour: CollectionTourItem) => void;
}) {
  const { t } = useTranslation();
  const tour = takeOver.tour;
  const title = tour?.name ?? t('tours.collection.add');
  const done = takeOver.done;
  return (
    <MSheet open={takeOver.open} onClose={takeOver.close} ariaLabel={title} form>
      <FormSheetHeader icon={Route} title={title} onClose={takeOver.close} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        {tour && <p className="m-0 text-control text-m-muted">{sourceText(tour, t)}</p>}
        {done ? (
          <FormSheetSection>
            <p className="m-0 text-control text-m-ink" role="status">
              {t('tours.collection.taken', { name: done.tourName, trip: done.tripTitle })}
            </p>
          </FormSheetSection>
        ) : (
          <TakeOverForm takeOver={takeOver} />
        )}
      </FormSheetBody>
      <FormSheetFooter
        onDelete={
          canRemove && tour && !done
            ? () => {
                takeOver.close();
                onRemove(tour);
              }
            : undefined
        }
        deleteLabel={t('tours.collection.remove')}
        onCancel={takeOver.close}
        cancelLabel={t(done ? 'common.back' : 'common.cancel')}
        cancelDisabled={takeOver.taking}
        onSubmit={done ? takeOver.openTrip : () => void takeOver.confirm()}
        submitLabel={t(done ? 'tours.collection.openTrip' : 'tours.collection.add')}
        submitDisabled={!done && !takeOver.canConfirm}
      />
    </MSheet>
  );
}

/**
 * LIB-03 on the phone: the whole tours the open list keeps, as its first
 * rows, narrowed by the list's search like its places. Nothing while it keeps
 * none, on "All saved", or while the Tours addon is off.
 */
export default function MCollTours({ search }: { search: string }) {
  const { collectionId, canRemove } = useActiveCollectionTourList();
  if (collectionId === null) return null;
  return <MCollToursOf collectionId={collectionId} canRemove={canRemove} search={search} />;
}

function MCollToursOf({
  collectionId,
  canRemove,
  search,
}: {
  collectionId: number;
  canRemove: boolean;
  search: string;
}) {
  const { t } = useTranslation();
  const kept = useCollectionTours(collectionId);
  const takeOver = useCollectionTourTakeOver(collectionId);
  const shown = toursMatching(kept.tours, search);
  if (shown.length === 0 && !takeOver.open && kept.removing === null) return null;
  return (
    <div data-testid="m-collection-tours">
      {shown.map((tour) => (
        <MCollTourRow key={tour.id} tour={tour} onOpen={() => takeOver.show(tour)} />
      ))}
      <MCollTourSheet takeOver={takeOver} canRemove={canRemove} onRemove={kept.askRemove} />
      <MConfirmSheet
        open={kept.removing !== null}
        onClose={kept.cancelRemove}
        onConfirm={() => void kept.confirmRemove()}
        title={t('tours.collection.removeTitle')}
        message={t('tours.collection.removeBody')}
        confirmLabel={t('tours.collection.remove')}
        cancelLabel={t('common.cancel')}
        danger
      />
    </div>
  );
}
