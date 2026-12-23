import { useEffect, useRef } from 'react';
import { focusedLegOf, useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import type { RouteSegment } from '../../types';
import { routeLegKey, type DayLegLine } from './dayMapLines';

/**
 * A leg's row in the day plan, tied to its line on the map: pointing at the row lights
 * the line, the line pointed at marks the row, and one kept by a click brings its row
 * into view.
 */
export function useLegFocus<E extends HTMLElement>(seg: Pick<RouteSegment, 'from' | 'to'>) {
  const key = routeLegKey(seg);
  const ref = useRef<E>(null);
  const focused = useRouteLegFocusStore((state) => focusedLegOf(state) === key);
  const pinned = useRouteLegFocusStore((state) => state.pinned === key);
  useEffect(() => {
    if (pinned) ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [pinned]);
  const { setHovered } = useRouteLegFocusStore.getState();
  return { ref, focused, hover: { onMouseEnter: () => setHovered(key), onMouseLeave: () => setHovered(null) } };
}

/** Lets go of a leg kept by a click once the map no longer draws it, as after a change of day. */
export function useReleaseLostLeg(legs: readonly DayLegLine[]): void {
  useEffect(() => {
    const { pinned, pin } = useRouteLegFocusStore.getState();
    if (pinned !== null && !legs.some((leg) => leg.key === pinned)) pin(null);
  }, [legs]);
}
