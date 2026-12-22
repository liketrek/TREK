import { useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { findTodayDayId } from './today';

/** Lands a running trip on today once per mount, unless a day is already selected (#1567). */
export function useOpenOnToday(
  days: Array<{ id: number; date?: string | null }>,
  selectedDayId: number | null | undefined,
  jump: (dayId: number) => void
): void {
  const todayDayId = useMemo(() => findTodayDayId(days), [days]);
  const jumped = useRef(false);
  const openOnToday = useEffectEvent((dayId: number) => {
    if (jumped.current || selectedDayId != null) return;
    jumped.current = true;
    // The page takes a ?day= link after its children's effects, so it would land after this jump.
    if (!new URLSearchParams(window.location.search).has('day')) jump(dayId);
  });
  useEffect(() => {
    if (todayDayId != null) openOnToday(todayDayId);
  }, [todayDayId, days.length]);
}

/** Against the container, not scrollIntoView, which would also scroll the page around it. */
export function scrollDayIntoView(container: HTMLElement | null, el: HTMLElement | undefined): void {
  if (!el || !container) return;
  container.scrollTo({ top: el.offsetTop - container.offsetTop - 8, behavior: 'smooth' });
}
