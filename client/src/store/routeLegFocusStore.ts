import { create } from 'zustand';

/**
 * The leg of the day's route being looked at, by its key (routeLegKey): the pointer is
 * on it, in the day plan or on the map, or it was clicked on the map and stays. The day
 * plan and the map both read it, so the pill in the list and the line light up together.
 */
interface RouteLegFocusState {
  hovered: string | null;
  pinned: string | null;
  /** The day on the map and what its legs are drawn in, by their keys; no legs where they have no colours. */
  colors: LegColors;
  setHovered: (key: string | null) => void;
  /** A click on a leg keeps it, a second one lets go; null lets go of any. */
  pin: (key: string | null) => void;
  setColors: (colors: LegColors) => void;
}

export interface LegColors {
  dayId: number | null;
  byLeg: Readonly<Record<string, string>>;
}

export const NO_LEG_COLORS: LegColors = { dayId: null, byLeg: {} };

export const useRouteLegFocusStore = create<RouteLegFocusState>((set) => ({
  hovered: null,
  pinned: null,
  colors: NO_LEG_COLORS,
  setHovered: (hovered) => set({ hovered }),
  setColors: (colors) => set({ colors }),
  pin: (key) => set((state) => ({ pinned: state.pinned === key ? null : key })),
}));

/** The pointer's leg wins over the kept one, so the others can be compared with it. */
export const focusedLegOf = (state: Pick<RouteLegFocusState, 'hovered' | 'pinned'>): string | null =>
  state.hovered ?? state.pinned;
