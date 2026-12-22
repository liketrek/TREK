import { create } from 'zustand';

/**
 * The leg of the day's route being looked at, by its key (routeLegKey): the pointer is
 * on it, in the day plan or on the map, or it was clicked on the map and stays. The day
 * plan and the map both read it, so the pill in the list and the line light up together.
 */
interface RouteLegFocusState {
  hovered: string | null;
  pinned: string | null;
  setHovered: (key: string | null) => void;
  /** A click on a leg keeps it, a second one lets go; null lets go of any. */
  pin: (key: string | null) => void;
}

export const useRouteLegFocusStore = create<RouteLegFocusState>((set) => ({
  hovered: null,
  pinned: null,
  setHovered: (hovered) => set({ hovered }),
  pin: (key) => set((state) => ({ pinned: state.pinned === key ? null : key })),
}));

/** The pointer's leg wins over the kept one, so the others can be compared with it. */
export const focusedLegOf = (state: Pick<RouteLegFocusState, 'hovered' | 'pinned'>): string | null =>
  state.hovered ?? state.pinned;
