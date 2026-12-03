import { Type } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { MapTogglePill } from './MapTogglePill';
import { usePlaceNamesToggle } from './usePlaceNameLayout';

/**
 * Turns the place names beside the trip map's pins on and off (#2796). The choice is
 * the reader's own setting, so it holds on every trip and on the other device too.
 */
export function PlaceNamesPill() {
  const { t } = useTranslation();
  const { on, setOn } = usePlaceNamesToggle();
  return (
    <MapTogglePill
      active={on}
      onToggle={() => {
        void setOn(!on);
      }}
      label={on ? t('map.placeNames.hide') : t('map.placeNames.show')}
      testId="place-names-pill"
      icon={<Type size={17} strokeWidth={2} />}
    />
  );
}
