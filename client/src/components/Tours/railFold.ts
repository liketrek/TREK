import { useStoredFold } from '../shared/storedFold';

/**
 * Whether a card of the tours rails is folded, kept per browser so a reload
 * finds the rail as it was left. A view convenience, nothing shared: a blocked
 * or cleared storage gives every card its default again.
 */
export function useRailFold(id: string, byDefault = false) {
  return useStoredFold(`trek.tours.fold.${id}`, byDefault);
}
