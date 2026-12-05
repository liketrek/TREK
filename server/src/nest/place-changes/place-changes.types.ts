/** A place whose details a write may change: a trip place or a saved place. */
export interface ChangeTarget {
  kind: 'trip' | 'list';
  id: number;
}

export const tripPlaceTarget = (id: number): ChangeTarget => ({ kind: 'trip', id });
export const savedPlaceTarget = (id: number): ChangeTarget => ({ kind: 'list', id });

/** A value TREK filled in itself, which nobody typed. */
export const AUTOMATIC_CHANGE = 'automatic' as const;

/** Who made a change: a user's id, TREK itself, or nobody known. */
export type ChangeEditor = number | typeof AUTOMATIC_CHANGE | null;
