import { useState } from 'react';

/** The round buttons in the head of a card over the map. */
export const CARD_HEAD_BUTTON =
  'grid h-8 w-8 flex-none place-items-center rounded-full bg-surface-card text-content-muted shadow-sm transition-colors hover:text-content';

/** Folded for the item on show only; any other selected, coming back included, opens in full. */
export function useCardFold(id: number | undefined): { collapsed: boolean; toggle: () => void } {
  const [foldedId, setFoldedId] = useState<number | null>(null);
  if (foldedId !== null && foldedId !== id) setFoldedId(null);
  const collapsed = foldedId !== null && foldedId === id;
  return { collapsed, toggle: () => setFoldedId(collapsed ? null : (id ?? null)) };
}
