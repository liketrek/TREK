import { useStoredFold } from './storedFold';

/** The round buttons in the head of a card over the map. */
export const CARD_HEAD_BUTTON =
  'grid h-8 w-8 flex-none place-items-center rounded-full bg-surface-card text-content-muted shadow-sm transition-colors hover:text-content';

/**
 * Whether the card of a place or a tour is folded to its head over the map. One choice for
 * both: whatever is selected next opens as the last card was left. Only where the card
 * can fold; a sheet has no way to unfold it again.
 */
export function useCardFold(foldable: boolean): { collapsed: boolean; toggle: () => void } {
  const { folded, toggle } = useStoredFold('trek.map-card.fold');
  return { collapsed: foldable && folded, toggle };
}
