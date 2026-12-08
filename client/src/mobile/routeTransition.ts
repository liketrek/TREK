import { startTransition, useLayoutEffect, useRef, useState } from 'react';
import type { Location, NavigationType } from 'react-router';
import { canAnimate, transitionTo } from '../utils/viewTransition';

/**
 * Page transitions. On the phone the way a native navigation stack moves: a
 * page opened from another slides in from the trailing edge over the one it
 * leaves, going back slides it away again, and switching between the main
 * sections (the dock's destinations) only cross-fades. On the desktop every
 * change of page is one calm cross-fade under a navbar that stands still.
 * Built on the View Transitions API, so the browser animates snapshots and the
 * pages themselves render as before; mobile.css and styles/pageTransition.css
 * hold the motion.
 *
 * The router is a declarative BrowserRouter, whose `viewTransition` option does
 * nothing, so App renders <Routes> with the location this hook hands out and
 * the hook swaps it inside the transition. Routes load lazily: the swap waits
 * (at most a moment, see utils/viewTransition.ts) until the new page replaced the route fallback, while the
 * browser keeps showing the old snapshot, so the skeleton never flashes.
 */
export type RouteTransitionKind = 'forward' | 'back' | 'tab' | 'page';
/** Which motion the shell runs: the phone's stack, the desktop's cross-fade, or none. */
export type RouteTransitionMode = 'phone' | 'desktop' | 'off';

let skipNext = false;

/** The edge-swipe back gesture already slid the page away: the next change goes without a transition. */
export function skipNextRouteTransition(): void {
  skipNext = true;
}

function depth(pathname: string): number {
  return pathname.split('/').filter(Boolean).length;
}

export function transitionKind(from: Location, to: Location, navigationType: NavigationType): RouteTransitionKind {
  if (depth(from.pathname) <= 1 && depth(to.pathname) <= 1) return 'tab';
  return navigationType === 'POP' ? 'back' : 'forward';
}

export function useRouteTransition(
  location: Location,
  navigationType: NavigationType,
  mode: RouteTransitionMode
): Location {
  const [shown, setShown] = useState(location);
  const shownRef = useRef(location);

  useLayoutEffect(() => {
    const from = shownRef.current;
    if (from.key === location.key) return;
    shownRef.current = location;
    const skip = skipNext;
    skipNext = false;
    // A changed query or hash on the same page (a tab inside the trip, a filter) is not a navigation.
    if (mode === 'off' || skip || from.pathname === location.pathname) {
      setShown(location);
      return;
    }
    // Without the animation a page still loading keeps the old one on screen, not the route fallback.
    if (!canAnimate()) {
      startTransition(() => setShown(location));
      return;
    }
    transitionTo(mode === 'desktop' ? 'page' : transitionKind(from, location, navigationType), () =>
      setShown(location)
    );
  }, [location, navigationType, mode]);

  return mode === 'off' ? location : shown;
}
