import { SlidersHorizontal, Type } from 'lucide-react';
import { useState } from 'react';
import { MapTogglePill } from '../../../../components/Map/MapTogglePill';
import { usePlaceNamesToggle } from '../../../../components/Map/usePlaceNameLayout';
import { useTripVisitedIds } from '../../../../hooks/useTripVisitedIds';
import { useTranslation } from '../../../../i18n';
import { useTripStore } from '../../../../store/tripStore';
import type { Category, Place } from '../../../../types';
import { countActivePlacesFilters } from '../../../../utils/placesFilter';
import MChip from '../../../components/MChip';
import MSheet from '../../../components/MSheet';
import MToggle from '../../../components/MToggle';
import { MPlacesAdvancedFilters } from '../places/MPlacesFilterControls';
import { INNER_CLS, SHEET_SECONDARY, TileHeader } from '../sheets/MTripSheetUi';

export default function MMapPlaceFilters({
  tripId,
  categories,
  places,
}: {
  tripId: number;
  categories: Category[];
  places: Place[];
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const filter = useTripStore((s) => s.placesFilter);
  const categoryFilters = useTripStore((s) => s.placesCategoryFilter);
  const ratingFilter = useTripStore((s) => s.placesRatingFilter);
  const pickFilter = useTripStore((s) => s.setPlacesFilter);
  const reset = useTripStore((s) => s.resetPlacesFilters);
  const visitedIds = useTripVisitedIds(tripId);
  const { on: namesOn, setOn: setNames } = usePlaceNamesToggle();
  const count = countActivePlacesFilters({ filter, categoryFilters, ratingFilter });
  const label = t('places.filters');
  const placeNames = t('map.placeNames.show');
  const options = [
    { key: 'all', label: t('places.all') },
    { key: 'unplanned', label: t('places.unplanned') },
    { key: 'planned', label: t('places.planned') },
    ...(visitedIds.size > 0 || filter === 'visited' ? [{ key: 'visited', label: t('places.filterVisited') }] : []),
    ...(places.some((place) => place.route_geometry) || filter === 'tracks'
      ? [{ key: 'tracks', label: t('places.filterTracks') }]
      : []),
  ];

  return (
    <>
      <MapTogglePill
        active={count > 0}
        badge={count}
        opensDialog
        label={label}
        icon={<SlidersHorizontal size={17} aria-hidden />}
        onToggle={() => setOpen(true)}
      />
      <MSheet open={open} onClose={() => setOpen(false)} variant="card" material="glass" ariaLabel={label}>
        <div className="flex-none px-4 pt-4">
          <TileHeader
            icon={<SlidersHorizontal size={19} aria-hidden />}
            title={label}
            onClose={() => setOpen(false)}
            closeLabel={t('common.close')}
          />
        </div>
        <div className="m-scroll-fade mt-2 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-2">
          <div className={`flex min-h-12 items-center gap-2.5 rounded-[18px] px-3 py-2 ${INNER_CLS}`}>
            <Type size={17} className="flex-none text-m-muted" aria-hidden />
            <span className="min-w-0 flex-1 text-body font-medium">{placeNames}</span>
            <MToggle
              checked={namesOn}
              onChange={(value) => {
                void setNames(value);
              }}
              ariaLabel={placeNames}
              className="relative before:absolute before:-inset-x-0.5 before:-inset-y-3"
            />
          </div>
          {places.length > 0 && (
            <>
              <section>
                <h3 className="mb-2 text-caption font-medium text-m-muted">{t('places.filterShow')}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {options.map((option) => (
                    <MChip
                      key={option.key}
                      size="tap"
                      pressable
                      active={filter === option.key}
                      onClick={() => pickFilter(option.key)}
                    >
                      {option.label}
                    </MChip>
                  ))}
                </div>
              </section>
              <MPlacesAdvancedFilters categories={categories} places={places} />
            </>
          )}
        </div>
        {count > 0 && (
          <div className="flex flex-none justify-end border-t border-[color:var(--m-rowbr)] px-4 py-3">
            <button type="button" className={SHEET_SECONDARY} onClick={reset}>
              {t('collections.library.resetFilters')}
            </button>
          </div>
        )}
      </MSheet>
    </>
  );
}
