import { MapPin, MapPinOff } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import './placeLocation.css';

/** A position as the badge shows it, five decimals, about a metre. */
export function coordsText(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/**
 * Where a place is, under its name on the cover of every place sheet: the
 * address, else the coordinates, else that it has no position yet. A place
 * without a position wears the struck-out pin in the warning colour either way.
 */
export default function PlaceLocationBadge({
  address,
  lat,
  lng,
  t,
}: {
  address: string | null | undefined;
  lat: number | null | undefined;
  lng: number | null | undefined;
  t: TranslationFn;
}): React.ReactElement {
  const placed = lat != null && lng != null;
  const text = address?.trim() || (placed ? coordsText(lat, lng) : t('places.noCoordinates'));
  return (
    <span className={placed ? 'place-loc-badge' : 'place-loc-badge unplaced'}>
      {placed ? <MapPin size={12} /> : <MapPinOff size={12} aria-label={t('places.noCoordinates')} />}
      <span dir="auto">{text}</span>
    </span>
  );
}
